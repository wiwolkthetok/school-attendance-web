import { turso } from './tursoClient';

export type HolidayCategory = 'nasional' | 'cuti_bersama' | 'sekolah';

export interface SchoolHoliday {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  label: string;
  category: HolidayCategory;
  isActive: boolean;
}

let tableReady = false;
let tableReadyPromise: Promise<void> | null = null;

async function ensureHolidayTable(): Promise<void> {
  if (tableReady) return;
  if (tableReadyPromise) return tableReadyPromise;

  tableReadyPromise = (async () => {
    try {
      await turso.execute(`
        CREATE TABLE IF NOT EXISTS school_holidays (
          id TEXT PRIMARY KEY,
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          label TEXT NOT NULL,
          category TEXT DEFAULT 'sekolah',
          is_active INTEGER DEFAULT 1
        );
      `);
      await Promise.allSettled([
        turso.execute(`ALTER TABLE school_holidays ADD COLUMN category TEXT DEFAULT 'sekolah';`),
        turso.execute(`ALTER TABLE school_holidays ADD COLUMN is_active INTEGER DEFAULT 1;`),
      ]);
      tableReady = true;
    } catch (err) {
      console.error('[ensureHolidayTable error]:', err);
      tableReadyPromise = null;
    }
  })();

  return tableReadyPromise;
}

function normalizeCategory(raw: unknown): HolidayCategory {
  if (raw === 'nasional' || raw === 'cuti_bersama' || raw === 'sekolah') return raw;
  return 'sekolah';
}

export async function getHolidays(onlyActive = false): Promise<SchoolHoliday[]> {
  await ensureHolidayTable();
  const sql = onlyActive
    ? 'SELECT id, start_date, end_date, label, category, is_active FROM school_holidays WHERE COALESCE(is_active, 1) = 1 ORDER BY start_date ASC;'
    : 'SELECT id, start_date, end_date, label, category, is_active FROM school_holidays ORDER BY start_date ASC;';
  const res = await turso.execute(sql);
  return res.rows.map((r) => ({
    id: String(r.id),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    label: String(r.label),
    category: normalizeCategory(r.category),
    isActive: r.is_active === null || r.is_active === undefined ? true : Number(r.is_active) !== 0,
  }));
}

export async function saveHoliday(input: {
  id?: string;
  startDate: string;
  endDate?: string;
  label: string;
  category?: HolidayCategory;
  isActive?: boolean;
}): Promise<SchoolHoliday> {
  await ensureHolidayTable();
  const startDate = input.startDate.trim();
  const endDate = (input.endDate || input.startDate).trim();
  const normalizedStart = startDate <= endDate ? startDate : endDate;
  const normalizedEnd = startDate <= endDate ? endDate : startDate;
  const label = input.label.trim();
  const category = normalizeCategory(input.category);
  const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
  const id = input.id?.trim() || `HOL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  await turso.execute({
    sql: `
      INSERT OR REPLACE INTO school_holidays (id, start_date, end_date, label, category, is_active)
      VALUES (?, ?, ?, ?, ?, ?);
    `,
    args: [id, normalizedStart, normalizedEnd, label, category, isActive ? 1 : 0],
  });

  return { id, startDate: normalizedStart, endDate: normalizedEnd, label, category, isActive };
}

export async function saveHolidaysBatch(
  items: Array<{
    startDate: string;
    endDate?: string;
    label: string;
    category?: HolidayCategory;
    isActive?: boolean;
  }>
): Promise<SchoolHoliday[]> {
  await ensureHolidayTable();
  if (!items.length) return [];

  const existing = await getHolidays(false);
  const saved: SchoolHoliday[] = [];
  const statements: Array<{ sql: string; args: (string | number)[] }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const startDate = item.startDate.trim();
    const endDate = (item.endDate || item.startDate).trim();
    const normalizedStart = startDate <= endDate ? startDate : endDate;
    const normalizedEnd = startDate <= endDate ? endDate : startDate;
    const label = item.label.trim();
    const category = normalizeCategory(item.category);
    const isActive = item.isActive !== undefined ? Boolean(item.isActive) : true;

    const duplicate = existing.find(
      (e) => e.startDate === normalizedStart && e.endDate === normalizedEnd && e.label.toLowerCase() === label.toLowerCase()
    );
    const id = duplicate?.id || `HOL-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    statements.push({
      sql: `
        INSERT OR REPLACE INTO school_holidays (id, start_date, end_date, label, category, is_active)
        VALUES (?, ?, ?, ?, ?, ?);
      `,
      args: [id, normalizedStart, normalizedEnd, label, category, isActive ? 1 : 0],
    });
    saved.push({ id, startDate: normalizedStart, endDate: normalizedEnd, label, category, isActive });
  }

  await turso.batch(statements, 'write');
  return saved;
}

