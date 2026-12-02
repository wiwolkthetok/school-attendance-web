import { turso, initDatabase } from './tursoClient';
import { readRawSettingsJson, type SchoolSettings } from './settingsStorage';
import fs from 'node:fs';
import path from 'node:path';

const pointsPath = path.resolve('src/data/pointDeductions.json');

export interface PointDeduction {
  id: string;
  studentId: string;
  rfidUid: string;
  date: string;
  time: string;
  minutesLate: number;
  pointsDeducted: number;
  reason: string;
  remainingPoints?: number;
}

/**
 * Hitung pengurangan poin berdasarkan menit keterlambatan sesi pagi & aturan dinamis
 */
export function calculatePointDeduction(
  minutesLate: number,
  settings?: Partial<SchoolSettings>
): { pointsDeducted: number; reason: string } {
  if (minutesLate <= 0) {
    return { pointsDeducted: 0, reason: 'Tepat Waktu (Tidak Ada Pengurangan)' };
  }
  const src = settings || readRawSettingsJson();
  const toPts = (val: any, fallback: number) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const p1 = toPts(src.poinTelat1, 2);
  const p2 = toPts(src.poinTelat2, 3);
  const p3 = toPts(src.poinTelat3, 5);
  const p4 = toPts(src.poinTelat4, 30);
  const p5 = toPts(src.poinTelat5, 40);

  if (minutesLate >= 1 && minutesLate <= 5) {
    return { pointsDeducted: p1, reason: `Terlambat ${minutesLate} menit pada sesi pagi (Kategori 1 - 5 menit: -${p1} Poin)` };
  }
  if (minutesLate > 5 && minutesLate < 10) {
    return { pointsDeducted: p2, reason: `Terlambat ${minutesLate} menit pada sesi pagi (Kategori 6 - 9 menit: -${p2} Poin)` };
  }
  if (minutesLate >= 10 && minutesLate <= 20) {
    return { pointsDeducted: p3, reason: `Terlambat ${minutesLate} menit pada sesi pagi (Kategori 10 - 20 menit: -${p3} Poin)` };
  }
  if (minutesLate > 20 && minutesLate <= 30) {
    return { pointsDeducted: p4, reason: `Terlambat ${minutesLate} menit pada sesi pagi (Kategori 20 - 30 menit: -${p4} Poin)` };
  }
  return { pointsDeducted: p5, reason: `Terlambat berat ${minutesLate} menit pada sesi pagi (> 30 menit: -${p5} Poin)` };
}

export function getAlpaPointValue(settings?: Partial<SchoolSettings>): number {
  const src = settings || readRawSettingsJson();
  const n = Number(src.poinAlpa);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 10;
}

export function buildAlpaDeductionRecord(
  student: { id: string; rfidUid: string },
  dateStr: string,
  timeStr: string,
  pointsDeducted: number,
  reason = 'Alpa: Tidak melakukan presensi masuk tanpa keterangan resmi',
): PointDeduction {
  return {
    id: `DED-ALPA-${student.id}-${dateStr}`,
    studentId: student.id,
    rfidUid: student.rfidUid,
    date: dateStr,
    time: timeStr.slice(0, 8),
    minutesLate: 0,
    pointsDeducted,
    reason,
  };
}

export async function getAlpaDeductedKeysForDate(dateStr: string): Promise<Set<string>> {
  await initDatabase();
  const keys = new Set<string>();
  try {
    const res = await turso.execute({
      sql: `SELECT id, student_id, rfid_uid FROM point_deductions WHERE date = ? AND id LIKE 'DED-ALPA-%';`,
      args: [dateStr],
    });
    for (const r of res.rows) {
      if (r.id) keys.add(String(r.id).toUpperCase());
      if (r.student_id) keys.add(String(r.student_id).trim().toUpperCase());
      if (r.rfid_uid) keys.add(String(r.rfid_uid).trim().replace(/\s+/g, '').toUpperCase());
    }
  } catch (err) {
    console.error('Turso getAlpaDeductedKeysForDate error:', err);
  }
  return keys;
}

