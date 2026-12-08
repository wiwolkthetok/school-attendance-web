export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, jsonAuthError } from '../../../utils/authSession';
import { getStudentById, saveStudent } from '../../../utils/attendanceStorage';
import { turso } from '../../../utils/tursoClient';
import { attendanceEmitter } from '../../../utils/attendanceEvents';
import {
  STUDENT_CLASS_OPTIONS,
  formatBirthDateIndo,
  getStudentProfileCompletionStatus,
  isAlumniStudent,
  parseBirthDateToIso,
  validateWhatsAppNumber,
} from '../../../utils/studentProfile';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS });
}

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const session = getVerifiedSession(request, cookies);
    if (!session) {
      return jsonAuthError('Sesi login diperlukan untuk melengkapi biodata.', 401);
    }
    if (session.role !== 'siswa' || session.isStaff) {
      return jsonAuthError('Hanya akun siswa yang dapat menggunakan endpoint onboarding ini.', 403);
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse({ status: 'error', message: 'Payload JSON tidak valid.' }, 400);
    }

    const me = await getStudentById(session.id);
    if (!me) {
      return jsonResponse({ status: 'error', message: 'Data siswa tidak ditemukan.' }, 404);
    }
    if (me.role !== 'siswa' || isAlumniStudent(me)) {
      return jsonAuthError('Hanya profil siswa aktif yang dapat diperbarui melalui onboarding.', 403);
    }

    const updates: Partial<typeof me> = {};
    let hasEditableField = false;

    if ('className' in body || 'category' in body) {
      hasEditableField = true;
      const clsRaw = String(body.className ?? '').trim();
      const lockedCat = me.category === 'rpl' || me.category === 'akl' ? me.category : '';
      let catRaw = lockedCat || String(body.category ?? '').trim().toLowerCase();
      if (!catRaw && clsRaw) {
        const upperCls = clsRaw.toUpperCase();
        if (upperCls.includes('AKL')) catRaw = 'akl';
        else if (upperCls.includes('RPL')) catRaw = 'rpl';
      }
      const allowedClasses = catRaw === 'akl'
        ? STUDENT_CLASS_OPTIONS.akl
        : (catRaw === 'rpl' ? STUDENT_CLASS_OPTIONS.rpl : []);
      if (!catRaw || !clsRaw || !allowedClasses.includes(clsRaw)) {
        return jsonResponse(
          {
            status: 'error',
            message: lockedCat
              ? `Pilih kelas ${lockedCat.toUpperCase()} sesuai jurusan terdaftar.`
              : 'Pilih Jurusan dan Kelas yang valid.',
          },
          400,
        );
      }
      updates.category = catRaw;
      updates.className = clsRaw;
    }

    if ('identifier' in body || 'nisn' in body) {
      hasEditableField = true;
      const rawIdent = String(body.identifier ?? body.nisn ?? '').trim();
      if (!/^[0-9]{6,20}$/.test(rawIdent) || rawIdent === '0000000000') {
        return jsonResponse({ status: 'error', message: 'NISN harus berupa 6-20 digit angka yang valid.' }, 400);
      }
      const dupRes = await turso.execute({
        sql: "SELECT name FROM students WHERE identifier = ? AND id != ? AND role = 'siswa' LIMIT 1;",
        args: [rawIdent, me.id],
      });
      if (dupRes.rows.length > 0) {
        const dupName = String(dupRes.rows[0].name || 'Siswa lain');
        return jsonResponse(
          { status: 'error', message: `NISN ${rawIdent} sudah terdaftar atas nama ${dupName}.` },
          409,
        );
      }
      updates.identifier = rawIdent;
    }

    if ('phone' in body || 'parentPhone' in body) {
      hasEditableField = true;
      const rawPhone = String(body.phone ?? body.parentPhone ?? '').trim();
      const check = validateWhatsAppNumber(rawPhone);
      if (!check.valid) {
        return jsonResponse({ status: 'error', message: check.message }, 400);
      }
      updates.phone = check.cleaned;
    }

    if ('gender' in body) {
      hasEditableField = true;
      const gender = String(body.gender ?? '').trim().toUpperCase();
      if (gender !== 'L' && gender !== 'P') {
        return jsonResponse({ status: 'error', message: 'Pilih jenis kelamin Laki-laki (L) atau Perempuan (P).' }, 400);
      }
      updates.gender = gender;
    }

    if ('birthDate' in body) {
      hasEditableField = true;
      const iso = parseBirthDateToIso(String(body.birthDate ?? '').trim());
      const isoParts = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const y = isoParts ? Number(isoParts[1]) : 0;
      const m = isoParts ? Number(isoParts[2]) : 0;
      const d = isoParts ? Number(isoParts[3]) : 0;
      const parsedDate = isoParts ? new Date(Date.UTC(y, m - 1, d)) : null;
      const isRealDate = Boolean(
        parsedDate &&
        parsedDate.getUTCFullYear() === y &&
        parsedDate.getUTCMonth() === m - 1 &&
        parsedDate.getUTCDate() === d &&
        y >= 1950 &&
        y <= new Date().getFullYear(),
      );
      if (!isRealDate) {
        return jsonResponse({ status: 'error', message: 'Format tanggal lahir tidak valid.' }, 400);
      }
      updates.birthDate = formatBirthDateIndo(iso);
    }

    if ('address' in body) {
      hasEditableField = true;
      const addr = String(body.address ?? '').trim();
      if (addr.length < 4 || addr === '-') {
        return jsonResponse({ status: 'error', message: 'Alamat lengkap minimal 4 karakter.' }, 400);
      }
      updates.address = addr;
    }

    if ('email' in body) {
      hasEditableField = true;
      const email = String(body.email ?? '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return jsonResponse({ status: 'error', message: 'Format email tidak valid.' }, 400);
      }
      updates.email = email;
    }

    if (!hasEditableField) {
      return jsonResponse({ status: 'error', message: 'Tidak ada kolom biodata yang dikirim.' }, 400);
    }

    const saved = await saveStudent({
      ...me,
      ...updates,
      id: me.id,
      rfidUid: me.rfidUid,
      name: me.name,
      role: me.role,
      tag: me.tag,
    });

    attendanceEmitter.emit('attendance', { type: 'students_updated' });
    const completion = getStudentProfileCompletionStatus(saved);

    return jsonResponse({
      status: 'success',
      message: 'Biodata berhasil diperbarui.',
      civitas: saved,
      needsProfileCompletion: completion.needsCompletion,
      missingFields: completion.missingFields,
    });
  } catch (err: any) {
    return jsonResponse({ status: 'error', message: err?.message || 'Gagal menyimpan biodata.' }, 500);
  }
};
