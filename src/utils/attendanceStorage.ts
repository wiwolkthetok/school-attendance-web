import { turso, initDatabase, ensureAdminsTable } from './tursoClient';
import { getSettings, getSchedulerState, saveSchedulerState, getAlpaTriggerTime } from './settingsStorage';
import {
  getAlpaPointValue,
  buildAlpaDeductionRecord,
  getAlpaDeductedKeysForDate,
  removeAttendanceDeductionsForDates,
} from './pointsStorage';
import fs from 'node:fs';
import path from 'node:path';

const studentsPath = path.resolve('src/data/students.json');
const logsPath = path.resolve('src/data/attendanceLogs.json');

export interface Student {
  id: string;
  rfidUid: string;
  name: string;
  className: string;
  role: 'siswa' | 'guru' | 'admin';
  category?: string;
  identifier?: string;
  address?: string;
  email?: string;
  phone?: string;
  birthDate?: string;
  gender?: string;
  tag?: string;
}

export interface AttendanceLog {
  id: string;
  rfidUid: string;
  name: string;
  className: string;
  role: 'siswa' | 'guru' | 'admin' | 'system';
  date: string;
  time: string;
  type: 'masuk' | 'pulang';
  status: 'Hadir' | 'Terlambat' | 'Pulang' | 'Bolos' | 'Alpa' | 'Libur' | 'Izin' | 'Dispensasi' | 'Sakit';
}

function formatHolidayLabel(dateStr: string, customLabel?: string): string {
  const suffix = customLabel ? customLabel : 'Hari Libur Sekolah (Akhir Pekan / Tidak Ada KBM)';
  try {
    const d = new Date(dateStr + 'T12:00:00+07:00');
    const formatted = d.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });
    return `${formatted} — ${suffix}`;
  } catch {
    return `${dateStr} — ${suffix}`;
  }
}

const historyPath = path.resolve('src/data/attendanceHistory.json');

import { savePointDeduction } from './pointsStorage';
import { attendanceEmitter } from './attendanceEvents';
import { getPermissions, archiveExpiredPermissions, updatePermissionStatus, type Permission } from './permissionStorage';
import { getHolidays, isHolidayDate, eachDateInRange } from './holidayStorage';

function buildApprovedPermissionKeys(permissions: Permission[], students: Student[], dateStr: string): Set<string> {
  const keys = new Set<string>();
  for (const p of permissions) {
    if (p.status !== 'Disetujui' || dateStr < p.startDate || dateStr > (p.endDate || p.startDate)) continue;
    if (p.studentId) keys.add(p.studentId.trim().toUpperCase());
    if (p.name) keys.add(p.name.trim().toUpperCase());
    const matched = students.find(
      (s) => s.id === p.studentId || (p.name && s.name.toLowerCase() === p.name.trim().toLowerCase()),
    );
    if (matched) {
      if (matched.id) keys.add(matched.id.trim().toUpperCase());
      if (matched.rfidUid) keys.add(matched.rfidUid.trim().toUpperCase());
      if (matched.name) keys.add(matched.name.trim().toUpperCase());
    }
  }
  return keys;
}

function hasApprovedPermissionForStudent(keys: Set<string>, student: Student): boolean {
  const sid = (student.id || '').trim().toUpperCase();
  const rfid = (student.rfidUid || '').trim().toUpperCase();
  const name = (student.name || '').trim().toUpperCase();
  return Boolean((sid && keys.has(sid)) || (rfid && keys.has(rfid)) || (name && keys.has(name)));
}

function isStudentInAlpaDeductedSet(keys: Set<string>, student: { id: string; rfidUid: string }, dateStr: string): boolean {
  const dedId = `DED-ALPA-${student.id}-${dateStr}`.toUpperCase();
  const sid = (student.id || '').trim().toUpperCase();
  const rfid = (student.rfidUid || '').trim().replace(/\s+/g, '').toUpperCase();
  return keys.has(dedId) || (Boolean(sid) && keys.has(sid)) || (Boolean(rfid) && keys.has(rfid));
}

let cachedStudents: Student[] | null = null;
let cachedStudentsTime = 0;
const STUDENTS_CACHE_TTL = 60 * 1000;

let cachedLogs: AttendanceLog[] | null = null;
let cachedLogsTime = 0;
const LOGS_CACHE_TTL = 10 * 1000;

export function invalidateStudentsCache(): void {
  cachedStudents = null;
  cachedStudentsTime = 0;
}

export function invalidateLogsCache(): void {
  cachedLogs = null;
  cachedLogsTime = 0;
}

// Invalidate cache secara otomatis saat ada event presensi atau update siswa
attendanceEmitter.on('attendance', (evt: any) => {
  invalidateLogsCache();
  if (evt?.type === 'students_updated') {
    invalidateStudentsCache();
  }
});

function mapCivitasRow(r: any, forcedRole?: 'siswa' | 'guru' | 'admin'): Student {
  const role = (forcedRole || r.role || 'siswa') as 'siswa' | 'guru' | 'admin';
  return {
    id: String(r.id),
    rfidUid: String(r.rfid_uid),
    name: String(r.name),
    identifier: String(r.identifier || ''),
    role,
    category: String(r.category || (role === 'admin' ? 'admin' : (role === 'guru' ? 'guru' : 'rpl'))),
    className: String(r.class_name || (role === 'admin' ? 'Administrator Sekolah' : '')),
    address: String(r.address || 'Padang Ratu, Lampung'),
    email: String(r.email || (r.name ? `${String(r.name).toLowerCase().replace(/[^a-z0-9]/g, '.')}@smkmaarif.sch.id` : '')),
    phone: String(r.phone || (role === 'admin' ? '+62 812-3456-7890' : (role === 'guru' ? '+62 813-6901-4432' : '+62 821-7788-9900'))),
    birthDate: String(r.birth_date || (role === 'admin' ? '10 Januari 1980' : (role === 'guru' ? '15 Maret 1984' : '12 Mei 2007'))),
    gender: String(r.gender || 'L'),
    tag: String(r.tag || (role === 'admin' ? 'admin' : '')),
  };
}