export async function hasAlpaDeductionForDate(studentId: string, rfidUid: string, dateStr: string): Promise<boolean> {
  await initDatabase();
  const dedId = `DED-ALPA-${studentId}-${dateStr}`;
  const cleanSid = (studentId || '').trim();
  const cleanRfid = (rfidUid || '').trim().replace(/\s+/g, '');
  try {
    const res = await turso.execute({
      sql: `SELECT id FROM point_deductions
            WHERE date = ? AND (id = ? OR ((UPPER(student_id) = UPPER(?) OR UPPER(rfid_uid) = UPPER(?)) AND id LIKE 'DED-ALPA-%'))
            LIMIT 1;`,
      args: [dateStr, dedId, cleanSid, cleanRfid],
    });
    return res.rows.length > 0;
  } catch {
    return false;
  }
}

export async function applyAlpaPointDeductionOnce(
  student: { id: string; rfidUid: string },
  dateStr: string,
  timeStr: string,
  settings?: Partial<SchoolSettings>,
  reason?: string,
): Promise<PointDeduction | null> {
  const pts = getAlpaPointValue(settings);
  if (pts <= 0) return null;
  if (await hasAlpaDeductionForDate(student.id, student.rfidUid, dateStr)) {
    return null;
  }
  const record = buildAlpaDeductionRecord(student, dateStr, timeStr, pts, reason);
  await savePointDeduction(record);
  return record;
}

export async function removeAttendanceDeductionsForDates(
  studentId: string,
  rfidUid: string,
  dates: string[],
  prefixes: ('DED-ALPA-' | 'DED-BOLOS-')[] = ['DED-ALPA-', 'DED-BOLOS-'],
): Promise<number> {
  if (!dates.length || !prefixes.length) return 0;
  await initDatabase();
  const cleanSid = (studentId || '').trim();
  const cleanRfid = (rfidUid || '').trim().replace(/\s+/g, '');
  const statements = dates.flatMap((d) =>
    prefixes.map((prefix) => ({
      sql: `DELETE FROM point_deductions
            WHERE date = ? AND (id = ? OR ((UPPER(student_id) = UPPER(?) OR UPPER(rfid_uid) = UPPER(?)) AND id LIKE ?));`,
      args: [d, `${prefix}${cleanSid}-${d}`, cleanSid, cleanRfid, `${prefix}%`],
    })),
  );
  try {
    const results = await turso.batch(statements, 'write');
    return results.reduce((sum, r) => sum + Number(r.rowsAffected || 0), 0);
  } catch (err) {
    console.error('Turso removeAttendanceDeductionsForDates error:', err);
    return 0;
  }
}

/**
 * Ambil tanggal awal minggu berjalan (Senin jam 00:00:00 WIB)
 */
