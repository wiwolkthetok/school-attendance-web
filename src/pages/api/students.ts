export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, jsonAuthError } from '../../utils/authSession';
import {
  getStudents,
  saveStudent,
  deleteStudent,
  invalidateStudentsCache,
  checkAndApplyAlpa,
  invalidateLogsCache,
} from '../../utils/attendanceStorage';
import { getSettings, getAlpaTriggerTime } from '../../utils/settingsStorage';
import { removeAttendanceDeductionsForDates } from '../../utils/pointsStorage';
import { turso, initDatabase, ensureAdminsTable } from '../../utils/tursoClient';
import { attendanceEmitter } from '../../utils/attendanceEvents';
import { validateWhatsAppNumber } from '../../utils/studentProfile';

export const GET: APIRoute = async ({ url, request, cookies }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session) {
    return jsonAuthError('Sesi login diperlukan untuk mengakses data.', 401);
  }
  const forceFresh = url.searchParams.get('fresh') === '1';
  const students = await getStudents(forceFresh);
  const safeStudents = students.map((s) => {
    // Siswa hanya boleh membaca data pribadi miliknya; data sensitif baris lain (termasuk admin/guru/rekan) disamarkan
    if (!session.isStaff && s.id !== session.id) {
      return {
        ...s,
        rfidUid: '',
        identifier: '',
        address: '',
        email: '',
        phone: '',
        birthDate: '',
      };
    }
    // Lindungi UID Admin agar tidak pernah bocor ke frontend
    if (s.role === 'admin') {
      return { ...s, rfidUid: '' };
    }
    return s;
  });
  return new Response(JSON.stringify(safeStudents), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
};

