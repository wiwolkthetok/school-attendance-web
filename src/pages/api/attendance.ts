export const prerender = false;
import { timingSafeEqual } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getVerifiedSession, jsonAuthError } from '../../utils/authSession';
import { getStudentById, findStudentByRfid, getLogs, saveLog, clearLogs, deleteStudentAlpaLogsForDate, syncDailyAttendanceAndPermissions, type AttendanceLog } from '../../utils/attendanceStorage';
import { getSettings, timeToMinutes } from '../../utils/settingsStorage';
import { attendanceEmitter } from '../../utils/attendanceEvents';
import { getStudentPointSummary, calculatePointDeduction, savePointDeduction, applyAlpaPointDeductionOnce } from '../../utils/pointsStorage';
import { isHolidayDate } from '../../utils/holidayStorage';
import { getPermissions } from '../../utils/permissionStorage';

let lastSyncTimestamp = 0;
const SYNC_THROTTLE_MS = 60 * 1000;

export const GET: APIRoute = async ({ request, cookies }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session) {
    return jsonAuthError('Sesi login diperlukan untuk mengakses log presensi.', 401);
  }
  const now = Date.now();
  if (now - lastSyncTimestamp > SYNC_THROTTLE_MS) {
    lastSyncTimestamp = now;
    // Jalankan sinkronisasi mandiri di background tanpa memblokir respons HTTP user
    syncDailyAttendanceAndPermissions().catch(() => {});
  }
  const logs = await getLogs();
  let visibleLogs = logs;
  if (!session.isStaff) {
    const me = await getStudentById(session.id);
    const myRfidUpper = (me?.rfidUid || '').trim().toUpperCase();
    const myNameLower = (me?.name || '').trim().toLowerCase();
    visibleLogs = logs.filter(
      (l) =>
        l.status === 'Libur' ||
        (myRfidUpper !== '' && (l.rfidUid || '').trim().toUpperCase() === myRfidUpper) ||
        (myNameLower !== '' && l.name.trim().toLowerCase() === myNameLower)
    );
  }
  // Lindungi UID Admin agar tidak terekspos di log presensi frontend
  const safeLogs = visibleLogs.map((l) => {
    if (l.role === 'admin') {
      return { ...l, rfidUid: '' };
    }
    return l;
  });
  return new Response(JSON.stringify(safeLogs), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session?.isAdmin) {
    return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Administrator yang berhak mereset log presensi.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  await clearLogs();
  attendanceEmitter.emit('attendance', { type: 'reset' });
  return new Response(JSON.stringify({ status: 'success', message: 'Log presensi berhasil direset' }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

// Helper pemfilter UID: Mengekstrak UID Decimal / ID kartu dari payload scanner/IoT secara presisi
function extractDecimalUid(raw: any): string {
  if (!raw) return '';
  const text = String(raw).trim();
  if (text.toUpperCase().startsWith('ADM-') || /^(admin|piket)$/i.test(text)) return text.toUpperCase();
  const decMatch = text.match(/(?:UID\s*Decimal|Decimal|Dec)\s*[:=]?\s*([0-9]{6,14})/i);
  if (decMatch && decMatch[1]) return decMatch[1].trim();
  // Bersihkan hanya karakter pemisah seperti spasi, titik dua, enter, strip
  return text.replace(/[:\s\-\.\r\n]/g, '').trim();
}

function makeDeniedResponse(code: string, message: string, line1: string, line2: string, beep: number = 3) {
  return new Response(
    JSON.stringify({
      status: 'error',
      code,
      message,
      lcd: { line1, line2 },
      beep,
      gate: false,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

function extractPayloadValue(body: any, fallbackText: string): string {
  if (typeof body === 'object' && body !== null) {
    for (const key of Object.keys(body)) {
      const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (['uid', 'rfid', 'id', 'rfiduid', 'cardid', 'card', 'tag', 'data', 'text', 'cardnumber'].includes(k)) {
        if (body[key]) return String(body[key]);
      }
    }
  }
  return fallbackText || '';
}

function isDeviceTokenValid(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const authSession = getVerifiedSession(request, cookies);
    const isPureAdmin = Boolean(authSession?.isPureAdmin);
    const metaEnv = ((import.meta as any).env || {}) as Record<string, string | undefined>;
    const expectedDeviceToken = (metaEnv.DEVICE_TOKEN || process.env.DEVICE_TOKEN || '').trim();
    if (expectedDeviceToken) {
      const providedToken = (request.headers.get('x-device-token') || '').trim();
      const hasValidToken = providedToken !== '' && isDeviceTokenValid(providedToken, expectedDeviceToken);
      const hasAdminSession = Boolean(authSession?.isAdmin || isPureAdmin);
      if (!hasValidToken && !hasAdminSession) {
        return new Response(
          JSON.stringify({
            status: 'error',
            code: 'UNAUTHORIZED_DEVICE',
            message: 'Token perangkat tidak valid atau tidak ditemukan.',
            lcd: { line1: 'AKSES DITOLAK', line2: 'TOKEN TDK VALID' },
            beep: 3,
            gate: false,
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }
    const contentType = request.headers.get('content-type') || '';
    let body: any = {};
    let rawInput = '';

    if (contentType.includes('application/json')) {
      body = await request.json().catch(() => ({}));
      rawInput = extractPayloadValue(body, typeof body === 'string' ? body : '');
    } else {
      const text = await request.text().catch(() => '');
      try {
        body = JSON.parse(text);
        rawInput = extractPayloadValue(body, text);
      } catch {
        rawInput = text;
      }
    }

    const isOfflineSync = body?.is_offline_sync === true;
    const rawEventId = typeof body?.event_id === 'string' ? body.event_id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
    const eventLogId = rawEventId ? `ATT-EVT-${rawEventId}` : '';
    const currentTime = Date.now();
    if (!isOfflineSync && currentTime - lastSyncTimestamp > SYNC_THROTTLE_MS) {
      lastSyncTimestamp = currentTime;
      // Jalankan sinkronisasi mandiri di background tanpa menahan proses tap RFID
      syncDailyAttendanceAndPermissions().catch(() => {});
    }

    const uid = extractDecimalUid(rawInput);

    if (!uid) {
      return makeDeniedResponse('UID_EMPTY', 'ID/UID wajib dikirim', 'ID/UID KOSONG', 'TEMPEL KARTU', 2);
    }

    // Step 1: Cek apakah ID terdaftar dengan lookup 1 baris (hemat kuota baca Turso)
    const student = (await findStudentByRfid(uid)) || (await getStudentById(uid));
    if (!student) {
      console.warn(`[PRESENSI] UID [${uid}] belum terdaftar.`);
      return makeDeniedResponse('CARD_UNKNOWN', `ID/UID [${uid}] belum terdaftar di sistem`, 'KARTU TDK ADA', 'HUBUNGI PETUGAS', 3);
    }

    if (student.role === 'admin') {
      return makeDeniedResponse('ADMIN_NO_ATTENDANCE', 'Akun Administrator tidak mengikuti presensi gerbang.', 'AKUN ADMIN', 'TIDAK PRESENSI', 2);
    }

    console.info(`[PRESENSI] ${student.name} (${student.className})`);

    // Tolak presensi jika siswa telah berstatus Alumni
    if (student.className && (student.className.toLowerCase().includes('alumni') || student.className.toLowerCase().includes('lulus'))) {
      return makeDeniedResponse('ALUMNI_INACTIVE', `Kartu Tidak Aktif: ${student.name} telah berstatus Alumni (${student.className}).`, 'KARTU ALUMNI', 'TIDAK AKTIF', 3);
    }

    // Konfigurasi Jam Operasional Dinamis dari Turso
    const settings = await getSettings();
    const bukaMinutes = timeToMinutes(settings.jamBuka);
    const masukMinutes = timeToMinutes(settings.jamMasuk);
    const pulangMinutes = timeToMinutes(settings.jamPulang);

    // Waktu WIB, Support ESP32 captured_at & time_valid, serta Simulasi Waktu (Khusus Admin Murni)
    const hasCapturedAtField = typeof body === 'object' && body !== null && Object.prototype.hasOwnProperty.call(body, 'captured_at');
    const rawCapturedAt = body?.captured_at;
    let tapDate = new Date();
    let isNtpMissingFallback = body?.time_valid === false;

    if (!isNtpMissingFallback && hasCapturedAtField) {
      if (rawCapturedAt === null || (typeof rawCapturedAt === 'string' && rawCapturedAt.trim() === '')) {
        isNtpMissingFallback = true;
      } else if (typeof rawCapturedAt === 'string') {
        const parsedCapturedAt = new Date(rawCapturedAt.trim());
        if (Number.isNaN(parsedCapturedAt.getTime())) {
          return makeDeniedResponse('INVALID_CAPTURED_AT', 'Format captured_at harus ISO-8601 yang valid atau null', 'FORMAT WAKTU SALAH', 'CEK CAPTURED_AT', 2);
        }
        tapDate = parsedCapturedAt;
      } else {
        return makeDeniedResponse('INVALID_CAPTURED_AT', 'Format captured_at harus string ISO-8601 atau null', 'FORMAT WAKTU SALAH', 'CEK CAPTURED_AT', 2);
      }
    }

    const dateStr = tapDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const realTimeStr = tapDate.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' });
    const rawCustomTime = (body.simulatedTime || body.time || body.scanTime || '').trim();
    let customTime = '';
    if (isPureAdmin && rawCustomTime && !hasCapturedAtField) {
      const tm = rawCustomTime.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
      if (!tm) {
        return makeDeniedResponse('INVALID_SIMULATED_TIME', 'Format waktu simulasi harus HH:MM (00:00 - 23:59)', 'FORMAT WAKTU SALAH', 'GUNAKAN HH:MM', 2);
      }
      customTime = `${tm[1].padStart(2, '0')}:${tm[2]}:${tm[3] || '00'}`;
    }
    const timeStr = customTime || realTimeStr;

    const [hh, mm] = timeStr.split(':').map(Number);
    const totalMinutes = hh * 60 + mm;

    // Tentukan Sesi Presensi: Pagi (Masuk) atau Siang (Pulang)
    const validCustomType = (isPureAdmin && (body.type === 'masuk' || body.type === 'pulang')) ? body.type : undefined;
    const session: 'masuk' | 'pulang' = validCustomType || (isNtpMissingFallback ? 'masuk' : (totalMinutes < pulangMinutes ? 'masuk' : 'pulang'));

    const isStaff = student.role === 'guru';

    // Step 1b: Cek Hari Libur (Minggu / Libur Nasional / Libur Semester)
    const holidayInfo = await isHolidayDate(dateStr);
    if (holidayInfo.isHoliday && !isStaff) {
      const reason = holidayInfo.label ? `Hari ini libur: ${holidayInfo.label}` : 'Hari ini hari libur sekolah (Tidak ada KBM)';
      return makeDeniedResponse('HOLIDAY', reason, 'HARI LIBUR', 'TIDAK ADA KBM', 2);
    }

    // Step 2: Cek jadwal gerbang umum (05:00 - 22:59 WIB; tutup tepat pukul 23:00 untuk arsip harian)
    if (!isNtpMissingFallback && (totalMinutes < 5 * 60 || totalMinutes >= 23 * 60)) {
      return makeDeniedResponse('OUT_OF_HOURS', 'Di luar jadwal operasional gerbang (05:00 - 22:59 WIB, tutup pukul 23:00 WIB)', 'GERBANG DITUTUP', 'LUAR JADWAL KBM', 3);
    }

    const studentRfidUpper = (student.rfidUid || '').trim().toUpperCase();
    let cachedDayLogs: AttendanceLog[] | null = null;

    // Step 2b: Cek jadwal khusus siswa (tolak jika punya izin aktif atau di luar jadwal operasional)
    if (!isStaff) {
      const toleransiMinutes = timeToMinutes(settings.jamToleransi || '07:40');
      const tutupPulangMinutes = timeToMinutes(settings.jamTutupPulang || '15:00');

      const [currentLogs, allPermissions] = await Promise.all([
        getLogs(true, dateStr),
        getPermissions(),
      ]);
      cachedDayLogs = currentLogs;

      const activePermit = allPermissions.find(
        (p) =>
          p.status === 'Disetujui' &&
          dateStr >= p.startDate &&
          dateStr <= (p.endDate || p.startDate) &&
          (p.studentId === student.id ||
            (p.name && student.name && p.name.trim().toLowerCase() === student.name.trim().toLowerCase())),
      );
      const permitLog = currentLogs.find(
        (l) =>
          studentRfidUpper !== '' &&
          (l.rfidUid || '').trim().toUpperCase() === studentRfidUpper &&
          l.date === dateStr &&
          (l.status === 'Izin' || l.status === 'Dispensasi' || l.status === 'Sakit'),
      );
      if (activePermit || permitLog) {
        const permitType = activePermit?.categoryLabel || permitLog?.status || 'Izin';
        return makeDeniedResponse(
          'PERMIT_ACTIVE',
          `${student.name} berstatus ${permitType} (Disetujui) hari ini. Status tetap ${permitType}, tidak perlu tap gerbang.`,
          'STATUS IZIN AKTIF',
          'TIDAK PERLU TAP',
          2,
        );
      }

      const hasMorningTap = currentLogs.some(
        (l) =>
          studentRfidUpper !== '' &&
          (l.rfidUid || '').trim().toUpperCase() === studentRfidUpper &&
          l.date === dateStr &&
          l.type === 'masuk' &&
          l.status !== 'Alpa'
      );

      // Jika waktu berada di antara batas toleransi masuk dan jam buka kepulangan (misal 11:00 - 13:30 WIB)
      if (!isNtpMissingFallback && totalMinutes > toleransiMinutes && totalMinutes < pulangMinutes) {
        if (hasMorningTap) {
          // Siswa sudah hadir pagi dan mencoba keluar/pulang sebelum jamnya
          return makeDeniedResponse('EARLY_LEAVE', `Presensi kepulangan belum dibuka (Jam pulang pukul ${settings.jamPulang} WIB)`, 'BLM JAM PULANG', `PULANG: ${settings.jamPulang} WIB`, 2);
        } else {
          // Siswa belum hadir dan baru datang saat jam KBM sudah berjalan
          return makeDeniedResponse('LATE_CLOSED', `Presensi masuk telah ditutup (Batas toleransi pukul ${settings.jamToleransi || '07:40'} WIB)`, 'GERBANG TUTUP', 'TERLAMBAT', 3);
        }
      }

      if (!isNtpMissingFallback && session === 'masuk') {
        if (totalMinutes < bukaMinutes) {
          return makeDeniedResponse('BEFORE_OPEN', `Presensi masuk belum dibuka (Gerbang buka pukul ${settings.jamBuka} WIB)`, 'BELUM BUKA', `BUKA: ${settings.jamBuka} WIB`, 2);
        }
        if (totalMinutes > toleransiMinutes) {
          return makeDeniedResponse('LATE_CLOSED', `Presensi masuk telah ditutup (Batas toleransi pukul ${settings.jamToleransi || '07:40'} WIB)`, 'GERBANG TUTUP', 'TERLAMBAT', 3);
        }
      }

      if (!isNtpMissingFallback && session === 'pulang') {
        if (totalMinutes < pulangMinutes) {
          return makeDeniedResponse('EARLY_LEAVE', `Presensi pulang belum dibuka (Kepulangan pukul ${settings.jamPulang} WIB)`, 'BLM JAM PULANG', `PULANG: ${settings.jamPulang} WIB`, 2);
        }
        if (totalMinutes > tutupPulangMinutes) {
          return makeDeniedResponse('PULANG_CLOSED', `Presensi kepulangan telah ditutup (Sesi berakhir pukul ${settings.jamTutupPulang || '15:00'} WIB)`, 'SESI BERAKHIR', 'GERBANG DITUTUP', 3);
        }
      }
    }

    // Step 3: Idempotency 2 Tahap
    // Tahap 1: Retry event_id yang sama akibat timeout -> balas HTTP 200 (RETRY_ACK) tanpa simpan ulang
    const logs = cachedDayLogs ?? (await getLogs(true, dateStr));
    if (eventLogId) {
      const existingEventLog = logs.find((l) => l.id === eventLogId && l.date === dateStr);
      if (existingEventLog) {
        return new Response(
          JSON.stringify({
            status: 'success',
            code: 'RETRY_ACK',
            message: `Sync ulang event_id (${rawEventId}) sudah tercatat sebelumnya (${existingEventLog.status} jam ${existingEventLog.time} WIB)`,
            lcd: {
              line1: student.name.slice(0, 16).toUpperCase(),
              line2: `${existingEventLog.time ? existingEventLog.time.slice(0, 5) : ''} WIB`,
            },
            beep: 0,
            gate: false,
            data: existingEventLog,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    // Tahap 2: Cek Anti Double-Tap beda event_id (Staff: hanya 1x sehari, Siswa: 1x per sesi)
    const existing = logs.find((l) => {
      const matchRfid =
        studentRfidUpper !== '' &&
        (l.rfidUid || '').trim().toUpperCase() === studentRfidUpper &&
        l.date === dateStr;
      if (!matchRfid) return false;
      if (isStaff) return true; // Guru & Admin hanya absen satu kali sehari
      // Abaikan tiket Alpa otomatis agar siswa yang tap tetap bisa masuk dan mengganti status jadi Hadir/Terlambat
      return l.type === session && l.status !== 'Alpa';
    });

    if (existing) {
      return new Response(
        JSON.stringify({
          status: 'warning',
          code: 'ALREADY_TAPPED',
          message: isStaff
            ? `Staff/Pendidik (${student.name}) sudah melakukan presensi hari ini (jam ${existing.time} WIB)`
            : `${student.name} sudah absen ${session === 'masuk' ? 'masuk' : 'pulang'} hari ini (${existing.status} jam ${existing.time} WIB)`,
          lcd: {
            line1: 'SUDAH ABSEN',
            line2: `${existing.time ? existing.time.slice(0, 5) : ''} WIB`,
          },
          beep: 2,
          gate: false,
          data: existing,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Cek Poin Disiplin Siswa (ide.txt)
    let studentPoints = 100;
    if (!isStaff) {
      const pSum = await getStudentPointSummary(student.id, student.rfidUid);
      studentPoints = pSum.totalPoints;
      if (studentPoints <= 0) {
        return makeDeniedResponse('POINTS_ZERO', 'Akses Ditolak: Poin siswa 0 (Terkunci). Silahkan temui Guru Piket atau Wakasis untuk persetujuan / reset poin.', 'AKSES TERKUNCI', 'POIN ANDA 0', 4);
      }
    }

    // Status: Staff tidak ada terlambat (selalu Hadir), siswa ada kalkulasi keterlambatan
    let status: 'Hadir' | 'Terlambat' | 'Pulang' | 'Bolos' | 'Alpa' | 'Libur';
    let message: string;
    let deductionInfo: any = null;

    if (isStaff) {
      status = 'Hadir';
      message = `Presensi Pendidik Berhasil (${student.name}) - Hadir Bertugas`;
    } else if (session === 'masuk') {
      const isLate = !isNtpMissingFallback && totalMinutes > masukMinutes;
      status = isLate ? 'Terlambat' : 'Hadir';

      if (isLate) {
        const minutesLate = totalMinutes - masukMinutes;
        const { pointsDeducted, reason } = calculatePointDeduction(minutesLate, settings);
        if (pointsDeducted > 0) {
          const deductionRecord = {
            id: `DED-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
            studentId: student.id,
            rfidUid: student.rfidUid,
            date: dateStr,
            time: timeStr.slice(0, 8),
            minutesLate,
            pointsDeducted,
            reason,
          };
          await savePointDeduction(deductionRecord);
          studentPoints = Math.max(0, studentPoints - pointsDeducted);
          deductionInfo = deductionRecord;
        }

        message = `Presensi Masuk Terlambat (${student.name}) - Telat ${minutesLate} menit.`;
        if (studentPoints < 10) {
          message += ` ⚠️ Peringatan: Poin Anda sisa ${studentPoints} (kurang dari 10), silahkan temui guru terlebih dahulu!`;
        } else if (deductionInfo) {
          message += ` Poin berkurang -${deductionInfo.pointsDeducted} (Sisa ${studentPoints} Poin).`;
        }
      } else {
        message = `Presensi Masuk Tepat Waktu (${student.name})`;
      }
    } else {
      // Sesi Pulang / Siang
      // Periksa apakah siswa sudah melakukan presensi masuk di pagi hari
      const morningLog = logs.find(
        (l) =>
          studentRfidUpper !== '' &&
          (l.rfidUid || '').trim().toUpperCase() === studentRfidUpper &&
          l.date === dateStr &&
          l.type === 'masuk'
      );

      if (!morningLog || morningLog.status === 'Alpa') {
        // Siswa tidak hadir di waktu pagi -> status tetap Alpa dan gerbang ditolak (1 log pulang Alpa & 1x potong poin per hari)
        const pulangAlpaId = `ATT-ALPA-PULANG-${student.id}-${dateStr}`;
        const existingPulangAlpa = logs.find(
          (l) =>
            l.date === dateStr &&
            l.type === 'pulang' &&
            l.status === 'Alpa' &&
            (l.id === pulangAlpaId ||
              (studentRfidUpper !== '' && (l.rfidUid || '').trim().toUpperCase() === studentRfidUpper)),
        );
        const alpaLog: AttendanceLog = existingPulangAlpa || {
          id: pulangAlpaId,
          rfidUid: student.rfidUid,
          name: student.name,
          className: student.className,
          role: student.role,
          date: dateStr,
          time: timeStr.slice(0, 8),
          type: 'pulang',
          status: 'Alpa',
        };
        if (!existingPulangAlpa) {
          await saveLog(alpaLog);
        }

        const alpaDed = await applyAlpaPointDeductionOnce(
          student,
          dateStr,
          timeStr,
          settings,
          'Alpa: Tidak melakukan presensi masuk pagi (ditolak saat sesi pulang)',
        );
        if (alpaDed) {
          studentPoints = Math.max(0, studentPoints - alpaDed.pointsDeducted);
        }

        attendanceEmitter.emit('attendance', { type: 'new_log', log: alpaLog, deduction: alpaDed, remainingPoints: studentPoints });

        return new Response(
          JSON.stringify({
            status: 'warning',
            code: 'ALPA_DENIED_GATE',
            message: `Akses Ditolak (${student.name}): Anda tidak terdaftar presensi masuk pagi. Status tetap Alpa, silahkan melapor ke guru piket.`,
            data: alpaLog,
            points: studentPoints,
            deduction: alpaDed,
            lcd: { line1: student.name.slice(0, 16).toUpperCase(), line2: 'ALPA-TEMUI PIKET' },
            beep: 3,
            gate: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      } else if (morningLog.status === 'Terlambat') {
        // Siswa pagi terlambat -> label presensi tetap Terlambat (tidak berubah jadi Hadir)
        status = 'Terlambat';
        message = `Presensi Kepulangan Berhasil (${student.name}) - Status: Terlambat`;
      } else {
        // Siswa hadir tepat waktu -> status Hadir
        status = 'Hadir';
        message = `Presensi Kepulangan Berhasil (${student.name}) - Status: Hadir`;
      }
    }

    const newLog: AttendanceLog = {
      id: eventLogId || `ATT-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
      rfidUid: student.rfidUid,
      name: student.name,
      className: student.className,
      role: student.role,
      date: dateStr,
      time: timeStr.slice(0, 8),
      type: session,
      status,
    };

    if (newLog.type === 'masuk' && newLog.status !== 'Alpa') {
      await deleteStudentAlpaLogsForDate(student.id, student.rfidUid, dateStr);
    }
    await saveLog(newLog);

    attendanceEmitter.emit('attendance', { type: 'new_log', log: newLog, deduction: deductionInfo, remainingPoints: studentPoints });

    let lcdLine1 = student.name.slice(0, 16).toUpperCase();
    let lcdLine2 = 'HADIR';
    let beepCount = 1;
    let codeStr = 'SUCCESS_ONTIME';

    if (isStaff) {
      codeStr = 'SUCCESS_STAFF';
      lcdLine2 = 'HADIR BERTUGAS';
    } else if (session === 'masuk') {
      if (status === 'Terlambat') {
        codeStr = 'SUCCESS_LATE';
        beepCount = 2;
        lcdLine2 = studentPoints < 10 ? 'TEMUI GURU' : `TELAT - POIN ${studentPoints}`;
      } else {
        codeStr = 'SUCCESS_ONTIME';
        lcdLine2 = `HADIR - POIN ${studentPoints}`;
      }
    } else {
      codeStr = 'SUCCESS_PULANG';
      lcdLine2 = status === 'Terlambat' ? 'PULANG (TELAT)' : 'PULANG';
    }

    return new Response(
      JSON.stringify({
        status: 'success',
        code: codeStr,
        message,
        data: newLog,
        points: studentPoints,
        deduction: deductionInfo,
        lcd: { line1: lcdLine1, line2: lcdLine2.slice(0, 16) },
        beep: beepCount,
        gate: true,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        status: 'error',
        code: 'SERVER_EXCEPTION',
        message: err.message,
        lcd: { line1: 'SISTEM ERROR', line2: 'COBA LAGI NANTI' },
        beep: 3,
        gate: false,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