export function getStartOfCurrentWeekDate(): string {
  const now = new Date();
  const dayOfWeek = now.getDay(); // 0 = Minggu, 1 = Senin, dst.
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  return monday.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

/**
 * Reset otomatis mingguan: Hapus catatan riwayat sebelum minggu berjalan
 * agar riwayat bersih dan tidak memenuhi local storage / database
 */
export async function pruneOldPointDeductions(): Promise<void> {
  await initDatabase();
  const startOfWeek = getStartOfCurrentWeekDate();
  try {
    await turso.execute({
      sql: 'DELETE FROM point_deductions WHERE date < ?;',
      args: [startOfWeek],
    });
  } catch (err) {
    console.error('pruneOldPointDeductions error:', err);
  }
}

export async function getPointDeductions(studentId?: string, rfidUid?: string): Promise<PointDeduction[]> {
  await initDatabase();
  // Catatan: Poin kedisiplinan TIDAK reset otomatis berkala, hanya direset manual oleh Admin (Kepsek / Waka Kesiswaan)
  try {
    let sql = 'SELECT * FROM point_deductions ORDER BY date DESC, time DESC;';
    let args: any[] = [];

    const cleanSid = (studentId || '').trim();
    const cleanRfid = (rfidUid || '').trim().replace(/\s+/g, '');

    if (cleanSid && cleanRfid) {
      sql = 'SELECT * FROM point_deductions WHERE UPPER(student_id) = UPPER(?) OR UPPER(rfid_uid) = UPPER(?) ORDER BY date DESC, time DESC;';
      args = [cleanSid, cleanRfid];
    } else if (cleanSid) {
      sql = 'SELECT * FROM point_deductions WHERE UPPER(student_id) = UPPER(?) ORDER BY date DESC, time DESC;';
      args = [cleanSid];
    } else if (cleanRfid) {
      sql = 'SELECT * FROM point_deductions WHERE UPPER(rfid_uid) = UPPER(?) ORDER BY date DESC, time DESC;';
      args = [cleanRfid];
    }

    const res = await turso.execute({ sql, args });
    return res.rows.map((r: any) => ({
      id: String(r.id),
      studentId: String(r.student_id),
      rfidUid: String(r.rfid_uid),
      date: String(r.date),
      time: String(r.time),
      minutesLate: Number(r.minutes_late),
      pointsDeducted: Number(r.points_deducted),
      reason: String(r.reason),
    }));
  } catch (err) {
    console.error('Turso getPointDeductions error, fallback local JSON:', err);
    try {
      if (!fs.existsSync(pointsPath)) return [];
      const all: PointDeduction[] = JSON.parse(fs.readFileSync(pointsPath, 'utf-8'));
      const cleanSid = (studentId || '').trim().toUpperCase();
      const cleanRfid = (rfidUid || '').trim().toUpperCase().replace(/\s+/g, '');

      if (cleanSid && cleanRfid) {
        return all.filter((p) => (p.studentId && p.studentId.toUpperCase() === cleanSid) || (p.rfidUid && p.rfidUid.toUpperCase() === cleanRfid));
      } else if (cleanSid) {
        return all.filter((p) => p.studentId && p.studentId.toUpperCase() === cleanSid);
      } else if (cleanRfid) {
        return all.filter((p) => p.rfidUid && p.rfidUid.toUpperCase() === cleanRfid);
      }
      return all;
    } catch {
      return [];
    }
  }
}

export async function savePointDeduction(deduction: PointDeduction): Promise<void> {
  await initDatabase();
  await turso.execute({
    sql: `
      INSERT OR REPLACE INTO point_deductions (id, student_id, rfid_uid, date, time, minutes_late, points_deducted, reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `,
    args: [
      deduction.id,
      deduction.studentId,
      deduction.rfidUid,
      deduction.date,
      deduction.time,
      deduction.minutesLate,
      deduction.pointsDeducted,
      deduction.reason,
    ],
  });
}

export async function getStudentPointSummary(studentId: string, rfidUid: string): Promise<{
  totalPoints: number;
  status: 'aman' | 'peringatan' | 'diblokir';
  statusLabel: string;
  totalDeducted: number;
  deductions: PointDeduction[];
}> {
  const deductions = await getPointDeductions(studentId, rfidUid);
  const totalDeducted = deductions.reduce((acc, curr) => acc + curr.pointsDeducted, 0);
  const totalPoints = Math.max(0, 100 - totalDeducted);

  let status: 'aman' | 'peringatan' | 'diblokir' = 'aman';
  let statusLabel = 'Disiplin & Aman';

  if (totalPoints === 0) {
    status = 'diblokir';
    statusLabel = 'Terkunci / Diblokir (Poin 0)';
  } else if (totalPoints < 10) {
    status = 'peringatan';
    statusLabel = 'Peringatan! Poin Kritis (< 10)';
  }

  // Tambahkan akumulasi remainingPoints di tiap record
  let currentAccum = 100;
  const enriched = [...deductions].reverse().map((d) => {
    currentAccum = Math.max(0, currentAccum - d.pointsDeducted);
    return { ...d, remainingPoints: currentAccum };
  }).reverse();

  return {
    totalPoints,
    status,
    statusLabel,
    totalDeducted,
    deductions: enriched,
  };
}

export async function resetStudentPoints(studentId: string, rfidUid?: string): Promise<void> {
  await initDatabase();
  const cleanSid = (studentId || '').trim();
  const cleanRfid = (rfidUid || '').trim().replace(/\s+/g, '');
  if (cleanSid && cleanRfid) {
    await turso.execute({
      sql: 'DELETE FROM point_deductions WHERE UPPER(student_id) = UPPER(?) OR UPPER(rfid_uid) = UPPER(?);',
      args: [cleanSid, cleanRfid],
    });
  } else if (cleanSid) {
    await turso.execute({
      sql: 'DELETE FROM point_deductions WHERE UPPER(student_id) = UPPER(?);',
      args: [cleanSid],
    });
  } else if (cleanRfid) {
    await turso.execute({
      sql: 'DELETE FROM point_deductions WHERE UPPER(rfid_uid) = UPPER(?);',
      args: [cleanRfid],
    });
  } else {
    await turso.execute('DELETE FROM point_deductions;');
  }
}
