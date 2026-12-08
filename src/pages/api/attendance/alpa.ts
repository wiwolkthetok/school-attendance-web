export const prerender = false;
import type { APIRoute } from 'astro';
import { isAuthorizedAdminOrCron } from '../../../utils/authSession';
import { checkAndApplyAlpa } from '../../../utils/attendanceStorage';
import { saveSchedulerStateAsync } from '../../../utils/settingsStorage';
import { evaluateCronGuard, getWibNow } from '../../../utils/cronWorker';

export const GET: APIRoute = async ({ request, cookies }) => {
  try {
    if (!isAuthorizedAdminOrCron(request, cookies)) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Admin atau Cron terotorisasi yang berhak memicu evaluasi Alpa.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const url = new URL(request.url);
    const dateStr = url.searchParams.get('date') || getWibNow().dateStr;
    const force = url.searchParams.get('force') === '1' || url.searchParams.get('force') === 'true';
    const guard = await evaluateCronGuard('alpa', dateStr, force);
    if (!guard.shouldRun) {
      return new Response(JSON.stringify({ status: 'skipped', reason: guard.reason, message: guard.message, data: guard }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const result = await checkAndApplyAlpa(dateStr);
    await saveSchedulerStateAsync({
      lastAlpaDate: dateStr,
      lastStatusMessage: `Sukses Evaluasi Alpa: ${result.alpaCount} siswa dicatat Alpa.`,
    });
    return new Response(JSON.stringify({
      status: 'success',
      message: `Status Alpa: ${result.alpaCount} siswa dicatat Alpa.`,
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

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    if (!isAuthorizedAdminOrCron(request, cookies)) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Admin yang berhak memicu evaluasi Alpa.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const body = await request.json().catch(() => ({}));
    const dateStr = body.date || getWibNow().dateStr;
    const result = await checkAndApplyAlpa(dateStr);
    await saveSchedulerStateAsync({
      lastAlpaDate: dateStr,
      lastStatusMessage: `Sukses Evaluasi Alpa: ${result.alpaCount} siswa dicatat Alpa.`,
    });
    return new Response(JSON.stringify({
      status: 'success',
      message: `Evaluasi Alpa selesai: ${result.alpaCount} siswa dicatat Alpa.`,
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