export async function updateHoliday(
  id: string,
  updates: {
    startDate?: string;
    endDate?: string;
    label?: string;
    category?: HolidayCategory;
    isActive?: boolean;
  }
): Promise<SchoolHoliday | null> {
  await ensureHolidayTable();
  const res = await turso.execute({
    sql: 'SELECT id, start_date, end_date, label, category, is_active FROM school_holidays WHERE id = ?;',
    args: [id],
  });
  if (!res.rows.length) return null;

  const current = res.rows[0];
  const rawStart = (updates.startDate ?? String(current.start_date)).trim();
  const rawEnd = (updates.endDate ?? String(current.end_date)).trim();
  const normalizedStart = rawStart <= rawEnd ? rawStart : rawEnd;
  const normalizedEnd = rawStart <= rawEnd ? rawEnd : rawStart;
  const label = (updates.label ?? String(current.label)).trim();
  const category = normalizeCategory(updates.category ?? current.category);
  const isActive =
    updates.isActive !== undefined
      ? Boolean(updates.isActive)
      : current.is_active === null || current.is_active === undefined
        ? true
        : Number(current.is_active) !== 0;

  await turso.execute({
    sql: `
      UPDATE school_holidays
      SET start_date = ?, end_date = ?, label = ?, category = ?, is_active = ?
      WHERE id = ?;
    `,
    args: [normalizedStart, normalizedEnd, label, category, isActive ? 1 : 0, id],
  });

  return { id, startDate: normalizedStart, endDate: normalizedEnd, label, category, isActive };
}

export async function deleteHoliday(id: string): Promise<boolean> {
  await ensureHolidayTable();
  const res = await turso.execute({
    sql: 'DELETE FROM school_holidays WHERE id = ?;',
    args: [id],
  });
  return res.rowsAffected > 0;
}

export async function isHolidayDate(
  dateStr: string,
  preloadedHolidays?: SchoolHoliday[]
): Promise<{ isHoliday: boolean; isSunday: boolean; label?: string }> {
  const isSunday = new Date(dateStr + 'T12:00:00+07:00').getDay() === 0;
  const holidays = preloadedHolidays ?? (await getHolidays(true));
  const matched = holidays.find((h) => h.isActive !== false && dateStr >= h.startDate && dateStr <= h.endDate);

  if (matched) {
    return { isHoliday: true, isSunday, label: matched.label };
  }
  if (isSunday) {
    return { isHoliday: true, isSunday: true, label: 'Hari Minggu (Akhir Pekan)' };
  }
  return { isHoliday: false, isSunday: false };
}

export function eachDateInRange(startDate: string, endDate?: string): string[] {
  const rawStart = (startDate || '').trim();
  const rawEnd = (endDate || startDate || '').trim();
  if (!rawStart) return [];
  const start = rawStart <= rawEnd ? rawStart : rawEnd;
  const end = rawStart <= rawEnd ? rawEnd : rawStart;
  const cur = new Date(`${start}T12:00:00+07:00`);
  const limit = new Date(`${end}T12:00:00+07:00`);
  if (Number.isNaN(cur.getTime()) || Number.isNaN(limit.getTime())) return [];
  const dates: string[] = [];
  for (let steps = 0; cur <= limit && steps < 366; steps++) {
    dates.push(cur.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}
