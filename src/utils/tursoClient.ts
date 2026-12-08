import { createClient } from '@libsql/client';

export const DEFAULT_SCHOOL_SETTINGS = {
  jamBuka: '06:15',
  jamMasuk: '07:30',
  jamToleransi: '07:40',
  jamPulang: '13:30',
  jamTutupPulang: '15:00',
  spWali: '3 Hari Terlambat Berturut-turut',
  spBk: 'Akumulasi 3 Hari Alpa',
  waTemplate: 'Yth. Bapak/Ibu Wali Murid dari {nama_siswa} ({kelas}).\nAnanda telah hadir di SMK pada pukul {jam_masuk} WIB dengan status: [{status}].',
  poinAlpa: '10',
  poinBolos: '10',
  poinTelat1: '2',
  poinTelat2: '3',
  poinTelat3: '5',
  poinTelat4: '30',
  poinTelat5: '40',
} as const;

const metaEnv = (import.meta as any).env || {};
const url = metaEnv.TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL || '';
const authToken = metaEnv.TURSO_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || '';

if (!url || !authToken) {
  console.warn('[tursoClient] TURSO_DATABASE_URL atau TURSO_AUTH_TOKEN belum diset di environment.');
}

export const turso = createClient({
  url: url || 'libsql://localhost',
  authToken,
});

// Database schema di Turso Cloud sudah terverifikasi dan aktif permanen.
// Set initialized = true agar query produksi tidak terblokir roundtrip sqlite_master (hemat ~300ms).
let initialized = true;
let adminsTableReady = false;
let coreIndexesReady = false;
let initPromise: Promise<void> | null = null;
let adminsPromise: Promise<void> | null = null;
let coreIndexesPromise: Promise<void> | null = null;

const CORE_INDEX_SQLS = [
  `CREATE INDEX IF NOT EXISTS idx_attendance_logs_date ON attendance_logs(date);`,
  `CREATE INDEX IF NOT EXISTS idx_attendance_logs_rfid_uid ON attendance_logs(rfid_uid);`,
  `CREATE INDEX IF NOT EXISTS idx_attendance_history_date ON attendance_history(date);`,
  `CREATE INDEX IF NOT EXISTS idx_attendance_history_rfid_uid ON attendance_history(rfid_uid);`,
  `CREATE INDEX IF NOT EXISTS idx_point_deductions_date ON point_deductions(date);`,
  `CREATE INDEX IF NOT EXISTS idx_point_deductions_student_id ON point_deductions(student_id);`,
  `CREATE INDEX IF NOT EXISTS idx_point_deductions_rfid_uid ON point_deductions(rfid_uid);`,
  `CREATE INDEX IF NOT EXISTS idx_students_rfid_uid ON students(rfid_uid);`,
  `CREATE INDEX IF NOT EXISTS idx_permissions_dates_status ON permissions(start_date, end_date, status);`,
  `CREATE INDEX IF NOT EXISTS idx_permissions_student_id ON permissions(student_id);`,
  `CREATE INDEX IF NOT EXISTS idx_school_holidays_active ON school_holidays(is_active, start_date);`,
  `CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules(date);`,
];

export async function ensureCoreIndexes(): Promise<void> {
  if (coreIndexesReady) return;
  if (coreIndexesPromise) return coreIndexesPromise;
  coreIndexesPromise = (async () => {
    try {
      await Promise.allSettled(CORE_INDEX_SQLS.map((sql) => turso.execute(sql)));
      coreIndexesReady = true;
    } catch (err) {
      console.error('Turso ensureCoreIndexes error:', err);
      coreIndexesPromise = null;
    }
  })();
  return coreIndexesPromise;
}

export async function ensureAdminsTable(): Promise<void> {
  if (adminsTableReady) return;
  if (adminsPromise) return adminsPromise;
  adminsPromise = (async () => {
    try {
      await turso.batch([
        `CREATE TABLE IF NOT EXISTS admins (
          id TEXT PRIMARY KEY,
          rfid_uid TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          identifier TEXT DEFAULT '',
          class_name TEXT DEFAULT 'Administrator Sekolah',
          address TEXT DEFAULT 'Padang Ratu, Lampung',
          email TEXT DEFAULT '',
          phone TEXT DEFAULT '',
          birth_date TEXT DEFAULT '',
          gender TEXT DEFAULT 'L',
          tag TEXT DEFAULT 'admin'
        );`,
        `CREATE INDEX IF NOT EXISTS idx_admins_rfid_uid ON admins(rfid_uid);`,
      ], 'write');
      adminsTableReady = true;
    } catch (err) {
      console.error('Turso ensureAdminsTable error:', err);
      adminsPromise = null;
    }
  })();
  return adminsPromise;
}

