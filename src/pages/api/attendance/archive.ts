export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, isAuthorizedAdminOrCron, jsonAuthError } from '../../../utils/authSession';
import { getAttendanceHistory, archiveAndResetDailyLogs, clearAttendanceHistory, syncDailyAttendanceAndPermissions, getStudents } from '../../../utils/attendanceStorage';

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
      const students = await getStudents();
      const me = students.find((s) => s.id === session.id);
      const myRfid = (me?.rfidUid || '').trim();
      const myNameLower = (me?.name || '').trim().toLowerCase();
      const scopedHistory = safeHistory.filter(
        (h) =>
          h.status === 'Libur' ||
          (myRfid !== '' && h.rfidUid === myRfid) ||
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

    const dateStr = body.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const result = await archiveAndResetDailyLogs(dateStr);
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