export async function getStudents(forceRefresh = false): Promise<Student[]> {
  if (!forceRefresh && cachedStudents && Date.now() - cachedStudentsTime < STUDENTS_CACHE_TTL) {
    return cachedStudents;
  }

  await Promise.all([initDatabase(), ensureAdminsTable()]);
  try {
    const [adminsRes, studentsRes] = await Promise.all([
      turso.execute('SELECT * FROM admins ORDER BY name ASC;'),
      turso.execute('SELECT * FROM students ORDER BY role DESC, name ASC;'),
    ]);
    const adminList = adminsRes.rows.map((r: any) => mapCivitasRow(r, 'admin'));
    const studentList = studentsRes.rows.map((r: any) => mapCivitasRow(r));
    const result: Student[] = [...adminList, ...studentList];
    cachedStudents = result;
    cachedStudentsTime = Date.now();
    return result;
  } catch (err) {
    console.error('Turso getStudents error, fallback ke local JSON:', err);
    try {
      if (fs.existsSync(studentsPath)) {
        const raw = JSON.parse(fs.readFileSync(studentsPath, 'utf-8'));
        cachedStudents = raw;
        cachedStudentsTime = Date.now();
        return raw;
      }
      return [];
    } catch {
      return [];
    }
  }
}

export async function saveStudent(studentData: Partial<Student>): Promise<Student> {
  await Promise.all([initDatabase(), ensureAdminsTable()]);
  const prefix = studentData.role === 'admin' ? 'ADM' : (studentData.role === 'guru' ? 'GUR' : 'STD');
  const id = studentData.id || `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const rfidUid = (studentData.rfidUid || '').toUpperCase().trim();
  const name = studentData.name || 'Nama Civitas';
  const identifier = studentData.identifier || '0000000000';
  const role = (studentData.role || 'siswa') as 'siswa' | 'guru' | 'admin';
  const category = studentData.category || (role === 'admin' ? 'admin' : (role === 'guru' ? 'guru' : 'rpl'));
  const className = studentData.className || (role === 'admin' ? 'Administrator Sekolah' : (role === 'guru' ? 'Dewan Guru' : 'X RPL'));
  const address = studentData.address || 'Padang Ratu, Lampung';
  const email = studentData.email || '';
  const phone = studentData.phone || '';
  const birthDate = studentData.birthDate || '';
  const gender = studentData.gender || 'L';
  const tag = studentData.tag || (role === 'admin' ? 'admin' : '');

  if (role === 'admin') {
    await turso.batch([
      {
        sql: `
          INSERT INTO admins (id, rfid_uid, name, identifier, class_name, address, email, phone, birth_date, gender, tag)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            rfid_uid = excluded.rfid_uid,
            name = excluded.name,
            identifier = excluded.identifier,
            class_name = excluded.class_name,
            address = excluded.address,
            email = excluded.email,
            phone = excluded.phone,
            birth_date = excluded.birth_date,
            gender = excluded.gender,
            tag = excluded.tag;
        `,
        args: [id, rfidUid, name, identifier, className, address, email, phone, birthDate, gender, tag],
      },
      {
        sql: 'DELETE FROM students WHERE id = ?;',
        args: [id],
      },
    ], 'write');
  } else {
    await turso.batch([
      {
        sql: `
          INSERT INTO students (id, rfid_uid, name, identifier, role, category, class_name, address, email, phone, birth_date, gender, tag)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            rfid_uid = excluded.rfid_uid,
            name = excluded.name,
            identifier = excluded.identifier,
            role = excluded.role,
            category = excluded.category,
            class_name = excluded.class_name,
            address = excluded.address,
            email = excluded.email,
            phone = excluded.phone,
            birth_date = excluded.birth_date,
            gender = excluded.gender,
            tag = excluded.tag;
        `,
        args: [id, rfidUid, name, identifier, role, category, className, address, email, phone, birthDate, gender, tag],
      },
      {
        sql: 'DELETE FROM admins WHERE id = ?;',
        args: [id],
      },
    ], 'write');
  }

  invalidateStudentsCache();

  const studentObj: Student = {
    id,
    rfidUid,
    name,
    identifier,
    role,
    category,
    className,
    address,
    email,
    phone,
    birthDate,
    gender,
    tag,
  };

  return studentObj;
}

export async function deleteStudent(id: string): Promise<boolean> {
  await Promise.all([initDatabase(), ensureAdminsTable()]);
  const [resStudent, resAdmin] = await Promise.all([
    turso.execute({
      sql: 'DELETE FROM students WHERE id = ?;',
      args: [id],
    }),
    turso.execute({
      sql: 'DELETE FROM admins WHERE id = ?;',
      args: [id],
    }),
  ]);
  invalidateStudentsCache();
  return resStudent.rowsAffected > 0 || resAdmin.rowsAffected > 0;
}

export async function getLogs(forceRefresh = false, targetDate?: string): Promise<AttendanceLog[]> {
  if (!targetDate && !forceRefresh && cachedLogs && Date.now() - cachedLogsTime < LOGS_CACHE_TTL) {
    return cachedLogs;
  }

  await initDatabase();
  try {
    const res = targetDate
      ? await turso.execute({
          sql: 'SELECT * FROM attendance_logs WHERE date = ? ORDER BY time DESC;',
          args: [targetDate],
        })
      : await turso.execute('SELECT * FROM attendance_logs ORDER BY date DESC, time DESC;');
    const result: AttendanceLog[] = res.rows.map((r: any) => ({
      id: String(r.id),
      rfidUid: String(r.rfid_uid),
      name: String(r.name),
      className: String(r.class_name),
      role: r.role as AttendanceLog['role'],
      date: String(r.date),
      time: String(r.time),
      type: r.type as 'masuk' | 'pulang',
      status: r.status as AttendanceLog['status'],
    }));
    if (!targetDate) {
      cachedLogs = result;
      cachedLogsTime = Date.now();
    }
    return result;
  } catch (err) {
    console.error('Turso getLogs error, fallback ke local JSON:', err);
    try {
      if (fs.existsSync(logsPath)) {
        const raw = JSON.parse(fs.readFileSync(logsPath, 'utf-8'));
        cachedLogs = raw;
        cachedLogsTime = Date.now();
        return raw;
      }
      return [];
    } catch {
      return [];
    }
  }
}

export async function saveLog(log: AttendanceLog): Promise<void> {
  await initDatabase();
  await turso.execute({
    sql: `INSERT OR REPLACE INTO attendance_logs (id, rfid_uid, name, class_name, role, date, time, type, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    args: [log.id, log.rfidUid, log.name, log.className, log.role, log.date, log.time, log.type, log.status],
  });
  invalidateLogsCache();
}

