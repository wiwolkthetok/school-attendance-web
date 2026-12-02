import { turso, initDatabase } from './tursoClient';
import { getHolidays, isHolidayDate, eachDateInRange } from './holidayStorage';
import fs from 'node:fs';
import path from 'node:path';

const permissionsPath = path.resolve('src/data/permissions.json');

export interface Permission {
  id: string;
  studentId: string;
  name: string;
  className: string;
  category: 'sakit' | 'dispensasi' | 'keluarga';
  categoryLabel: string;
  title: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  status: 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Selesai';
  attachmentNote: string;
  jurusan?: string;
  photoProof?: string;
  approvedBy?: string;
  approvedAt?: string;
}

let cachedPermissions: Permission[] | null = null;
let cachedPermissionsTime = 0;
const PERMISSIONS_CACHE_TTL = 30 * 1000;

export function invalidatePermissionsCache(): void {
  cachedPermissions = null;
  cachedPermissionsTime = 0;
}

export async function getPermissions(forceRefresh = false): Promise<Permission[]> {
  if (!forceRefresh && cachedPermissions && Date.now() - cachedPermissionsTime < PERMISSIONS_CACHE_TTL) {
    return cachedPermissions;
  }

  await initDatabase();
  try {
    const res = await turso.execute('SELECT * FROM permissions ORDER BY start_date DESC;');
    const result: Permission[] = res.rows.map((r: any) => ({
      id: String(r.id),
      studentId: String(r.student_id),
      name: String(r.name),
      className: String(r.class_name),
      category: r.category as 'sakit' | 'dispensasi' | 'keluarga',
      categoryLabel: String(r.category_label || ''),
      title: String(r.title),
      startDate: String(r.start_date),
      endDate: String(r.end_date),
      daysCount: Number(r.days_count) || 1,
      status: r.status as 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Selesai',
      attachmentNote: String(r.attachment_note || ''),
      jurusan: String(r.jurusan || ''),
      photoProof: String(r.photo_proof || ''),
      approvedBy: String(r.approved_by || ''),
      approvedAt: String(r.approved_at || ''),
    }));
    cachedPermissions = result;
    cachedPermissionsTime = Date.now();
    return result;
  } catch (err) {
    console.error('Turso getPermissions error, fallback ke local JSON:', err);
    try {
      if (fs.existsSync(permissionsPath)) {
        const raw = JSON.parse(fs.readFileSync(permissionsPath, 'utf-8'));
        cachedPermissions = raw;
        cachedPermissionsTime = Date.now();
        return raw;
      }
      return [];
    } catch {
      return [];
    }
  }
}

export async function savePermission(data: Omit<Permission, 'id'>): Promise<Permission> {
  await initDatabase();
  const id = `PRM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newPerm: Permission = { ...data, id };

  await turso.execute({
    sql: `INSERT INTO permissions (id, student_id, name, class_name, category, category_label, title, start_date, end_date, days_count, status, attachment_note, jurusan, photo_proof) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    args: [
      newPerm.id,
      newPerm.studentId,
      newPerm.name,
      newPerm.className,
      newPerm.category,
      newPerm.categoryLabel,
      newPerm.title,
      newPerm.startDate,
      newPerm.endDate,
      newPerm.daysCount,
      newPerm.status,
      newPerm.attachmentNote,
      newPerm.jurusan || '',
      newPerm.photoProof || '',
    ],
  });

  // Perbarui file lokal permissions.json (opsional, diabaikan di filesystem read-only)
  try {
    let list: Permission[] = [];
    if (fs.existsSync(permissionsPath)) {
      list = JSON.parse(fs.readFileSync(permissionsPath, 'utf-8'));
    }
    const existIdx = list.findIndex((p) => p.id === id);
    if (existIdx >= 0) {
      list[existIdx] = newPerm;
    } else {
      list.push(newPerm);
    }
    fs.writeFileSync(permissionsPath, JSON.stringify(list, null, 2), 'utf-8');
  } catch {}

  invalidatePermissionsCache();
  return newPerm;
}

