export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, createAuthTokenCookieHeader, jsonAuthError } from '../../utils/authSession';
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
  const decMatch = text.match(/(?:UID\s*Decimal|Decimal|Dec)\s*[:=]?\s*([0-9]{6,14})/i);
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
    const hasAdminSession = Boolean(session?.isAdmin);
    const isSelfRegistration = !body.id && (body.role === 'siswa' || !body.role);

    if (!hasAdminSession && !isSelfRegistration) {
      return new Response(
        JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Administrator yang berhak mengedit civitas atau mendaftarkan guru/admin.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Cek database untuk validasi & mempertahankan UID lama jika admin diedit
    const students = await getStudents(isSelfRegistration);
    const existingById = body.id ? students.find((s) => s.id === body.id) : null;
    const isTargetAdmin = (body.role || existingById?.role || 'siswa') === 'admin';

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
    if (rawPhone) {
      const is08 = rawPhone.startsWith('08') && rawPhone.length >= 10 && rawPhone.length <= 13;
      const is628 = rawPhone.startsWith('628') && rawPhone.length >= 11 && rawPhone.length <= 14;
      const isPlus628 = rawPhone.startsWith('+628') && rawPhone.length >= 12 && rawPhone.length <= 15;
      if (!is08 && !is628 && !isPlus628) {
        return new Response(
          JSON.stringify({ status: 'error', message: 'Nomor WhatsApp tidak valid (harus 10-13 digit diawali 08 atau 628)' }),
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
          message: `UID Kartu ${rfidUid} sudah terdaftar atas nama ${existing.name} (${existing.className})`,
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Cek apakah NISN sudah dipakai oleh siswa lain
    const cleanId = (body.identifier || body.nisn || '').trim();
    if (cleanId && cleanId !== '0000000000' && (body.role === 'siswa' || !body.role)) {
      const existingId = students.find((s) => s.identifier === cleanId && s.id !== body.id && s.role === 'siswa');
      if (existingId) {
        return new Response(
          JSON.stringify({
            status: 'error',
            message: `NISN ${cleanId} sudah terdaftar atas nama ${existingId.name} (${existingId.className})`,
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    let targetId = body.id;
    const oldId = body.id;
    const targetRole = body.role || (existingById ? existingById.role : 'siswa');
    if (existingById && existingById.role !== targetRole && targetId) {
      const newPrefix = targetRole === 'admin' ? 'ADM' : (targetRole === 'guru' ? 'GUR' : 'STD');
      if (!targetId.startsWith(`${newPrefix}-`)) {
        const numPart = targetId.split('-').slice(1).join('-') || Date.now().toString().slice(-4);
        const updatedId = `${newPrefix}-${numPart}`;
        await deleteStudent(targetId);
        targetId = updatedId;
        await turso.execute({
          sql: "UPDATE permissions SET student_id = ? WHERE student_id = ?;",
          args: [updatedId, oldId],
        }).catch(() => {});
        await turso.execute({
          sql: "UPDATE point_deductions SET student_id = ? WHERE student_id = ?;",
          args: [updatedId, oldId],
        }).catch(() => {});
      }
      const todayWib = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      if (targetRole === 'guru' || targetRole === 'admin') {
        await turso.execute({
          sql: "DELETE FROM attendance_logs WHERE (rfid_uid = ? OR name = ?) AND date = ? AND status = 'Alpa';",
          args: [rfidUid, name, todayWib],
        }).catch(() => {});
        await removeAttendanceDeductionsForDates(targetId, rfidUid, [todayWib], ['DED-ALPA-']).catch(() => {});
        invalidateLogsCache();
      } else if (targetRole === 'siswa' && !isSelfRegistration) {
        const currentSettings = await getSettings();
        const alpaTrigger = getAlpaTriggerTime(currentSettings.jamToleransi);
        const now = new Date();
        const wibH = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', hour12: false }).format(now), 10) % 24;
        const wibM = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', minute: '2-digit' }).format(now), 10);
        if (wibH * 60 + wibM >= alpaTrigger.minutes) {
          checkAndApplyAlpa(todayWib).catch(() => {});
        }
      }
    }

    const saved = await saveStudent({
      id: targetId,
      rfidUid,
      name,
      identifier: (body.identifier || body.nisn || '').trim() || '0000000000',
      role: targetRole,
      category: body.category || (targetRole === 'guru' ? 'guru' : (targetRole === 'admin' ? 'admin' : 'rpl')),
      className: body.className || (targetRole === 'admin' ? 'Administrator Sekolah' : (targetRole === 'guru' ? 'Dewan Guru' : 'XII RPL')),
      address: body.address || 'Padang Ratu, Lampung',
      email: body.email || '',
      phone: (body.phone || body.parentPhone || '').trim(),
      birthDate: body.birthDate || '',
      gender: body.gender || 'L',
      tag: body.tag || '',
    });

    // Lindungi UID Admin agar tidak pernah bocor ke SSE broadcast atau respons API
    const safeSaved = saved.role === 'admin' ? { ...saved, rfidUid: '' } : saved;

    attendanceEmitter.emit('attendance', { type: 'students_updated' });

    const headers = new Headers([['Content-Type', 'application/json']]);
    if (isSelfRegistration && !hasAdminSession) {
      headers.append('Set-Cookie', createAuthTokenCookieHeader({ id: safeSaved.id, role: 'siswa', tag: '' }));
      headers.append('Set-Cookie', 'auth_session=siswa; Path=/; SameSite=Lax; Max-Age=86400');
      headers.append('Set-Cookie', 'auth_tag=; Path=/; SameSite=Lax; Max-Age=86400');
    }

    return new Response(
      JSON.stringify({ status: 'success', message: 'Data civitas dan kartu RFID berhasil disimpan', data: safeSaved }),
      { headers }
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
