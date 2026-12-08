export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, isAuthorizedAdminOrCron, jsonAuthError } from '../../../utils/authSession';
import { checkAndApplyBolos, getLogs, getStudents } from '../../../utils/attendanceStorage';
import { getSettings, saveSchedulerStateAsync } from '../../../utils/settingsStorage';
import { evaluateCronGuard, getWibNow } from '../../../utils/cronWorker';

export const GET: APIRoute = async ({ request, cookies }) => {
  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action') || '';
    if (action === 'run') {
      if (!isAuthorizedAdminOrCron(request, cookies)) {
        return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Admin atau Cron terotorisasi yang berhak memicu evaluasi bolos.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const dateStr = url.searchParams.get('date') || getWibNow().dateStr;
      const force = url.searchParams.get('force') === '1' || url.searchParams.get('force') === 'true';
      const guard = await evaluateCronGuard('bolos', dateStr, force);
      if (!guard.shouldRun) {
        return new Response(JSON.stringify({ status: 'skipped', reason: guard.reason, message: guard.message, data: guard }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const result = await checkAndApplyBolos(dateStr);
      await saveSchedulerStateAsync({
        lastBolosDate: dateStr,
        lastStatusMessage: `Sukses Evaluasi Bolos: ${result.bolosCount} siswa bolos ditindaklanjuti.`,
      });
      return new Response(JSON.stringify({
        status: 'success',
        message: `Evaluasi bolos selesai: ${result.bolosCount} siswa ditindaklanjuti.`,
        data: result,
      }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const session = getVerifiedSession(request, cookies);
    if (!session?.isStaff) {
      return jsonAuthError('Akses Ditolak: Hanya Guru atau Admin yang berhak melihat pemantauan bolos.', session ? 403 : 401);
    }
    const dateStr = url.searchParams.get('date') || getWibNow().dateStr;

    const [dateLogs, students] = await Promise.all([
      getLogs(false, dateStr),
      getStudents(),
    ]);

    const morningMap = new Map<string, any>();
    const afternoonSet = new Set<string>();
    const bolosSet = new Set<string>();

    dateLogs.forEach((l) => {
      if (l.role !== 'siswa') return;
      const u = (l.rfidUid || '').toUpperCase().trim();
      if (!u) return;
      if (l.type === 'masuk' && l.status !== 'Alpa') morningMap.set(u, l);
      if (l.type === 'pulang') {
        afternoonSet.add(u);
        if (l.status === 'Bolos') bolosSet.add(u);
      }
    });

    // Siswa yang berpotensi bolos (hadir pagi tapi belum pulang)
    const pendingBolos: any[] = [];
    const confirmedBolos: any[] = [];

    const settings = await getSettings();
    const bolosPts = Number(settings.poinBolos) >= 0 ? Number(settings.poinBolos) : 10;

    students.forEach((s) => {
      if (s.role === 'siswa') {
        const u = (s.rfidUid || '').toUpperCase().trim();
        if (!u) return;
        if (morningMap.has(u)) {
          if (bolosSet.has(u)) {
            confirmedBolos.push({ student: s, masukLog: morningMap.get(u), status: `Sudah Dihukum Bolos (-${bolosPts} Poin)` });
          } else if (!afternoonSet.has(u)) {
            pendingBolos.push({ student: s, masukLog: morningMap.get(u), status: 'Belum Presensi Pulang' });
          }
        }
      }
    });

    return new Response(JSON.stringify({
      status: 'success',
      date: dateStr,
      pendingCount: pendingBolos.length,
      confirmedCount: confirmedBolos.length,
      pendingBolos,
      confirmedBolos,
    }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    if (!isAuthorizedAdminOrCron(request, cookies)) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Kepala Sekolah, Waka, atau Admin yang berhak mengeksekusi sanksi bolos.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = await request.json().catch(() => ({}));
    const dateStr = body.date || getWibNow().dateStr;
    const studentId = body.studentId || '';

    const result = await checkAndApplyBolos(dateStr, studentId);
    if (!studentId) {
      await saveSchedulerStateAsync({
        lastBolosDate: dateStr,
        lastStatusMessage: `Sukses Evaluasi Bolos: ${result.bolosCount} siswa bolos ditindaklanjuti.`,
      });
    }
    const rawBolos = Number((await getSettings()).poinBolos);
    const defaultBolosPts = Number.isFinite(rawBolos) && rawBolos >= 0 ? Math.floor(rawBolos) : 10;
    const bolosPts = result.penalizedStudents[0]?.pointsDeducted ?? defaultBolosPts;
    const singleNote = bolosPts > 0
      ? `-${bolosPts} poin`
      : '0 poin tambahan - sudah dipotong Alpa / aturan 0';
    return new Response(JSON.stringify({
      status: 'success',
      message: studentId
        ? `Siswa ${result.penalizedStudents[0]?.name || studentId} berhasil ditindaklanjuti (${singleNote}).`
        : `Evaluasi bolos selesai: ${result.bolosCount} siswa ditindaklanjuti (${defaultBolosPts > 0 ? `-${defaultBolosPts} poin` : '0 poin'}).`,
      data: result,
    }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
