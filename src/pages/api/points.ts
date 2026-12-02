export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, jsonAuthError } from '../../utils/authSession';
import { getStudents } from '../../utils/attendanceStorage';
import { getStudentPointSummary, getPointDeductions, savePointDeduction, resetStudentPoints, type PointDeduction } from '../../utils/pointsStorage';
import { attendanceEmitter } from '../../utils/attendanceEvents';

export const GET: APIRoute = async ({ request, cookies }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session) {
    return jsonAuthError('Sesi login diperlukan untuk melihat data poin kedisiplinan.');
  }

  const url = new URL(request.url);
  const studentId = url.searchParams.get('studentId') || url.searchParams.get('id') || '';
  const rfidUid = url.searchParams.get('rfid') || url.searchParams.get('uid') || '';

  let targetStudentId = studentId;
  let targetRfid = rfidUid;
  if (!session.isStaff) {
    const me = (await getStudents()).find((s) => s.id === session.id);
    targetStudentId = session.id;
    targetRfid = me?.rfidUid || '';
    const summary = await getStudentPointSummary(targetStudentId, targetRfid);
    return new Response(JSON.stringify(studentId || rfidUid ? summary : summary.deductions), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // Jika dipanggil dengan ID tertentu
  if (targetStudentId || targetRfid) {
    const summary = await getStudentPointSummary(targetStudentId, targetRfid);
    return new Response(JSON.stringify(summary), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // Jika dipanggil tanpa ID, kembalikan semua log pengurangan poin
  const allDeductions = await getPointDeductions();
  return new Response(JSON.stringify(allDeductions), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const session = getVerifiedSession(request, cookies);
    const isWakaOrAdmin = Boolean(session?.isAdmin && !session.isKepsek);

    if (!isWakaOrAdmin) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Administrator dan Waka Kesiswaan yang berhak memotong poin.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = await request.json().catch(() => ({}));
    if (!body.studentId || !body.rfidUid) {
      return new Response(JSON.stringify({ status: 'error', message: 'studentId dan rfidUid wajib dikirim' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const deduction: PointDeduction = {
      id: body.id || `DED-${Date.now()}`,
      studentId: body.studentId,
      rfidUid: body.rfidUid,
      date: body.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }),
      time: body.time || '07:15:00',
      minutesLate: Number(body.minutesLate) || 5,
      pointsDeducted: Number(body.pointsDeducted) || 2,
      reason: body.reason || 'Terlambat sesi pagi gerbang',
    };

    await savePointDeduction(deduction);
    attendanceEmitter.emit('attendance', {
      type: 'points_deducted',
      studentId: deduction.studentId,
      rfidUid: deduction.rfidUid,
      data: deduction,
    });
    return new Response(JSON.stringify({ status: 'success', data: deduction }), {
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

    // Validasi izin: Hanya admin / pejabat berwenang yang dapat mereset poin
    if (!session?.isAdmin) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Kepala Sekolah, Waka, atau Admin yang dapat mereset poin.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const url = new URL(request.url);
    const studentId = url.searchParams.get('studentId') || url.searchParams.get('id') || '';
    const rfidUid = url.searchParams.get('rfid') || url.searchParams.get('uid') || '';

    await resetStudentPoints(studentId, rfidUid);
    attendanceEmitter.emit('attendance', { type: 'points_reset', studentId, rfidUid });
    return new Response(JSON.stringify({ status: 'success', message: 'Seluruh poin kedisiplinan siswa berhasil direset ke 100 Poin penuh (Pemutihan).' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