export async function deleteStudentAlpaLogsForDate(studentId: string, rfidUid: string, dateStr: string): Promise<void> {
  await initDatabase();
  try {
    const cleanId = `ATT-ALPA-${studentId}-${dateStr}`;
    const cleanPulangId = `ATT-ALPA-PULANG-${studentId}-${dateStr}`;
    const cleanRfid = (rfidUid || '').trim();
    await turso.execute({
      sql: `DELETE FROM attendance_logs WHERE date = ? AND status = 'Alpa' AND (id = ? OR id = ? OR UPPER(rfid_uid) = UPPER(?));`,
      args: [dateStr, cleanId, cleanPulangId, cleanRfid],
    });
    await removeAttendanceDeductionsForDates(studentId, cleanRfid, [dateStr], ['DED-ALPA-']);
    invalidateLogsCache();
  } catch (err) {
    console.error('Turso deleteStudentAlpaLogsForDate error:', err);
  }
}

export async function clearLogs(): Promise<void> {
  await initDatabase();
  try {
    await turso.execute('DELETE FROM attendance_logs;');
    invalidateLogsCache();
  } catch (err) {
    console.error('Turso clearLogs error:', err);
  }
}

/**
 * Evaluasi Otomatis Alpa Saat Jadwal Masuk Ditutup / Masuk Jadwal Siang (13:30 WIB):
 * 1. Mengecek seluruh siswa aktif (role: 'siswa', non-alumni).
 * 2. Mengecek siapa yang sudah absen masuk pagi dan siapa yang memiliki surat izin disetujui.
 * 3. Siswa yang TIDAK ada absen masuk pagi dan TIDAK ada surat izin langsung dicatat sebagai 'Alpa' di attendance_logs.
 */
export async function checkAndApplyAlpa(targetDate?: string): Promise<{
  date: string;
  evaluatedCount: number;
  alpaCount: number;
  alpaStudents: Array<{
    id: string;
    studentId: string;
    rfidUid: string;
    name: string;
    className: string;
  }>;
}> {
  await initDatabase();
  const dateStr = targetDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const holidayCheck = await isHolidayDate(dateStr);
  if (holidayCheck.isHoliday) {
    return { date: dateStr, evaluatedCount: 0, alpaCount: 0, alpaStudents: [] };
  }

  const [students, allLogs, permissions, alpaDeductedKeys] = await Promise.all([
    getStudents(),
    getLogs(true),
    getPermissions(true),
    getAlpaDeductedKeysForDate(dateStr),
  ]);
  const dateLogs = allLogs.filter((l) => l.date === dateStr);

  const morningUids = new Set<string>();
  const alreadyAlpaUids = new Set<string>();
  dateLogs.forEach((l) => {
    if (l.role === 'siswa') {
      const u = (l.rfidUid || '').toUpperCase().trim();
      if (l.type === 'masuk') {
        if (l.status === 'Alpa') {
          if (u) alreadyAlpaUids.add(u);
        } else {
          if (u) morningUids.add(u);
        }
      }
    }
  });

  const approvedPermKeys = buildApprovedPermissionKeys(permissions, students, dateStr);

  const alpaStudents: Array<{
    id: string;
    studentId: string;
    rfidUid: string;
    name: string;
    className: string;
  }> = [];

  const currentSettings = await getSettings();
  const alpaTrigger = getAlpaTriggerTime(currentSettings.jamToleransi);
  const alpaLogTime = alpaTrigger.fullTimeStr;
  const alpaPenalty = getAlpaPointValue(currentSettings);

  const alpaStatements: Array<{ sql: string; args: (string | number)[] }> = [];

  for (const student of students) {
    if (student.role !== 'siswa') continue;
    if (student.className && (student.className.toLowerCase().includes('alumni') || student.className.toLowerCase().includes('lulus'))) continue;

    const u = (student.rfidUid || '').toUpperCase().trim();

    if ((u && morningUids.has(u)) || hasApprovedPermissionForStudent(approvedPermKeys, student) || (u && alreadyAlpaUids.has(u))) {
      continue;
    }

    const alpaLog: AttendanceLog = {
      id: `ATT-ALPA-${student.id}-${dateStr}`,
      rfidUid: student.rfidUid,
      name: student.name,
      className: student.className,
      role: 'siswa',
      date: dateStr,
      time: alpaLogTime,
      type: 'masuk',
      status: 'Alpa',
    };

    alpaStatements.push({
      sql: `
        INSERT OR REPLACE INTO attendance_logs (id, rfid_uid, name, class_name, role, date, time, type, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
      `,
      args: [alpaLog.id, alpaLog.rfidUid, alpaLog.name, alpaLog.className, alpaLog.role, alpaLog.date, alpaLog.time, alpaLog.type, alpaLog.status],
    });

    if (alpaPenalty > 0 && !isStudentInAlpaDeductedSet(alpaDeductedKeys, student, dateStr)) {
      const ded = buildAlpaDeductionRecord(student, dateStr, alpaLogTime, alpaPenalty);
      alpaStatements.push({
        sql: `
          INSERT OR IGNORE INTO point_deductions (id, student_id, rfid_uid, date, time, minutes_late, points_deducted, reason)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?);
        `,
        args: [ded.id, ded.studentId, ded.rfidUid, ded.date, ded.time, ded.minutesLate, ded.pointsDeducted, ded.reason],
      });
    }

    alpaStudents.push({
      id: alpaLog.id,
      studentId: student.id,
      rfidUid: student.rfidUid,
      name: student.name,
      className: student.className,
    });
  }

  if (alpaStatements.length > 0) {
    await turso.batch(alpaStatements, 'write');
    invalidateLogsCache();
    attendanceEmitter.emit('attendance', {
      type: 'alpa_applied',
      date: dateStr,
      count: alpaStudents.length,
    });
  }

  return {
    date: dateStr,
    evaluatedCount: students.length,
    alpaCount: alpaStudents.length,
    alpaStudents,
  };
}