export async function updatePermission(id: string, data: Partial<Permission>): Promise<Permission | null> {
  await initDatabase();
  try {
    const existing = (await getPermissions()).find((p) => p.id === id);
    if (!existing) return null;

    const merged: Permission = { ...existing };
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) {
        (merged as any)[k] = v;
      }
    }

    await turso.execute({
      sql: `
        UPDATE permissions SET
          category = ?,
          category_label = ?,
          title = ?,
          start_date = ?,
          end_date = ?,
          days_count = ?,
          attachment_note = ?,
          jurusan = ?,
          photo_proof = ?
        WHERE id = ?;
      `,
      args: [
        merged.category ?? '',
        merged.categoryLabel ?? '',
        merged.title ?? '',
        merged.startDate ?? '',
        merged.endDate ?? '',
        merged.daysCount ?? 1,
        merged.attachmentNote ?? '',
        merged.jurusan ?? '',
        merged.photoProof ?? '',
        id,
      ],
    });

    invalidatePermissionsCache();
    return merged;
  } catch (err) {
    console.error('Turso updatePermission error:', err);
    return null;
  }
}

export async function deletePermission(id: string): Promise<boolean> {
  await initDatabase();
  try {
    const res = await turso.execute({
      sql: 'DELETE FROM permissions WHERE id = ?;',
      args: [id],
    });
    invalidatePermissionsCache();
    return res.rowsAffected > 0;
  } catch (err) {
    console.error('Turso deletePermission error:', err);
    return false;
  }
}

export async function updatePermissionStatus(
  id: string,
  status: 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Selesai',
  approvedBy?: string
): Promise<Permission | null> {
  await initDatabase();
  const approvedAt = new Date().toISOString();
  try {
    if (approvedBy !== undefined && approvedBy !== '') {
      await turso.execute({
        sql: 'UPDATE permissions SET status = ?, approved_by = ?, approved_at = ? WHERE id = ?;',
        args: [status, approvedBy, approvedAt, id],
      });
    } else {
      await turso.execute({
        sql: 'UPDATE permissions SET status = ? WHERE id = ?;',
        args: [status, id],
      });
    }

    const res = await turso.execute({
      sql: 'SELECT * FROM permissions WHERE id = ?;',
      args: [id],
    });
    invalidatePermissionsCache();
    if (!res.rows.length) return null;
    const r: any = res.rows[0];

    return {
      id: String(r.id),
      studentId: String(r.student_id),
      name: String(r.name),
      className: String(r.class_name),
      category: r.category as 'sakit' | 'dispensasi' | 'keluarga',
      categoryLabel: String(r.category_label || ''),
      title: String(r.title),
      startDate: String(r.start_date),
      endDate: String(r.end_date),
      daysCount: Number(r.days_count) || 1,
      status: r.status as 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Selesai',
      attachmentNote: String(r.attachment_note || ''),
      jurusan: String(r.jurusan || ''),
      photoProof: String(r.photo_proof || ''),
      approvedBy: String(r.approved_by || ''),
      approvedAt: String(r.approved_at || ''),
    };
  } catch (err) {
    console.error('Turso updatePermissionStatus error:', err);
    return null;
  }
}

/**
 * Otomatis membersihkan data foto bukti surat izin (photo_proof) yang umurnya sudah melebihi 7 hari (1 minggu).
 * Menjaga ukuran database tetap ringan dan hemat memori, sementara rekaman teks status izin tetap tersimpan.
 */
export async function cleanExpiredProofPhotos(days = 7): Promise<{ cleanedCount: number }> {
  await initDatabase();
  const now = new Date();
  const thresholdDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

  try {
    const res = await turso.execute({
      sql: `UPDATE permissions SET photo_proof = '' WHERE start_date < ? AND photo_proof != '' AND photo_proof IS NOT NULL;`,
      args: [thresholdDate],
    });

    return { cleanedCount: res.rowsAffected };
  } catch (err) {
    console.error('cleanExpiredProofPhotos error:', err);
    return { cleanedCount: 0 };
  }
}

/**
 * Otomatis mengarsipkan izin yang tanggal selesainya sudah lampau (endDate < todayStr).
 * Status permohonan diubah menjadi 'Selesai'.
 * Sekaligus membersihkan foto bukti lampau yang berumur lebih dari 7 hari.
 */
export async function archiveExpiredPermissions(todayDate?: string): Promise<{
  archivedCount: number;
  expiredPerms: Permission[];
}> {
  await initDatabase();
  const todayStr = todayDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  await cleanExpiredProofPhotos(7).catch(() => {});
  const permissions = await getPermissions();

  const expired = permissions.filter((p) => p.status === 'Disetujui' && (p.endDate || p.startDate) < todayStr);
  const expiredPerms: Permission[] = [];

  if (expired.length > 0) {
    try {
      await turso.batch(
        expired.map((perm) => ({
          sql: `UPDATE permissions SET status = 'Selesai' WHERE id = ?;`,
          args: [perm.id],
        })),
        'write'
      );
      for (const perm of expired) {
        perm.status = 'Selesai';
        expiredPerms.push(perm);
      }
    } catch (err) {
      console.error('Gagal mengarsipkan izin batch:', err);
    }
  }

  return { archivedCount: expiredPerms.length, expiredPerms };
}

