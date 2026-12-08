export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, jsonAuthError } from '../../utils/authSession';
import { getPermissions, savePermission, updatePermissionStatus, updatePermission, deletePermission, clearPermissions, cleanupPermissionsTotal, type Permission } from '../../utils/permissionStorage';
import { attendanceEmitter } from '../../utils/attendanceEvents';
import { getStudentById, findStudentByName, getLogs, saveLog, invalidateLogsCache } from '../../utils/attendanceStorage';
import { getSettings, getAlpaTriggerTime } from '../../utils/settingsStorage';
import { getHolidays, isHolidayDate, eachDateInRange } from '../../utils/holidayStorage';
import { applyAlpaPointDeductionOnce, removeAttendanceDeductionsForDates } from '../../utils/pointsStorage';
import { turso } from '../../utils/tursoClient';

const PERMISSION_CATEGORY_LABELS: Record<string, string> = {
  sakit: 'Sakit',
  dispensasi: 'Dispensasi',
  keluarga: 'Urusan Keluarga',
};

async function syncApprovedPermissionEffects(updated: Permission, todayWib: string): Promise<void> {
  try {
    const [stdById, allHolidays] = await Promise.all([
      getStudentById(updated.studentId),
      getHolidays(true),
    ]);
    const std = stdById || (updated.name ? await findStudentByName(updated.name) : null);
    const studentUid = std?.rfidUid || updated.studentId;
    const studentRole: 'siswa' | 'guru' = std?.role === 'guru' ? 'guru' : 'siswa';

    for (const curDateStr of eachDateInRange(updated.startDate, updated.endDate)) {
      const permLogId = `ATT-IZIN-${updated.id}-${curDateStr}`;
      await removeAttendanceDeductionsForDates(updated.studentId, studentUid, [curDateStr]);

      const holCheck = await isHolidayDate(curDateStr, allHolidays);
      if (holCheck.isHoliday) continue;

      if (curDateStr < todayWib) {
        await turso.execute({
          sql: `DELETE FROM attendance_history
                WHERE date = ? AND (rfid_uid = ? OR name = ?) AND (status = 'Alpa' OR status = 'Bolos');`,
          args: [curDateStr, studentUid, updated.name],
        });
        await turso.execute({
          sql: `
            INSERT OR REPLACE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
          `,
          args: [permLogId, studentUid, updated.name, updated.className, studentRole, curDateStr, '07:00:00', 'masuk', 'Izin'],
        });
      } else if (curDateStr === todayWib) {
        await turso.execute({
          sql: `DELETE FROM attendance_logs
                WHERE date = ? AND (UPPER(rfid_uid) = UPPER(?) OR LOWER(name) = LOWER(?)) AND (status = 'Alpa' OR status = 'Bolos');`,
          args: [todayWib, studentUid, updated.name],
        });
        invalidateLogsCache();

        const currentLogs = await getLogs(true, todayWib);
        const alreadyLogged = currentLogs.some(
          (l) => l.date === todayWib && (l.rfidUid === studentUid || l.name === updated.name) && l.status !== 'Alpa' && l.status !== 'Bolos',
        );

        if (!alreadyLogged) {
          await saveLog({
            id: permLogId,
            rfidUid: studentUid,
            name: updated.name,
            className: updated.className,
            role: studentRole,
            date: todayWib,
            time: new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' }),
            type: 'masuk',
            status: 'Izin',
          });
        }
      }
    }

    if ((updated.endDate || updated.startDate) < todayWib) {
      await updatePermissionStatus(updated.id, 'Selesai');
      updated.status = 'Selesai';
    }
  } catch (e) {
    console.error('Gagal sync izin disetujui ke database presensi:', e);
  }
}

