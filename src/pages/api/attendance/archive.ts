export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, isAuthorizedAdminOrCron, jsonAuthError } from '../../../utils/authSession';
import { getAttendanceHistory, archiveAndResetDailyLogs, clearAttendanceHistory, syncDailyAttendanceAndPermissions, getStudentById } from '../../../utils/attendanceStorage';
import { saveSchedulerStateAsync } from '../../../utils/settingsStorage';
import { evaluateCronGuard, getWibNow } from '../../../utils/cronWorker';

export const GET: APIRoute = async ({ request, cookies }) => {
  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action');

    if (action === 'sync') {
      if (!isAuthorizedAdminOrCron(request, cookies)) {
        return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Kepala Sekolah, Waka, Admin, atau Cron resmi yang berhak melakukan sinkronisasi arsip.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const targetDate = url.searchParams.get('date') || undefined;
      const syncResult = await syncDailyAttendanceAndPermissions(targetDate);
      return new Response(JSON.stringify(syncResult), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'archive' || action === 'nightly') {
      if (!isAuthorizedAdminOrCron(request, cookies)) {
        return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Administrator atau Cron terotorisasi yang berhak mengarsipkan presensi.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const dateStr = url.searchParams.get('date') || getWibNow().dateStr;
      const force = url.searchParams.get('force') === '1' || url.searchParams.get('force') === 'true';
      const guard = await evaluateCronGuard('archive', dateStr, force);
      if (!guard.shouldRun) {
        return new Response(JSON.stringify({ status: 'skipped', reason: guard.reason, message: guard.message, data: guard }), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      const result = await archiveAndResetDailyLogs(dateStr);
      if (action === 'nightly') {
        await syncDailyAttendanceAndPermissions(dateStr).catch(() => {});
      }
      await saveSchedulerStateAsync({
        lastBolosDate: dateStr,
        lastArchivedDate: dateStr,
        lastStatusMessage: `Sukses Arsip Cron: ${result.message} (${result.archivedCount} log, ${result.bolosCount} bolos)`,
      });
      return new Response(JSON.stringify(result), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const session = getVerifiedSession(request, cookies);
    if (!session) {
      return jsonAuthError('Sesi login diperlukan untuk mengakses arsip presensi.', 401);
    }

    const filter = (url.searchParams.get('filter') || 'all') as 'today' | 'week' | 'month' | 'year' | 'all';
    const studentId = session.isStaff ? url.searchParams.get('studentId') || undefined : undefined;
    const rfidUid = session.isStaff ? url.searchParams.get('rfid') || undefined : undefined;

    const history = await getAttendanceHistory({ filter, studentId, rfidUid });
    const safeHistory = history.map((h) => (h.role === 'admin' ? { ...h, rfidUid: '' } : h));
    if (!session.isStaff) {
      const me = await getStudentById(session.id);
      const myRfidUpper = (me?.rfidUid || '').trim().toUpperCase();
      const myNameLower = (me?.name || '').trim().toLowerCase();
      const scopedHistory = safeHistory.filter(
        (h) =>
          h.status === 'Libur' ||
          (myRfidUpper !== '' && (h.rfidUid || '').trim().toUpperCase() === myRfidUpper) ||
          (myNameLower !== '' && h.name.trim().toLowerCase() === myNameLower)
      );
      return new Response(JSON.stringify(scopedHistory), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify(safeHistory), {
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
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Kepala Sekolah, Waka, atau Admin yang berhak memproses arsip.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = await request.json().catch(() => ({}));
    const action = body.action || '';

    if (action === 'sync') {
      const syncResult = await syncDailyAttendanceAndPermissions(body.date);
      return new Response(JSON.stringify(syncResult), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const dateStr = body.date || getWibNow().dateStr;
    const result = await archiveAndResetDailyLogs(dateStr);
    await saveSchedulerStateAsync({
      lastArchivedDate: dateStr,
      lastStatusMessage: `Trigger Manual Sukses: ${result.message} (${result.archivedCount} log, ${result.bolosCount} bolos)`,
    });
    return new Response(JSON.stringify(result), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  try {
    const session = getVerifiedSession(request, cookies);
    if (!session?.isAdmin) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Kepala Sekolah, Waka, atau Admin yang berhak membersihkan arsip.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await clearAttendanceHistory();
    return new Response(JSON.stringify({ status: 'success', message: 'Tabel arsip historis berhasil dibersihkan.' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