/**
 * Deteksi Siswa Bolos (ide.txt):
 * Siswa yang absen pagi (masuk) tetapi tidak absen siang (pulang)
 * dikategorikan 'Bolos' dan dipotong 10 poin secara otomatis.
 */
export async function checkAndApplyBolos(targetDate?: string, targetStudentId?: string): Promise<{
  date: string;
  evaluatedCount: number;
  bolosCount: number;
  penalizedStudents: Array<{
    id: string;
    studentId: string;
    rfidUid: string;
    name: string;
    className: string;
    pointsDeducted: number;
  }>;
}> {
  await initDatabase();
  const dateStr = targetDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const timeStr = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' });

  const [allLogs, students] = await Promise.all([
    getLogs(true),
    getStudents(),
  ]);
  const dateLogs = allLogs.filter((l) => l.date === dateStr);

  // Pengaman Hari Libur: Pada hari libur (Minggu / Nasional / Semester), evaluasi massal bolos ditiadakan
  const holidayCheck = await isHolidayDate(dateStr);
  if (holidayCheck.isHoliday && !targetStudentId) {
    return {
      date: dateStr,
      evaluatedCount: 0,
      bolosCount: 0,
      penalizedStudents: [],
    };
  }

  const currentSettings = await getSettings();
  const parsedBolos = Number(currentSettings.poinBolos);
  const bolosPenalty = Number.isFinite(parsedBolos) && parsedBolos >= 0 ? parsedBolos : 10;

  // Jika targetStudentId spesifik diberikan (Tindak lanjut siswa bolos tertangkap basah)
  if (targetStudentId) {
    const target = students.find(
      (s) => s.id === targetStudentId || s.rfidUid.toUpperCase() === targetStudentId.toUpperCase()
    );
    if (target && target.role === 'siswa') {
      const targetAlpaKeys = await getAlpaDeductedKeysForDate(dateStr);
      const targetAlreadyAlpa =
        dateLogs.some((l) => l.rfidUid.toUpperCase() === target.rfidUid.toUpperCase() && l.status === 'Alpa') ||
        isStudentInAlpaDeductedSet(targetAlpaKeys, target, dateStr);
      const appliedBolosPts = targetAlreadyAlpa ? 0 : bolosPenalty;

      const bolosLog: AttendanceLog = {
        id: `ATT-BOLOS-${Date.now()}-${target.id}`,
        rfidUid: target.rfidUid,
        name: target.name,
        className: target.className,
        role: 'siswa',
        date: dateStr,
        time: timeStr.slice(0, 8),
        type: 'pulang',
        status: 'Bolos',
      };
      await saveLog(bolosLog);

      let deductionRecord = null;
      if (appliedBolosPts > 0) {
        deductionRecord = {
          id: `DED-BOLOS-${target.id}-${dateStr}`,
          studentId: target.id,
          rfidUid: target.rfidUid,
          date: dateStr,
          time: timeStr.slice(0, 8),
          minutesLate: 0,
          pointsDeducted: appliedBolosPts,
          reason: 'Bolos: Tertangkap basah meninggalkan lingkungan sekolah / jam pelajaran tanpa izin',
        };
        await savePointDeduction(deductionRecord);
      }

      attendanceEmitter.emit('attendance', {
        type: 'bolos_penalized',
        log: bolosLog,
        deduction: deductionRecord,
      });

      return {
        date: dateStr,
        evaluatedCount: 1,
        bolosCount: 1,
        penalizedStudents: [
          {
            id: bolosLog.id,
            studentId: target.id,
            rfidUid: target.rfidUid,
            name: target.name,
            className: target.className,
            pointsDeducted: appliedBolosPts,
          },
        ],
      };
    }
  }

  // Kelompokkan siswa berdasarkan sesi hari ini
  const studentMap = new Map<string, Student>();
  students.forEach((s) => {
    if (s.role === 'siswa') {
      studentMap.set(s.rfidUid.toUpperCase(), s);
      studentMap.set(s.id.toUpperCase(), s);
    }
  });

  const morningUids = new Set<string>();
  const afternoonUids = new Set<string>();
  const alreadyBolosUids = new Set<string>();

  dateLogs.forEach((l) => {
    if (l.role === 'siswa') {
      const u = (l.rfidUid || '').toUpperCase().trim();
      if (!u) return;
      if (l.type === 'masuk' && l.status !== 'Alpa') morningUids.add(u);
      if (l.type === 'pulang') {
        afternoonUids.add(u);
        if (l.status === 'Bolos') alreadyBolosUids.add(u);
      }
    }
  });

  const [permissions, alpaDeductedKeys] = await Promise.all([
    getPermissions(true),
    getAlpaDeductedKeysForDate(dateStr),
  ]);
  const approvedPermKeys = buildApprovedPermissionKeys(permissions, students, dateStr);

  const penalizedStudents: Array<{
    id: string;
    studentId: string;
    rfidUid: string;
    name: string;
    className: string;
    pointsDeducted: number;
  }> = [];
  const bolosStatements: Array<{ sql: string; args: (string | number)[] }> = [];
  const bolosEvents: Array<{ log: AttendanceLog; deduction: any }> = [];

  for (const uid of morningUids) {
    if (!afternoonUids.has(uid) && !alreadyBolosUids.has(uid)) {
      const student = studentMap.get(uid);
      if (student && !hasApprovedPermissionForStudent(approvedPermKeys, student)) {
        const bolosLog: AttendanceLog = {
          id: `ATT-BOLOS-${student.id}-${dateStr}`,
          rfidUid: student.rfidUid,
          name: student.name,
          className: student.className,
          role: 'siswa',
          date: dateStr,
          time: timeStr.slice(0, 8),
          type: 'pulang',
          status: 'Bolos',
        };
        bolosStatements.push({
          sql: `INSERT OR REPLACE INTO attendance_logs (id, rfid_uid, name, class_name, role, date, time, type, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          args: [bolosLog.id, bolosLog.rfidUid, bolosLog.name, bolosLog.className, bolosLog.role, bolosLog.date, bolosLog.time, bolosLog.type, bolosLog.status],
        });

        const alreadyAlpaDeducted = isStudentInAlpaDeductedSet(alpaDeductedKeys, student, dateStr);
        let deductionRecord = null;
        if (!alreadyAlpaDeducted && bolosPenalty > 0) {
          deductionRecord = {
            id: `DED-BOLOS-${student.id}-${dateStr}`,
            studentId: student.id,
            rfidUid: student.rfidUid,
            date: dateStr,
            time: timeStr.slice(0, 8),
            minutesLate: 0,
            pointsDeducted: bolosPenalty,
            reason: 'Bolos: Tercatat presensi masuk pagi tetapi tidak melakukan presensi kepulangan (pulang)',
          };
          bolosStatements.push({
            sql: `INSERT OR IGNORE INTO point_deductions (id, student_id, rfid_uid, date, time, minutes_late, points_deducted, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
            args: [
              deductionRecord.id,
              deductionRecord.studentId,
              deductionRecord.rfidUid,
              deductionRecord.date,
              deductionRecord.time,
              deductionRecord.minutesLate,
              deductionRecord.pointsDeducted,
              deductionRecord.reason,
            ],
          });
        }

        bolosEvents.push({ log: bolosLog, deduction: deductionRecord });
        penalizedStudents.push({
          id: bolosLog.id,
          studentId: student.id,
          rfidUid: student.rfidUid,
          name: student.name,
          className: student.className,
          pointsDeducted: deductionRecord?.pointsDeducted || 0,
        });
      }
    }
  }

  if (bolosStatements.length > 0) {
    await turso.batch(bolosStatements, 'write');
    invalidateLogsCache();
    for (const ev of bolosEvents) {
      attendanceEmitter.emit('attendance', {
        type: 'bolos_penalized',
        log: ev.log,
        deduction: ev.deduction,
      });
    }
  }

  return {
    date: dateStr,
    evaluatedCount: morningUids.size,
    bolosCount: penalizedStudents.length,
    penalizedStudents,
  };
}