export async function initDatabase(force = false): Promise<void> {
  if (initialized && !force) return ensureCoreIndexes();
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      // 0. Cek cepat apakah skema tabel sudah siap di Turso (cukup 1 kueri ~150ms alih-alih 20+ DDL)
      const tableCheck = await turso.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='students';");
      if (tableCheck.rows.length > 0) {
        initialized = true;
        return;
      }

      // 1-8. Jalankan pembuatan tabel secara batch untuk meminimalisir network roundtrip jika database baru
      await turso.batch([
        `CREATE TABLE IF NOT EXISTS admins (
          id TEXT PRIMARY KEY,
          rfid_uid TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          identifier TEXT DEFAULT '',
          class_name TEXT DEFAULT 'Administrator Sekolah',
          address TEXT DEFAULT 'Padang Ratu, Lampung',
          email TEXT DEFAULT '',
          phone TEXT DEFAULT '',
          birth_date TEXT DEFAULT '',
          gender TEXT DEFAULT 'L',
          tag TEXT DEFAULT 'admin'
        );`,
        `CREATE TABLE IF NOT EXISTS students (
          id TEXT PRIMARY KEY,
          rfid_uid TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          identifier TEXT,
          role TEXT DEFAULT 'siswa',
          category TEXT DEFAULT 'rpl',
          class_name TEXT NOT NULL,
          address TEXT DEFAULT 'Padang Ratu, Lampung',
          email TEXT DEFAULT '',
          phone TEXT DEFAULT '',
          birth_date TEXT DEFAULT '',
          gender TEXT DEFAULT 'L',
          tag TEXT DEFAULT ''
        );`,
        `CREATE TABLE IF NOT EXISTS attendance_logs (
          id TEXT PRIMARY KEY,
          rfid_uid TEXT NOT NULL,
          name TEXT NOT NULL,
          class_name TEXT NOT NULL,
          role TEXT DEFAULT 'siswa',
          date TEXT NOT NULL,
          time TEXT NOT NULL,
          type TEXT NOT NULL,
          status TEXT NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS permissions (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          name TEXT NOT NULL,
          class_name TEXT NOT NULL,
          category TEXT NOT NULL,
          category_label TEXT,
          title TEXT NOT NULL,
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          days_count INTEGER DEFAULT 1,
          status TEXT DEFAULT 'Menunggu',
          attachment_note TEXT,
          jurusan TEXT DEFAULT '',
          photo_proof TEXT DEFAULT ''
        );`,
        `CREATE TABLE IF NOT EXISTS schedules (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          day TEXT NOT NULL,
          date TEXT,
          time_start TEXT NOT NULL,
          time_end TEXT NOT NULL,
          room TEXT NOT NULL,
          class_target TEXT NOT NULL,
          instructor TEXT NOT NULL,
          color TEXT
        );`,
        `CREATE TABLE IF NOT EXISTS point_deductions (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          rfid_uid TEXT NOT NULL,
          date TEXT NOT NULL,
          time TEXT NOT NULL,
          minutes_late INTEGER NOT NULL,
          points_deducted INTEGER NOT NULL,
          reason TEXT NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS attendance_history (
          id TEXT PRIMARY KEY,
          rfid_uid TEXT NOT NULL,
          name TEXT NOT NULL,
          class_name TEXT NOT NULL,
          role TEXT DEFAULT 'siswa',
          date TEXT NOT NULL,
          time TEXT NOT NULL,
          type TEXT NOT NULL,
          status TEXT NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS school_holidays (
          id TEXT PRIMARY KEY,
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          label TEXT NOT NULL,
          category TEXT DEFAULT 'sekolah',
          is_active INTEGER DEFAULT 1
        );`
      ], 'write');

      // Migrasi kolom jika tabel lama sudah ada sebelumnya (fail-safe)
      const safeAlters = [
        `ALTER TABLE students ADD COLUMN address TEXT DEFAULT 'Padang Ratu, Lampung';`,
        `ALTER TABLE students ADD COLUMN email TEXT DEFAULT '';`,
        `ALTER TABLE students ADD COLUMN phone TEXT DEFAULT '';`,
        `ALTER TABLE students ADD COLUMN birth_date TEXT DEFAULT '';`,
        `ALTER TABLE students ADD COLUMN gender TEXT DEFAULT 'L';`,
        `ALTER TABLE students ADD COLUMN tag TEXT DEFAULT '';`,
        `ALTER TABLE permissions ADD COLUMN jurusan TEXT DEFAULT '';`,
        `ALTER TABLE permissions ADD COLUMN photo_proof TEXT DEFAULT '';`,
        `ALTER TABLE permissions ADD COLUMN approved_by TEXT DEFAULT '';`,
        `ALTER TABLE permissions ADD COLUMN approved_at TEXT DEFAULT '';`,
        `ALTER TABLE schedules ADD COLUMN visibility TEXT DEFAULT 'public';`,
        `ALTER TABLE schedules ADD COLUMN start_date TEXT;`,
        `ALTER TABLE schedules ADD COLUMN end_date TEXT;`,
        `ALTER TABLE schedules ADD COLUMN notify_lead_days INTEGER DEFAULT 0;`
      ];

      // Migrasi kolom paralel (1 network round-trip alih-alih 14 sekuensial)
      await Promise.allSettled(safeAlters.map((sql) => turso.execute(sql)));

      // Indeks SQL untuk performa query jangka panjang (30.000+ baris arsip)
      await ensureCoreIndexes();

      adminsTableReady = true;

      await migrateInitialDataIfEmpty();
      initialized = true;
    } catch (err) {
      console.error('Turso initDatabase error:', err);
      initPromise = null;
    }
  })();

  return initPromise;
}

