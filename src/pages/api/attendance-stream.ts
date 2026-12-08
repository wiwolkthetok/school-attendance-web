export const prerender = false;
import type { APIRoute } from 'astro';
import { attendanceEmitter } from '../../utils/attendanceEvents';
import { getVerifiedSession, jsonAuthError } from '../../utils/authSession';
import { getStudentById } from '../../utils/attendanceStorage';

const PUBLIC_SSE_TYPES = new Set([
  'reset',
  'holidays_updated',
  'settings_updated',
  'daily_archived',
  'schedules_updated',
]);

function filterSseEventForStudent(
  data: any,
  sessionId: string,
  myRfidUpper: string,
  myNameLower: string,
): boolean {
  if (!data || typeof data !== 'object') return false;
  const type = String(data.type || '');
  if (PUBLIC_SSE_TYPES.has(type)) return true;

  if (data.log) {
    if (data.log.status === 'Libur') return true;
    const logRfid = String(data.log.rfidUid || '').trim().toUpperCase();
    const logName = String(data.log.name || '').trim().toLowerCase();
    return Boolean(
      (myRfidUpper && logRfid === myRfidUpper) ||
      (myNameLower && logName === myNameLower)
    );
  }

  if (type === 'points_deducted' || type === 'points_reset') {
    const evSid = String(data.studentId || '').trim();
    const evRfid = String(data.rfidUid || '').trim().toUpperCase();
    return Boolean(
      (sessionId && evSid === sessionId) ||
      (myRfidUpper && evRfid === myRfidUpper)
    );
  }

  if (type === 'permission_updated') {
    if (!data.data) return true;
    const d = data.data;
    const dName = String(d.name || '').trim().toLowerCase();
    return Boolean(
      (sessionId && d.studentId === sessionId) ||
      (myNameLower && dName === myNameLower)
    );
  }

  return false;
}

export const GET: APIRoute = async ({ request, cookies }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session) {
    return jsonAuthError('Sesi login diperlukan untuk stream realtime.', 401);
  }

  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return new Response(`event: serverless\ndata: "polling"\n\n`, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  }

  let myRfidUpper = '';
  let myNameLower = '';
  if (!session.isStaff) {
    const me = await getStudentById(session.id);
    myRfidUpper = (me?.rfidUid || '').trim().toUpperCase();
    myNameLower = (me?.name || '').trim().toLowerCase();
  }

  let onAttendance: (data: any) => void;
  let onSettings: (data: any) => void;
  let heartbeatInterval: ReturnType<typeof setInterval>;

  const cleanupStream = () => {
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (onAttendance) {
      attendanceEmitter.off('attendance', onAttendance);
    }
    if (onSettings) {
      attendanceEmitter.off('settings_updated', onSettings);
    }
  };

  const stream = new ReadableStream({
    start(controller) {
      // Kirim pesan inisialisasi awal
      controller.enqueue(new TextEncoder().encode(`event: connected\ndata: "connected"\n\n`));

      // Heartbeat setiap 15 detik agar client tahu SSE masih hidup
      heartbeatInterval = setInterval(() => {
        try {
          controller.enqueue(new TextEncoder().encode(`event: heartbeat\ndata: ${Date.now()}\n\n`));
        } catch {
          cleanupStream();
        }
      }, 15000);

      onAttendance = (data: any) => {
        if (!session.isStaff && !filterSseEventForStudent(data, session.id, myRfidUpper, myNameLower)) {
          return;
        }
        try {
          const payload = `event: attendance\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(new TextEncoder().encode(payload));
        } catch {
          cleanupStream();
        }
      };

      onSettings = (settingsData: any) => {
        try {
          const payload = `event: attendance\ndata: ${JSON.stringify({ type: 'settings_updated', data: settingsData })}\n\n`;
          controller.enqueue(new TextEncoder().encode(payload));
        } catch {
          cleanupStream();
        }
      };

      attendanceEmitter.on('attendance', onAttendance);
      attendanceEmitter.on('settings_updated', onSettings);
    },
    cancel() {
      cleanupStream();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
};