/**
 * Arsip Otomatis Jam 23:00 WIB & Reset Harian (ide.txt):
 * 1. Mengeksekusi penalti bolos (-10 poin) bagi yang belum absen pulang.
 * 2. Memindahkan log hari berjalan ke tabel arsip historis permanen (attendance_history).
 * 3. Mengosongkan attendance_logs aktif sehingga status esok hari kembali 'Belum Absen'.
 */
export async function archiveAndResetDailyLogs(targetDate?: string): Promise<{
  status: string;
  message: string;
  archivedDate: string;
  archivedCount: number;
  bolosCount: number;
  permissionsCount: number;
}> {
  await initDatabase();
  const dateStr = targetDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

  // Step 1: Eksekusi evaluasi bolos terlebih dahulu
  const bolosResult = await checkAndApplyBolos(dateStr);

    // Step 2: Ambil seluruh log presensi hari ini
  const allLogs = await getLogs(true);
  const logsToArchive = allLogs.filter((l) => l.date === dateStr);

  if (logsToArchive.length > 0) {
    // Step 3 & 4: Salin log tap kartu ke tabel arsip permanen dan bersihkan log aktif (1 batch)
    try {
      const archiveStatements: Array<{ sql: string; args: (string | number)[] }> = logsToArchive.map((log) => ({
        sql: `
          INSERT OR REPLACE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        `,
        args: [log.id, log.rfidUid, log.name, log.className, log.role, log.date, log.time, log.type, log.status],
      }));
      archiveStatements.push({
        sql: 'DELETE FROM attendance_logs WHERE date = ?;',
        args: [dateStr],
      });
      await turso.batch(archiveStatements, 'write');
      invalidateLogsCache();
    } catch (err) {
      console.error('Gagal batch arsip log ke attendance_history:', err);
    }
  }

  const holidayArchiveCheck = await isHolidayDate(dateStr);

  // Step 5: ARSIP PERIZINAN HARI INI KE REKAP PRESENSI & PERBARUI SIKLUS HIDUP IZIN (lewati hari libur)
  let permArchivedCount = 0;
  try {
    const allPerms = await getPermissions();
    const allStudents = await getStudents();
    const activePermsForDate = allPerms.filter(
      (p) => p.status === 'Disetujui' && dateStr >= p.startDate && dateStr <= (p.endDate || p.startDate)
    );

    const permStatements: Array<{ sql: string; args: (string | number)[] }> = [];
    const permsToFinish: string[] = [];

    for (const perm of activePermsForDate) {
      if (!holidayArchiveCheck.isHoliday) {
        const std = allStudents.find((s) => s.id === perm.studentId || (s.name && perm.name && s.name.toLowerCase() === perm.name.toLowerCase()));
        const permLogId = `ATT-IZIN-${perm.id}-${dateStr}`;
        permStatements.push({
          sql: `
            INSERT OR REPLACE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
          `,
          args: [
            permLogId,
            std?.rfidUid || perm.studentId,
            perm.name,
            perm.className,
            std?.role || 'siswa',
            dateStr,
            '07:00:00',
            'masuk',
            'Izin',
          ],
        });
      }
      if ((perm.endDate || perm.startDate) <= dateStr) {
        permsToFinish.push(perm.id);
      }
    }

    if (permStatements.length > 0) {
      await turso.batch(permStatements, 'write');
      permArchivedCount = permStatements.length;
    }
    for (const pId of permsToFinish) {
      await updatePermissionStatus(pId, 'Selesai');
    }
  } catch (err) {
    console.error('Gagal memproses arsip izin harian:', err);
  }

  // Step 6: ARSIP REKAMAN ALPA SISWA (atau 1 baris penanda Libur jika hari libur)
  let alpaArchivedCount = 0;
  if (holidayArchiveCheck.isHoliday) {
    try {
      await turso.execute({
        sql: `
          INSERT OR REPLACE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        `,
        args: [
          `ATT-LIBUR-${dateStr}`,
          'HOLIDAY',
          formatHolidayLabel(dateStr, holidayArchiveCheck.label),
          'Hari Libur',
          'system',
          dateStr,
          '-',
          'masuk',
          'Libur',
        ],
      });
    } catch (err) {
      console.error('Gagal arsip penanda hari libur ke attendance_history:', err);
    }
  } else {
    try {
      const [allStudents, allPerms, alpaDeductedKeys] = await Promise.all([
        getStudents(),
        getPermissions(true),
        getAlpaDeductedKeysForDate(dateStr),
      ]);
      const approvedPermKeys = buildApprovedPermissionKeys(allPerms, allStudents, dateStr);

      const morningTapUids = new Set<string>();
      const morningTapNames = new Set<string>();
      logsToArchive.forEach((l) => {
        if (l.role === 'siswa' && l.type === 'masuk') {
          const u = (l.rfidUid || '').toUpperCase().trim();
          if (u) morningTapUids.add(u);
          if (l.name) morningTapNames.add(l.name.toLowerCase().trim());
        }
      });

      const currentSettings = await getSettings();
      const alpaTrigger = getAlpaTriggerTime(currentSettings.jamToleransi);
      const alpaArchiveTime = alpaTrigger.fullTimeStr;
      const alpaPenalty = getAlpaPointValue(currentSettings);
      const alpaArchiveStatements: Array<{ sql: string; args: (string | number)[] }> = [];

      for (const student of allStudents) {
        if (student.role !== 'siswa') continue;
        if (student.className && (student.className.toLowerCase().includes('alumni') || student.className.toLowerCase().includes('lulus'))) continue;
        const u = (student.rfidUid || '').toUpperCase().trim();
        const stdName = (student.name || '').toLowerCase().trim();
        const hasTappedMorning = (u && morningTapUids.has(u)) || (stdName && morningTapNames.has(stdName));
        const hasApprovedPermit = hasApprovedPermissionForStudent(approvedPermKeys, student);

        if (!hasTappedMorning && !hasApprovedPermit) {
          alpaArchiveStatements.push({
            sql: `
              INSERT OR REPLACE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            `,
            args: [
              `ATT-ALPA-${student.id}-${dateStr}`,
              student.rfidUid,
              student.name,
              student.className,
              'siswa',
              dateStr,
              alpaArchiveTime,
              'masuk',
              'Alpa',
            ],
          });
          if (alpaPenalty > 0 && !isStudentInAlpaDeductedSet(alpaDeductedKeys, student, dateStr)) {
            const ded = buildAlpaDeductionRecord(student, dateStr, alpaArchiveTime, alpaPenalty);
            alpaArchiveStatements.push({
              sql: `
                INSERT OR IGNORE INTO point_deductions (id, student_id, rfid_uid, date, time, minutes_late, points_deducted, reason)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?);
              `,
              args: [ded.id, ded.studentId, ded.rfidUid, ded.date, ded.time, ded.minutesLate, ded.pointsDeducted, ded.reason],
            });
          }
        }
      }

      if (alpaArchiveStatements.length > 0) {
        await turso.batch(alpaArchiveStatements, 'write');
        alpaArchivedCount = alpaArchiveStatements.length;
      }
    } catch (err) {
      console.error('Gagal memproses arsip alpa harian:', err);
    }
  }

  // Broadcast event reset/arsip
  attendanceEmitter.emit('attendance', { type: 'daily_archived', date: dateStr, count: logsToArchive.length, permissionsCount: permArchivedCount, alpaCount: alpaArchivedCount });

  return {
    status: 'success',
    message: `Presensi tanggal ${dateStr} berhasil diarsip ke tabel permanen (${logsToArchive.length} log presensi, ${permArchivedCount} izin, ${alpaArchivedCount} alpa).`,
    archivedDate: dateStr,
    archivedCount: logsToArchive.length,
    bolosCount: bolosResult.bolosCount,
    permissionsCount: permArchivedCount,
  };
}