async function migrateInitialDataIfEmpty() {
  try {
    // Cek settings sistem (jam operasional gerbang & konfigurasi)
    const setCount = await turso.execute('SELECT COUNT(*) as count FROM settings;');
    if (Number(setCount.rows[0].count) === 0) {
      const batchSettings = Object.entries(DEFAULT_SCHOOL_SETTINGS).map(([k, v]) => ({
        sql: `INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);`,
        args: [k, String(v)],
      }));
      if (batchSettings.length > 0) {
        await turso.batch(batchSettings, 'write');
      }
    }

    // Pastikan Pejabat Waka Kesiswaan (Wahyu Hidayat, M.Kom) memiliki tag 'waka'
    try {
      await turso.execute(`
        UPDATE students 
        SET tag = 'waka', name = 'Wahyu Hidayat, M.Kom', class_name = 'Dewan Guru (Waka Kesiswaan)'
        WHERE id = 'GUR-001' OR name LIKE '%Wahyu Hidayat%';
      `);
    } catch {}

    // Pastikan Kepala Sekolah (H. Ahmad Fauzi, S.Pd., M.M.) terdaftar dengan tag 'kepsek'
    try {
      const kepsekCheck = await turso.execute(`SELECT id FROM students WHERE tag = 'kepsek' OR name LIKE '%Ahmad Fauzi%';`);
      if (!kepsekCheck.rows.length) {
        await turso.execute({
          sql: `
            INSERT INTO students (id, rfid_uid, name, identifier, role, category, class_name, address, email, phone, birth_date, gender, tag)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
          `,
          args: [
            'GUR-002',
            '8B9C0D1E',
            'H. Ahmad Fauzi, S.Pd., M.M.',
            '197805122005011008',
            'guru',
            'guru',
            'Kepala Sekolah',
            'Padang Ratu, Lampung Tengah',
            'ahmad.fauzi@smkmaarif.sch.id',
            '+62 812-7799-8800',
            '12 Mei 1978',
            'L',
            'kepsek'
          ]
        });
      }
    } catch {}
  } catch (err) {
    console.error('Error saat inisialisasi settings/pejabat Turso:', err);
  }
}