export const GET: APIRoute = async ({ request, cookies }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session) {
    return jsonAuthError('Sesi login diperlukan untuk mengakses data izin.', 401);
  }
  const permissions = await getPermissions();
  let visiblePermissions = permissions;
  if (!session.isStaff) {
    const me = await getStudentById(session.id);
    const myNameLower = (me?.name || '').trim().toLowerCase();
    visiblePermissions = permissions.filter(
      (p) =>
        p.studentId === session.id ||
        (myNameLower !== '' && p.name.trim().toLowerCase() === myNameLower)
    );
  }
  return new Response(JSON.stringify(visiblePermissions), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session) {
    return jsonAuthError('Sesi login diperlukan untuk membatalkan atau menghapus permohonan izin.', 401);
  }
  const isStaff = Boolean(session.isStaff);

  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const clearAll = url.searchParams.get('all') === 'true';

  if (id) {
    const existing = (await getPermissions(true)).find((p) => p.id === id);
    if (!existing) {
      return new Response(JSON.stringify({ status: 'error', message: 'Data permohonan izin tidak ditemukan' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!isStaff) {
      if (existing.studentId !== session.id) {
        return jsonAuthError('Akses Ditolak: Anda hanya berhak membatalkan permohonan izin milik sendiri.', 403);
      }
      if (existing.status !== 'Menunggu') {
        return jsonAuthError('Permohonan izin yang sudah diproses tidak dapat dibatalkan.', 403);
      }
    }

    const success = await deletePermission(id);
    if (!success) {
      return new Response(JSON.stringify({ status: 'error', message: 'Data permohonan izin tidak ditemukan' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    // Hapus juga catatan presensi izin terkait jika pernah disetujui sebelumnya
    try {
      const permLogPrefix = `ATT-IZIN-${id}%`;
      await turso.execute({
        sql: `DELETE FROM attendance_logs WHERE id LIKE ?;`,
        args: [permLogPrefix],
      });
      await turso.execute({
        sql: `DELETE FROM attendance_history WHERE id LIKE ?;`,
        args: [permLogPrefix],
      });
      invalidateLogsCache();
    } catch {}
    attendanceEmitter.emit('attendance', { type: 'permission_updated' });
    return new Response(JSON.stringify({ status: 'success', message: 'Permohonan izin berhasil dibatalkan/dihapus' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (clearAll) {
    if (!isStaff) {
      return jsonAuthError('Akses Ditolak: Hanya Guru atau Admin yang berhak mengosongkan seluruh data izin.', 403);
    }
    await clearPermissions();
    attendanceEmitter.emit('attendance', { type: 'permissions_cleared' });
    return new Response(JSON.stringify({ status: 'success', message: 'Seluruh data izin berhasil dikosongkan.' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ status: 'error', message: 'ID permohonan izin wajib disertakan' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = await request.json().catch(() => ({}));
    const session = getVerifiedSession(request, cookies);
    const isStaff = Boolean(session?.isStaff);

    // Aksi 0: Pembersihan Total Terfilter (Hapus Ditolak, Kadaluarsa, dan Arsip Selesai)
    if (body.action === 'cleanup') {
      if (!isStaff) {
        return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Guru atau Admin yang berhak membersihkan arsip izin.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const result = await cleanupPermissionsTotal();
      attendanceEmitter.emit('attendance', { type: 'permission_updated' });
      const totalCleaned = result.deletedRejected + result.deletedExpired + result.cleanedCompleted + result.archivedApproved;
      return new Response(JSON.stringify({
        status: 'success',
        message: `Pembersihan berhasil: ${totalCleaned} berkas riwayat telah dibersihkan (${result.deletedRejected} ditolak, ${result.cleanedCompleted} arsip selesai, ${result.deletedExpired} kadaluarsa). Tersisa ${result.keptActiveCount} permohonan aktif.`,
        data: result,
      }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Aksi 1: Verifikasi Status oleh Guru/Admin (Disetujui / Ditolak)
    if (body.action === 'update_status') {
      if (!isStaff) {
        return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Guru atau Admin yang berhak memproses status izin.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (!body.id || !body.status) {
        return new Response(JSON.stringify({ status: 'error', message: 'ID dan status permohonan izin wajib disertakan' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const approvedBy = body.approvedBy ? String(body.approvedBy) : undefined;
      const updated = await updatePermissionStatus(body.id, body.status, approvedBy);
      if (!updated) {
        return new Response(JSON.stringify({ status: 'error', message: 'Data permohonan tidak ditemukan' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const todayWib = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      if (body.status === 'Disetujui') {
        await syncApprovedPermissionEffects(updated, todayWib);
      } else {
        // Jika Ditolak atau Menunggu: hapus dari log presensi database jika ada entri izin terkait permohonan ini
        try {
          const permLogPrefix = `ATT-IZIN-${updated.id}%`;
          await turso.execute({
            sql: `DELETE FROM attendance_logs WHERE id LIKE ? OR (name = ? AND date = ? AND status = 'Izin');`,
            args: [permLogPrefix, updated.name, todayWib],
          });
          await turso.execute({
            sql: `DELETE FROM attendance_history WHERE id LIKE ?;`,
            args: [permLogPrefix],
          });
          invalidateLogsCache();

          // Jika ditolak pada hari berjalan setelah batas toleransi (jamToleransi + 1m), tetapkan Alpa & potong poinAlpa 1x (tidak dikembalikan)
          if (updated.status === 'Ditolak' && updated.startDate <= todayWib && (updated.endDate || updated.startDate) >= todayWib) {
            const currentSettings = await getSettings();
            const alpaTrigger = getAlpaTriggerTime(currentSettings.jamToleransi);
            const now = new Date();
            const wibH = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', hour12: false }).format(now), 10) % 24;
            const wibM = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', minute: '2-digit' }).format(now), 10);
            const curMinutes = wibH * 60 + wibM;
            if (curMinutes >= alpaTrigger.minutes) {
              const [currentLogs, stdById] = await Promise.all([
                getLogs(true, todayWib),
                getStudentById(updated.studentId),
              ]);
              const std = stdById || (updated.name ? await findStudentByName(updated.name) : null);
              const stdRfidUpper = (std?.rfidUid || '').trim().toUpperCase();
              const updatedNameLower = (updated.name || '').trim().toLowerCase();
              const hasMorning = currentLogs.some(
                (l) =>
                  l.date === todayWib &&
                  l.type === 'masuk' &&
                  l.status !== 'Alpa' &&
                  ((stdRfidUpper !== '' && (l.rfidUid || '').trim().toUpperCase() === stdRfidUpper) ||
                    (updatedNameLower !== '' && (l.name || '').trim().toLowerCase() === updatedNameLower)),
              );
              if (!hasMorning && std?.role === 'siswa') {
                  await saveLog({
                    id: `ATT-ALPA-${std.id}-${todayWib}`,
                    rfidUid: std.rfidUid || updated.studentId,
                    name: updated.name,
                    className: updated.className,
                    role: 'siswa',
                    date: todayWib,
                    time: alpaTrigger.fullTimeStr,
                    type: 'masuk',
                    status: 'Alpa',
                  });
                  await applyAlpaPointDeductionOnce(
                    std,
                    todayWib,
                    alpaTrigger.fullTimeStr,
                    currentSettings,
                    'Alpa: Permohonan izin ditolak setelah batas jam masuk',
                  );
                }
            }
          }
        } catch {}
      }

      attendanceEmitter.emit('attendance', { type: 'permission_updated', data: updated });
      return new Response(JSON.stringify({ status: 'success', message: 'Status berhasil diperbarui', data: updated }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Aksi 2: Edit Permohonan Izin yang masih 'Menunggu'
    if (body.action === 'edit' && body.id) {
      if (!session) {
        return new Response(JSON.stringify({ status: 'error', message: 'Sesi login diperlukan untuk mengubah permohonan izin.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const existing = (await getPermissions(true)).find((p) => p.id === body.id);
      if (!existing) {
        return new Response(JSON.stringify({ status: 'error', message: 'Data permohonan izin tidak ditemukan' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (!isStaff) {
        if (existing.studentId !== session.id) {
          return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Anda hanya berhak mengedit permohonan izin milik sendiri.' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (existing.status !== 'Menunggu') {
          return new Response(JSON.stringify({ status: 'error', message: 'Permohonan izin yang sudah diproses tidak dapat diubah.' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      const updated = await updatePermission(body.id, {
        category: body.category as ('sakit' | 'dispensasi' | 'keluarga' | undefined),
        categoryLabel: body.categoryLabel,
        title: body.title,
        startDate: body.startDate,
        endDate: body.endDate,
        daysCount: Number(body.daysCount) || 1,
        attachmentNote: body.attachmentNote,
        jurusan: body.jurusan || '',
        photoProof: body.photoProof || '',
      });
      if (!updated) {
        return new Response(JSON.stringify({ status: 'error', message: 'Gagal memperbarui permohonan izin' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      attendanceEmitter.emit('attendance', { type: 'permission_updated', data: updated });
      return new Response(JSON.stringify({ status: 'success', message: 'Permohonan izin berhasil diperbarui', data: updated }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Aksi 3: Buat Permohonan Izin Baru (Status awal: Menunggu Persetujuan)
    if (!session) {
      return new Response(JSON.stringify({ status: 'error', message: 'Sesi login diperlukan untuk mengajukan permohonan izin.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!isStaff && body.studentId && String(body.studentId) !== session.id) {
      return new Response(JSON.stringify({ status: 'error', message: 'Akses Ditolak: Siswa hanya boleh mengajukan izin atas nama sendiri.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let officialStudentId = isStaff ? (body.studentId || '') : session.id;
    let officialName = body.name;
    let officialClassName = body.className || '-';
    if (!isStaff) {
      const std = await getStudentById(session.id);
      if (!std) {
        return new Response(JSON.stringify({ status: 'error', message: 'Data akun siswa tidak ditemukan di sistem.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      officialName = std.name;
      officialClassName = std.className || '-';
    }

    if (!officialName || !body.title) {
      return new Response(JSON.stringify({ status: 'error', message: 'Nama dan keterangan alasan permohonan wajib diisi' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const category = (body.category || 'dispensasi') as 'sakit' | 'dispensasi' | 'keluarga';
    const categoryLabel = String(body.categoryLabel || '').trim() || PERMISSION_CATEGORY_LABELS[category] || 'Dispensasi';
    const initialStatus: 'Menunggu' | 'Disetujui' =
      isStaff && body.status === 'Disetujui' ? 'Disetujui' : 'Menunggu';
    const todayWib = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

    const created = await savePermission({
      studentId: officialStudentId,
      name: officialName,
      className: officialClassName,
      category,
      categoryLabel,
      title: body.title,
      startDate: body.startDate || todayWib,
      endDate: body.endDate || todayWib,
      daysCount: Number(body.daysCount) || 1,
      status: initialStatus,
      attachmentNote: body.attachmentNote || 'Surat Izin',
      jurusan: body.jurusan || '',
      photoProof: body.photoProof || '',
    });

    let finalPerm = created;
    if (initialStatus === 'Disetujui') {
      const staffName = body.approvedBy ? String(body.approvedBy) : 'Petugas Sekolah';
      finalPerm = (await updatePermissionStatus(created.id, 'Disetujui', staffName)) || created;
      await syncApprovedPermissionEffects(finalPerm, todayWib);
    }

    attendanceEmitter.emit('attendance', { type: 'permission_updated', data: finalPerm });
    const msg = initialStatus === 'Disetujui'
      ? 'Permohonan izin berhasil dibuat dan langsung disetujui.'
      : 'Permohonan izin berhasil diajukan! Menunggu persetujuan sekolah.';
    return new Response(JSON.stringify({ status: 'success', message: msg, data: finalPerm }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err?.message || 'Gagal memproses data' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
