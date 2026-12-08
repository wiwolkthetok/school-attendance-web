export const prerender = false;
import type { APIRoute } from 'astro';
import { findStudentByRfid } from '../../../utils/attendanceStorage';
import { createAuthTokenCookieHeader } from '../../../utils/authSession';
import { getStudentProfileCompletionStatus } from '../../../utils/studentProfile';

// Helper pemfilter UID: Mengekstrak UID / ID kartu dari input tanpa memotong panjang digit
function extractDecimalUid(raw: any): string {
  if (!raw) return '';
  const text = String(raw).trim();
  const decMatch = text.match(/(?:UID\s*Decimal|Decimal|Dec)\s*[:=]?\s*([0-9]{6,15})/i);
  if (decMatch && decMatch[1]) return decMatch[1].trim();
  return text.trim();
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json().catch(() => ({}));
    const rawName = (body.name || body.username || '').trim();
    const rawRfid = extractDecimalUid(body.rfidUid || body.rfid || body.refid || '');

    // Validasi Wajib: Kedua field (Nama Lengkap & ID RFID/NIP) wajib diisi
    if (!rawName || !rawRfid) {
      return new Response(
        JSON.stringify({
          status: 'error',
          message: 'Nama Lengkap dan ID Kartu RFID / NIP wajib diisi.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const candidate = await findStudentByRfid(rawRfid);

    // Helper pencocokan data: MURNI HANYA KARTU RFID (Strict RFID Only)
    const cleanStr = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    const matchRfid = (s: any, input: string) => {
      if (!input || !s.rfidUid) return false;
      const rawInput = input.trim().toUpperCase();
      const cleanInput = rawInput.replace(/^0+/, '');
      const digitsInput = rawInput.replace(/[^0-9]/g, '');

      const sRfid = s.rfidUid.trim().toUpperCase();
      const sRfidClean = sRfid.replace(/^0+/, '');
      const sRfidDigits = sRfid.replace(/[^0-9]/g, '');

      // Wajib mencocokkan nomor chip RFID (mendukung 9 digit, 10 digit, dan leading zero)
      return (
        sRfid === rawInput ||
        (cleanInput && sRfidClean === cleanInput) ||
        (digitsInput && sRfidDigits === digitsInput)
      );
    };

    const matchName = (s: any, input: string) => {
      if (!input) return false;
      const cInput = cleanStr(input);
      if (s.name) {
        const cName = cleanStr(s.name);
        if (cName === cInput) return true;
        if (cInput.length >= 3 && (cName.includes(cInput) || cInput.includes(cName))) return true;
      }
      return false;
    };

    // Cari civitas yang mencocokkan Nama dan ID Kartu RFID murni
    const found =
      candidate && matchRfid(candidate, rawRfid) && matchName(candidate, rawName)
        ? candidate
        : undefined;

    if (!found) {
      return new Response(
        JSON.stringify({
          status: 'error',
          message: 'Data tidak sesuai atau belum terdaftar. Pastikan Nama Lengkap dan ID Kartu RFID sudah benar.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    console.info(`[LOGIN] ${found.name} (${found.role})`);

    // Filter Hak Akses Dashboard Admin: HANYA admin, kepsek, dan waka yang diizinkan!
    const isWaka = found.tag === 'waka' || (found.className && (found.className.toLowerCase().includes('waka') || found.className.toLowerCase().includes('wakil')));
    const isKepsek = !isWaka && (found.tag === 'kepsek' || (found.className && found.className.toLowerCase().includes('kepala sekolah')));
    const isAdmin = found.role === 'admin';
    const canAccessDashboard = isAdmin || isKepsek || isWaka;

    const isAlumni = (found.className && (found.className.toLowerCase().includes('alumni') || found.className.toLowerCase().includes('lulus'))) || found.category === 'alumni';
    const roleLabel = isKepsek
      ? 'Kepala Sekolah'
      : (isWaka
        ? 'Waka Kesiswaan'
        : (isAdmin
          ? 'Administrator Sekolah'
          : (found.role === 'guru' ? 'Dewan Guru' : (isAlumni ? 'Alumni Sekolah' : 'Peserta Didik (Siswa)'))));

    // Arah Pengalihan (Redirect) Berdasarkan Peran & Tag Civitas:
    // 1. Waka Kesiswaan, Kepala Sekolah, & Administrator Sekolah -> Halaman Dashboard Utama (/)
    // 2. Dewan Guru (Reguler) -> Jadwal & Agenda KBM (/jadwal)
    // 3. Siswa / Peserta Didik -> Kartu & Profil Digital Siswa (/profil-siswa)
    const completion = found.role === 'siswa'
      ? getStudentProfileCompletionStatus(found)
      : { needsCompletion: false, missingMandatory: [], missingFields: [] };
    const baseStudentUrl = `/profil-siswa?id=${found.id}&auth=true`;
    const redirectUrl = canAccessDashboard
      ? '/'
      : (found.role === 'guru'
        ? '/jadwal'
        : (completion.needsCompletion ? `${baseStudentUrl}&onboarding=1` : baseStudentUrl));

    const userTag = found.tag || (isAdmin ? 'admin' : (isKepsek ? 'kepsek' : (isWaka ? 'waka' : '')));
    const sessionRole: 'admin' | 'guru' | 'siswa' = canAccessDashboard ? 'admin' : (found.role === 'guru' ? 'guru' : 'siswa');
    const safeCivitas = found.role === 'admin' ? { ...found, rfidUid: '' } : found;
    const headers = new Headers([
      ['Content-Type', 'application/json'],
      ['Set-Cookie', createAuthTokenCookieHeader({ id: found.id, role: sessionRole, tag: userTag })],
      ['Set-Cookie', `auth_session=${sessionRole}; Path=/; SameSite=Lax; Max-Age=86400`],
      ['Set-Cookie', `auth_tag=${userTag}; Path=/; SameSite=Lax; Max-Age=86400`],
    ]);

    return new Response(
      JSON.stringify({
        status: 'success',
        message: `Verifikasi Berhasil! Selamat datang, ${found.name} (${roleLabel}).`,
        civitas: safeCivitas,
        role: found.role,
        roleLabel,
        canAccessDashboard,
        needsProfileCompletion: completion.needsCompletion,
        missingFields: completion.missingFields,
        redirectUrl,
      }),
      {
        status: 200,
        headers,
      }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