declare global {
  var __dailyResetTimer: any;
  var __lastArchivedDate: string | undefined;
}

/**
 * FUNGSI UTAMA PEMINDAIAN MANDIRI (SELF-HEALING SCANNER & AUTO-CATCHUP):
 * 1. Langsung memindai saat server dibuat / diaktifkan (Startup Scan).
 * 2. Mengarsip seluruh log tanggal lampau (date < todayStr) yang tertinggal saat server mati.
 * 3. Mengarsip perizinan yang masa berlakunya sudah habis (endDate < todayStr) ke status 'Selesai'.
 * 4. Mencatat rekaman presensi 'Izin' resmi di attendance_history untuk setiap izin lampau.
 * 5. Menjalankan reset jam 23:00 jika waktu sudah mencapai/melewati 23:00 WIB.
 */
export async function syncDailyAttendanceAndPermissions(forcedDate?: string): Promise<{
  status: string;
  today: string;
  staleDatesProcessed: string[];
  permissionsArchivedCount: number;
  message: string;
}> {
  await initDatabase();
  const now = new Date();
  const todayWib = forcedDate || now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const hour = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', hour12: false }).format(now), 10) % 24;

  const staleDatesProcessed: string[] = [];

  // A. Deteksi log tanggal lampau (date < todayWib) di attendance_logs
  const allLogs = await getLogs();
  const staleDates = Array.from(new Set(allLogs.filter((l) => l.date < todayWib).map((l) => l.date))).sort();

  for (const sDate of staleDates) {
    console.log(`[SELF-HEALING SCAN] Mengarsip log presensi tanggal lampau (${sDate})...`);
    await archiveAndResetDailyLogs(sDate);
    staleDatesProcessed.push(sDate);
  }

  // A2 & B: Pastikan hari libur 7 hari terakhir terarsip & filter libur pada arsip izin kedaluwarsa
  const allHolidays = await getHolidays(true);
  try {
    const staleSet = new Set(staleDatesProcessed);
    for (let i = 1; i <= 7; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const pastDate = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      const pastHoliday = await isHolidayDate(pastDate, allHolidays);
      if (pastHoliday.isHoliday && !staleSet.has(pastDate)) {
        await turso.execute({
          sql: `
            INSERT OR IGNORE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
          `,
          args: [
            `ATT-LIBUR-${pastDate}`,
            'HOLIDAY',
            formatHolidayLabel(pastDate, pastHoliday.label),
            'Hari Libur',
            'system',
            pastDate,
            '-',
            'masuk',
            'Libur',
          ],
        });
      }
    }
  } catch (err) {
    console.error('[SELF-HEALING HOLIDAY ARCHIVE ERROR]:', err);
  }

  // B. Deteksi dan arsip izin yang masa berlakunya sudah lampau (endDate < todayWib), lewati tanggal libur
  const permArchiveResult = await archiveExpiredPermissions(todayWib);
  const allStudents = await getStudents();
  const permBatchStatements: any[] = [];

  for (const expPerm of permArchiveResult.expiredPerms) {
    const std = allStudents.find((s) => s.id === expPerm.studentId || (s.name && expPerm.name && s.name.toLowerCase() === expPerm.name.toLowerCase()));

    for (const curDateStr of eachDateInRange(expPerm.startDate, expPerm.endDate)) {
      if (curDateStr < todayWib) {
        const holCheck = await isHolidayDate(curDateStr, allHolidays);
        if (holCheck.isHoliday) continue;
        const permLogId = `ATT-IZIN-${expPerm.id}-${curDateStr}`;
        permBatchStatements.push({
          sql: `INSERT OR REPLACE INTO attendance_history (id, rfid_uid, name, class_name, role, date, time, type, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          args: [
            permLogId,
            std?.rfidUid || expPerm.studentId,
            expPerm.name,
            expPerm.className,
            std?.role || 'siswa',
            curDateStr,
            '07:00:00',
            'masuk',
            'Izin',
          ],
        });
      }
    }
  }

  if (permBatchStatements.length > 0) {
    try {
      await turso.batch(permBatchStatements, 'write');
    } catch (e) {
      console.error('[SYNC PERMISSIONS BATCH ERROR]:', e);
    }
  }

  // C. Evaluasi Alpa jika waktu sudah >= waktu eksekusi Alpa (jamToleransi + 1m) dan belum dieksekusi hari ini
  const currentSettings = await getSettings();
  const alpaTrigger = getAlpaTriggerTime(currentSettings.jamToleransi);
  const alpaMinutes = alpaTrigger.minutes;
  const [bolosH, bolosM] = (currentSettings.jamTutupPulang || '15:00').split(':').map(Number);
  const bolosMinutes = bolosH * 60 + bolosM;

  const minute = parseInt(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', minute: '2-digit' }).format(now), 10);
  const curMinutes = hour * 60 + minute;
  const schedulerState = getSchedulerState();

  if (curMinutes >= alpaMinutes && schedulerState.lastAlpaDate !== todayWib) {
    console.log(`[SELF-HEALING ${alpaTrigger.timeStr} WIB] Menjalankan penetapan Alpa otomatis untuk ${todayWib}...`);
    const alpaRes = await checkAndApplyAlpa(todayWib);
    saveSchedulerState({
      lastAlpaDate: todayWib,
      lastStatusMessage: `Sukses Evaluasi Alpa: ${alpaRes.alpaCount} siswa dicatat Alpa.`,
    });
  }

  // D. Evaluasi Bolos jika waktu sudah >= jamTutupPulang WIB dan belum dieksekusi hari ini
  if (curMinutes >= bolosMinutes && schedulerState.lastBolosDate !== todayWib) {
    console.log(`[SELF-HEALING ${currentSettings.jamTutupPulang || '15:00'} WIB] Menjalankan evaluasi Bolos kepulangan untuk ${todayWib}...`);
    const bolosRes = await checkAndApplyBolos(todayWib);
    saveSchedulerState({
      lastBolosDate: todayWib,
      lastStatusMessage: `Sukses Evaluasi Bolos: ${bolosRes.bolosCount} siswa bolos ditindaklanjuti.`,
    });
  }

  // E. Eksekusi reset 23:00 jika waktu sudah >= 23:00 WIB dan belum dieksekusi hari ini
  if (hour >= 23 && schedulerState.lastArchivedDate !== todayWib) {
    console.log(`[AUTO-RESET 23:00 WIB] Menjalankan arsip otomatis & reset harian untuk tanggal ${todayWib}...`);
    await archiveAndResetDailyLogs(todayWib);
    saveSchedulerState({
      lastArchivedDate: todayWib,
      lastStatusMessage: `Sukses Arsip Otomatis: ${todayWib}`,
    });
    staleDatesProcessed.push(todayWib);
  }

  return {
    status: 'success',
    today: todayWib,
    staleDatesProcessed,
    permissionsArchivedCount: permArchiveResult.archivedCount,
    message: `Pemindaian instan selesai: ${staleDatesProcessed.length} tanggal lampau direset, ${permArchiveResult.archivedCount} izin kedaluwarsa diarsipkan.`,
  };
}

/**
 * Kompatibilitas Scheduler: Manajemen timer terpadu sekarang ditangani oleh cronWorker.ts
 */
export function startDailyAutoResetScheduler() {
  // Timer sekarang ditangani secara efisien oleh cronWorker mandiri berbasis target time
}

/**
 * Mengambil Riwayat Presensi Historis untuk Filter Laporan (Hari Ini / Minggu Lalu / Bulan Lalu / Tahun Lalu)
 */
export async function getAttendanceHistory(options?: {
  filter?: 'today' | 'week' | 'month' | 'year' | 'all';
  studentId?: string;
  rfidUid?: string;
}): Promise<AttendanceLog[]> {
  await initDatabase();
  const filter = options?.filter || 'all';
  const now = new Date();
  const todayStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

  // Tentukan batas tanggal
  let minDate = '';
  if (filter === 'today') {
    minDate = todayStr;
  } else if (filter === 'week') {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    minDate = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  } else if (filter === 'month') {
    const d = new Date(now);
    d.setDate(d.getDate() - 30);
    minDate = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  } else if (filter === 'year') {
    const d = new Date(now);
    d.setDate(d.getDate() - 365);
    minDate = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  }

  try {
    let sql = `
      SELECT id, rfid_uid, name, class_name, role, date, time, type, status FROM (
        SELECT id, rfid_uid, name, class_name, role, date, time, type, status FROM attendance_logs
        UNION ALL
        SELECT id, rfid_uid, name, class_name, role, date, time, type, status FROM attendance_history
      )
    `;
    const conditions: string[] = [];
    const args: any[] = [];

    if (minDate) {
      conditions.push('date >= ?');
      args.push(minDate);
    }
    if (options?.rfidUid) {
      conditions.push('UPPER(rfid_uid) = UPPER(?)');
      args.push(options.rfidUid);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }
    sql += ' ORDER BY date DESC, time DESC;';

    const res = await turso.execute({ sql, args });
    return res.rows.map((r: any) => ({
      id: String(r.id),
      rfidUid: String(r.rfid_uid),
      name: String(r.name),
      className: String(r.class_name),
      role: r.role as AttendanceLog['role'],
      date: String(r.date),
      time: String(r.time),
      type: r.type as 'masuk' | 'pulang',
      status: r.status as AttendanceLog['status'],
    }));
  } catch (err) {
    console.error('Turso getAttendanceHistory error, fallback lokal:', err);
    try {
      const activeLogs = await getLogs();
      let archivedLogs: AttendanceLog[] = [];
      if (fs.existsSync(historyPath)) {
        archivedLogs = JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
      }
      const combined = [...activeLogs, ...archivedLogs];
      return combined.filter((l) => {
        if (minDate && l.date < minDate) return false;
        if (options?.rfidUid && l.rfidUid.toUpperCase() !== options.rfidUid.toUpperCase()) return false;
        return true;
      });
    } catch {
      return [];
    }
  }
}

export async function clearAttendanceHistory(): Promise<void> {
  await initDatabase();
  try {
    await turso.execute('DELETE FROM attendance_history;');
  } catch (err) {
    console.error('Turso clearAttendanceHistory error:', err);
  }
}