export async function isStudentOnPermitToday(studentId: string, targetDate?: string): Promise<Permission | undefined> {
  const date = targetDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const permissions = await getPermissions();
  return permissions.find(
    (p) => p.studentId === studentId && p.status === 'Disetujui' && p.startDate <= date && p.endDate >= date
  );
}

export async function clearPermissions(): Promise<void> {
  await initDatabase();
  try {
    await turso.execute('DELETE FROM permissions;');
    invalidatePermissionsCache();
  } catch (err) {
    console.error('Turso clearPermissions error:', err);
  }
}

/**
 * Pembersihan Total Terfilter:
 * 1. Menghapus total (permanen) berkas yang 'Ditolak'.
 * 2. Menghapus total (permanen) permohonan 'Menunggu' yang masa pengajuannya sudah lewat (endDate < todayWib) alias Kadaluarsa/Hangus.
 * 3. Memindahkan berkas 'Disetujui' yang sudah selesai (endDate < todayWib) ke status 'Selesai' (Arsip Sah) dan menjamin presensi lampau tercatat di attendance_history.
 * 4. Mempertahankan berkas 'Menunggu' dan 'Disetujui' yang masih aktif (hari ini / masa depan).
 */
export async function cleanupPermissionsTotal(targetDate?: string): Promise<{
  deletedRejected: number;
  deletedExpired: number;
  cleanedCompleted: number;
  archivedApproved: number;
  keptActiveCount: number;
}> {
  await initDatabase();
  const todayWib = targetDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const [allPerms, allHolidays, studentRes] = await Promise.all([
    getPermissions(true),
    getHolidays(true),
    turso.execute('SELECT id, rfid_uid, name, role FROM students;').catch(() => ({ rows: [] as any[] })),
  ]);

  const byId = new Map<string, { rfidUid: string; role: string }>();
  const byName = new Map<string, { rfidUid: string; role: string }>();
  for (const r of studentRes.rows) {
    const info = { rfidUid: String(r.rfid_uid || ''), role: String(r.role || 'siswa') };
    if (r.id) byId.set(String(r.id), info);
    if (r.name) byName.set(String(r.name).trim().toLowerCase(), info);
  }

  let deletedRejected = 0;
  let deletedExpired = 0;
  let cleanedCompleted = 0;
  let archivedApproved = 0;
  const statements: Array<{ sql: string; args: (string | number)[] }> = [];

  for (const p of allPerms) {
    const end = p.endDate || p.startDate;
    if (p.status === 'Ditolak') {
      statements.push({ sql: 'DELETE FROM permissions WHERE id = ?;', args: [p.id] });
      deletedRejected++;
    } else if (p.status === 'Menunggu' && end < todayWib) {
      statements.push({ sql: 'DELETE FROM permissions WHERE id = ?;', args: [p.id] });
      deletedExpired++;
    } else if (p.status === 'Selesai') {
      statements.push({ sql: 'DELETE FROM permissions WHERE id = ?;', args: [p.id] });
      cleanedCompleted++;
    } else if (p.status === 'Disetujui' && end < todayWib) {
      const std = byId.get(p.studentId) || byName.get((p.name || '').trim().toLowerCase());
      const rfidUid = std?.rfidUid || p.studentId;
      const role = std?.role === 'guru' ? 'guru' : 'siswa';
      for (const curDateStr of eachDateInRange(p.startDate, end)) {
        if (curDateStr >= todayWib) continue;
        const holCheck = await isHolidayDate(curDateStr, allHolidays);
        if (holCheck.isHoliday) continue;
        statements.push({
          sql: `INSERT OR REPLACE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
                VALUES (?, ?, ?, ?, ?, ?, '07:00:00', 'masuk', 'Izin');`,
          args: [`ATT-IZIN-${p.id}-${curDateStr}`, rfidUid, p.name, p.className, role, curDateStr],
        });
      }
      statements.push({ sql: 'DELETE FROM permissions WHERE id = ?;', args: [p.id] });
      archivedApproved++;
    }
  }

  if (statements.length > 0) {
    await turso.batch(statements, 'write');
    invalidatePermissionsCache();
  }

  const currentPerms = await getPermissions(true);
  const keptActiveCount = currentPerms.filter((p) => p.status === 'Menunggu' || p.status === 'Disetujui').length;

  return {
    deletedRejected,
    deletedExpired,
    cleanedCompleted,
    archivedApproved,
    keptActiveCount,
  };
}