function extractDecimalUid(raw: any): string {
  if (!raw) return '';
  const text = String(raw).trim();
  if (text.toUpperCase().startsWith('ADM-') || /^(admin|piket)$/i.test(text)) return text.toUpperCase();
  const decMatch = text.match(/(?:UID\s*Decimal|Decimal|Dec)\s*[:=]?\s*([0-9]{6,15})/i);
  if (decMatch && decMatch[1]) return decMatch[1].trim();
  // Bersihkan karakter pemisah seperti spasi, titik dua, enter, strip tanpa memotong digit
  return text.replace(/[:\s\-\.\r\n]/g, '').trim();
}

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = await request.json().catch(() => ({}));
    let rfidUid = extractDecimalUid(body.rfidUid || '');
    const name = (body.name || '').trim();

    const session = getVerifiedSession(request, cookies);
    if (!session) {
      return jsonAuthError('Sesi login diperlukan untuk mendaftarkan atau mengubah data civitas.', 401);
    }
    if (!session.isAdmin) {
      return jsonAuthError('Akses Ditolak: Hanya Administrator yang berhak mendaftarkan atau mengedit data civitas.', 403);
    }

    // Cek database terbaru untuk validasi duplikat & mempertahankan UID lama jika admin diedit
    const students = await getStudents(true);
    const existingById = body.id ? students.find((s) => s.id === body.id) : null;
    const requestedRole = body.role || (existingById ? existingById.role : 'siswa');
    const isTargetAdmin = requestedRole === 'admin';
    const isQuickRegister = Boolean(body.quickRegister) && requestedRole === 'siswa' && !body.id;

    // Pertahankan UID asli dari database jika admin diedit tanpa input UID baru
    if (existingById && (existingById.role === 'admin' || body.role === 'admin') && !rfidUid) {
      rfidUid = existingById.rfidUid ? existingById.rfidUid.trim().toUpperCase() : '';
    }

    if (!name || !rfidUid) {
      return new Response(
        JSON.stringify({ status: 'error', message: 'Nama dan UID Kartu RFID wajib diisi' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (isTargetAdmin ? !/^[0-9]{6,15}$/.test(rfidUid) : !/^[0-9]{9,10}$/.test(rfidUid)) {
      return new Response(
        JSON.stringify({
          status: 'error',
          message: isTargetAdmin
            ? 'Kode Login / UID Admin harus terdiri dari 6–15 digit angka'
            : 'Nomor UID Kartu RFID harus terdiri dari 9–10 digit angka',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const rawPhone = (body.phone || body.parentPhone || '').trim().replace(/[\s\-\.]/g, '');
    if (rawPhone && !isQuickRegister) {
      const phoneCheck = validateWhatsAppNumber(rawPhone);
      if (!phoneCheck.valid) {
        return new Response(
          JSON.stringify({ status: 'error', message: phoneCheck.message }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    // Cek apakah UID sudah dipakai oleh civitas lain
    const cleanNewUid = rfidUid.replace(/^0+/, '');
    const existing = students.find((s) => {
      const sClean = (s.rfidUid || '').replace(/^0+/, '');
      return (s.rfidUid.toUpperCase() === rfidUid.toUpperCase() || (cleanNewUid && sClean === cleanNewUid)) && s.id !== body.id;
    });
    if (existing) {
      return new Response(
        JSON.stringify({
          status: 'error',
          message: `UID Kartu ${rfidUid} sudah terdaftar atas nama ${existing.name} (${existing.className || 'Belum Pilih Kelas'})`,
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Cek apakah NISN sudah dipakai oleh siswa lain
    const cleanId = (body.identifier || body.nisn || '').trim();
    if (cleanId && cleanId !== '0000000000' && requestedRole === 'siswa') {
      const existingId = students.find((s) => s.identifier === cleanId && s.id !== body.id && s.role === 'siswa');
      if (existingId) {
        return new Response(
          JSON.stringify({
            status: 'error',
            message: `NISN ${cleanId} sudah terdaftar atas nama ${existingId.name} (${existingId.className || 'Belum Pilih Kelas'})`,
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    let targetId = body.id;
    const oldId = body.id;
    const targetRole = body.role || (existingById ? existingById.role : 'siswa');
    let shouldCheckAlpaAfterSave = false;
    if (existingById && existingById.role !== targetRole && targetId) {
      const newPrefix = targetRole === 'admin' ? 'ADM' : (targetRole === 'guru' ? 'GUR' : 'STD');
      if (!targetId.startsWith(`${newPrefix}-`)) {
        const numPart = targetId.split('-').slice(1).join('-') || Date.now().toString().slice(-4);
        const updatedId = `${newPrefix}-${numPart}`;
        await deleteStudent(targetId);
        targetId = updatedId;
        await turso.batch(
          [
            {
              sql: "UPDATE permissions SET student_id = ? WHERE student_id = ?;",
              args: [updatedId, oldId],
            },
            {
              sql: "UPDATE point_deductions SET student_id = ? WHERE student_id = ?;",
              args: [updatedId, oldId],
            },
          ],
          'write',
        ).catch(() => {});
      }
      const todayWib = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      if (targetRole === 'guru' || targetRole === 'admin') {
        await turso.execute({
          sql: "DELETE FROM attendance_logs WHERE (rfid_uid = ? OR name = ?) AND date = ? AND status = 'Alpa';",
          args: [rfidUid, name, todayWib],
        }).catch(() => {});
        await removeAttendanceDeductionsForDates(targetId, rfidUid, [todayWib], ['DED-ALPA-']).catch(() => {});
        invalidateLogsCache();
      } else if (targetRole === 'siswa') {
        shouldCheckAlpaAfterSave = true;
      }
    }

    const preserveBlankSiswaFields = isQuickRegister || (Boolean(existingById) && targetRole === 'siswa');
    const hasIdentifierInput = 'identifier' in body || 'nisn' in body;
    const rawQuickCategory = String(body.category || '').trim().toLowerCase();
    const quickCategory = rawQuickCategory === 'rpl' || rawQuickCategory === 'akl' ? rawQuickCategory : '';
    const saved = await saveStudent({
      id: targetId,
      rfidUid,
      name,
      quickRegister: isQuickRegister,
      identifier: isQuickRegister ? '' : (targetRole === 'siswa' && hasIdentifierInput ? cleanId : (cleanId || (preserveBlankSiswaFields ? '' : '0000000000'))),
      role: targetRole,
      category: isQuickRegister ? quickCategory : (body.category ?? (preserveBlankSiswaFields ? '' : (targetRole === 'guru' ? 'guru' : (targetRole === 'admin' ? 'admin' : 'rpl')))),
      className: isQuickRegister ? '' : (body.className ?? (preserveBlankSiswaFields ? '' : (targetRole === 'admin' ? 'Administrator Sekolah' : (targetRole === 'guru' ? 'Dewan Guru' : 'XII RPL')))),
      address: isQuickRegister ? '' : (body.address ?? (preserveBlankSiswaFields ? '' : 'Padang Ratu, Lampung')),
      email: isQuickRegister ? '' : (body.email || ''),
      phone: isQuickRegister ? '' : (body.phone || body.parentPhone || '').trim(),
      birthDate: isQuickRegister ? '' : (body.birthDate || ''),
      gender: isQuickRegister ? '' : (body.gender ?? (preserveBlankSiswaFields ? '' : 'L')),
      tag: body.tag || '',
    });

    if (shouldCheckAlpaAfterSave) {
      const currentSettings = await getSettings();
      const alpaTrigger = getAlpaTriggerTime(currentSettings.jamToleransi);
      const now = new Date();
      const wibH = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', hourCycle: 'h23' }).format(now), 10) % 24;
      const wibM = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', minute: '2-digit' }).format(now), 10);
      if (wibH * 60 + wibM >= alpaTrigger.minutes) {
        const todayWib = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
        await checkAndApplyAlpa(todayWib).catch(() => {});
      }
    }

    // Lindungi UID Admin agar tidak pernah bocor ke SSE broadcast atau respons API
    const safeSaved = saved.role === 'admin' ? { ...saved, rfidUid: '' } : saved;

    attendanceEmitter.emit('attendance', { type: 'students_updated' });

    return new Response(
      JSON.stringify({ status: 'success', message: 'Data civitas dan kartu RFID berhasil disimpan', data: safeSaved }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ status: 'error', message: err?.message || 'Gagal menyimpan data' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  try {
    const session = getVerifiedSession(request, cookies);
    if (!session?.isAdmin) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Administrator yang berhak menghapus data civitas.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const url = new URL(request.url);
    const rawId = url.searchParams.get('id') || (await request.json().catch(() => ({}))).id;
    const id = String(rawId || '').trim();
    if (!id) {
      return new Response(JSON.stringify({ status: 'error', message: 'ID civitas wajib disertakan' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await Promise.all([initDatabase(), ensureAdminsTable()]);
    const [studentRes, adminRes] = await Promise.all([
      turso.execute({
        sql: 'SELECT id, role FROM students WHERE id = ? LIMIT 1;',
        args: [id],
      }),
      turso.execute({
        sql: "SELECT id, 'admin' as role FROM admins WHERE id = ? LIMIT 1;",
        args: [id],
      }),
    ]);
    const targetRow = adminRes.rows[0] || studentRes.rows[0];
    if (!targetRow) {
      invalidateStudentsCache();
      return new Response(JSON.stringify({ status: 'error', message: 'Data civitas tidak ditemukan di database.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const targetRole = String(targetRow.role || '');
    if (targetRole === 'admin') {
      return new Response(JSON.stringify({ status: 'error', message: 'Akun Administrator dilindungi dan tidak boleh dihapus.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const deleted = await deleteStudent(id);
    if (!deleted) {
      return new Response(JSON.stringify({ status: 'error', message: 'Data gagal dihapus di database Turso (0 baris terhapus).' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    attendanceEmitter.emit('attendance', { type: 'students_updated' });

    return new Response(JSON.stringify({ status: 'success', message: 'Data civitas berhasil dihapus' }), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ status: 'error', message: err?.message || 'Gagal menghapus data' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
