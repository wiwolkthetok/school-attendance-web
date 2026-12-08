import { turso, initDatabase, DEFAULT_SCHOOL_SETTINGS } from './tursoClient';
import { attendanceEmitter } from './attendanceEvents';

export interface SchoolSettings {
  jamBuka: string;
  jamMasuk: string;
  jamToleransi: string;
  jamPulang: string;
  jamTutupPulang?: string;
  spWali: string;
  spBk: string;
  waTemplate: string;
  poinAlpa?: string;
  poinBolos?: string;
  poinTelat1?: string;
  poinTelat2?: string;
  poinTelat3?: string;
  poinTelat4?: string;
  poinTelat5?: string;
}

export interface SchedulerState {
  lastAlpaDate?: string | null;
  lastBolosDate: string | null;
  lastArchivedDate: string | null;
  nextRunType: 'alpa' | 'bolos' | 'archive';
  nextRunTime: string;
  lastStatusMessage?: string;
}

export const DEFAULT_SETTINGS: SchoolSettings = { ...DEFAULT_SCHOOL_SETTINGS };

const DEFAULT_SCHEDULER_STATE: SchedulerState = {
  lastAlpaDate: null,
  lastBolosDate: null,
  lastArchivedDate: null,
  nextRunType: 'bolos',
  nextRunTime: '17:00:00 WIB',
  lastStatusMessage: 'Menunggu jadwal operasional',
};

let cachedSchedulerState: SchedulerState | null = null;
let cachedSchedulerStateTime = 0;
const SCHEDULER_CACHE_TTL = 15 * 1000;

export function getSchedulerState(): SchedulerState {
  if (cachedSchedulerState) return cachedSchedulerState;
  return { ...DEFAULT_SCHEDULER_STATE };
}

export async function getSchedulerStateAsync(forceRefresh = false): Promise<SchedulerState> {
  if (!forceRefresh && cachedSchedulerState && Date.now() - cachedSchedulerStateTime < SCHEDULER_CACHE_TTL) {
    return cachedSchedulerState;
  }

  await initDatabase();
  try {
    const res = await turso.execute(`SELECT value FROM settings WHERE key = 'scheduler_state' LIMIT 1;`);
    if (res.rows.length > 0 && res.rows[0].value) {
      const parsed = JSON.parse(String(res.rows[0].value));
      const state: SchedulerState = { ...DEFAULT_SCHEDULER_STATE, ...parsed };
      cachedSchedulerState = state;
      cachedSchedulerStateTime = Date.now();
      return state;
    }
  } catch (err) {
    console.error('Turso getSchedulerStateAsync error:', err);
  }

  const fallback = getSchedulerState();
  cachedSchedulerState = fallback;
  cachedSchedulerStateTime = Date.now();
  return fallback;
}

function pickLatestIsoDate(currentVal?: string | null, nextVal?: string | null): string | null {
  if (!nextVal) return currentVal ?? null;
  if (!currentVal) return nextVal;
  return nextVal >= currentVal ? nextVal : currentVal;
}

function buildNextSchedulerState(current: SchedulerState, patch: Partial<SchedulerState>): SchedulerState {
  const updatedScheduler: SchedulerState = {
    ...current,
    ...patch,
    lastAlpaDate: pickLatestIsoDate(current.lastAlpaDate, patch.lastAlpaDate),
    lastBolosDate: pickLatestIsoDate(current.lastBolosDate, patch.lastBolosDate),
    lastArchivedDate: pickLatestIsoDate(current.lastArchivedDate, patch.lastArchivedDate),
  };
  cachedSchedulerState = updatedScheduler;
  cachedSchedulerStateTime = Date.now();
  return updatedScheduler;
}

export function saveSchedulerState(state: Partial<SchedulerState>): SchedulerState {
  const updatedScheduler = buildNextSchedulerState(getSchedulerState(), state);
  turso.execute({
    sql: `INSERT OR REPLACE INTO settings (key, value) VALUES ('scheduler_state', ?);`,
    args: [JSON.stringify(updatedScheduler)],
  }).catch(() => {});
  return updatedScheduler;
}

export async function saveSchedulerStateAsync(state: Partial<SchedulerState>): Promise<SchedulerState> {
  const current = await getSchedulerStateAsync(true).catch(() => getSchedulerState());
  const updatedScheduler = buildNextSchedulerState(current, state);
  try {
    await initDatabase();
    await turso.execute({
      sql: `INSERT OR REPLACE INTO settings (key, value) VALUES ('scheduler_state', ?);`,
      args: [JSON.stringify(updatedScheduler)],
    });
  } catch (err) {
    console.error('Turso saveSchedulerStateAsync error:', err);
  }
  return updatedScheduler;
}

let cachedSettings: SchoolSettings | null = null;
let cachedSettingsTime = 0;
const SETTINGS_CACHE_TTL = 60 * 1000;

export function invalidateSettingsCache(): void {
  cachedSettings = null;
  cachedSettingsTime = 0;
}

export async function getSettings(forceRefresh = false): Promise<SchoolSettings> {
  if (!forceRefresh && cachedSettings && Date.now() - cachedSettingsTime < SETTINGS_CACHE_TTL) {
    return cachedSettings;
  }

  await initDatabase();
  try {
    const res = await turso.execute('SELECT * FROM settings;');
    if (!res.rows.length) {
      cachedSettings = DEFAULT_SETTINGS;
      cachedSettingsTime = Date.now();
      return DEFAULT_SETTINGS;
    }

    const map: Record<string, string> = {};
    for (const r of res.rows) {
      const k = String(r.key);
      const v = String(r.value);
      if (k === 'scheduler_state') {
        try {
          cachedSchedulerState = { ...DEFAULT_SCHEDULER_STATE, ...JSON.parse(v) };
          cachedSchedulerStateTime = Date.now();
        } catch {}
        continue;
      }
      if (k === 'scheduler') continue;
      map[k] = v;
    }
    const result: SchoolSettings = { ...DEFAULT_SETTINGS, ...map };

    // Pancarkan sinyal jika ada perubahan pengaturan di Turso dibanding cache sebelumnya
    const prevSettings = cachedSettings;
    cachedSettings = result;
    cachedSettingsTime = Date.now();
    if (prevSettings && Object.keys(result).some((k) => (prevSettings as any)[k] !== (result as any)[k])) {
      attendanceEmitter.emit('settings_updated', result);
    }
    return result;
  } catch (err) {
    console.error('Turso getSettings error, fallback cache/default:', err);
    return cachedSettings || DEFAULT_SETTINGS;
  }
}

export async function saveSettings(newSettings: Partial<SchoolSettings>): Promise<SchoolSettings> {
  await initDatabase();
  const current = await getSettings();
  const updated: SchoolSettings = { ...current, ...newSettings };

  try {
    const statements = Object.entries(updated).map(([k, v]) => ({
      sql: `INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);`,
      args: [k, String(v)],
    }));
    await turso.batch(statements, 'write');
  } catch (err) {
    console.error('Turso saveSettings error:', err);
  }

  invalidateSettingsCache();
  // Pancarkan sinyal bahwa jadwal / pengaturan telah diperbarui
  attendanceEmitter.emit('settings_updated', updated);

  return updated;
}

export async function resetSettings(): Promise<SchoolSettings> {
  await initDatabase();
  try {
    const statements = Object.entries(DEFAULT_SETTINGS).map(([k, v]) => ({
      sql: `INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);`,
      args: [k, String(v)],
    }));
    await turso.batch(statements, 'write');
  } catch (err) {
    console.error('Turso resetSettings error:', err);
  }

  attendanceEmitter.emit('settings_updated', DEFAULT_SETTINGS);
  invalidateSettingsCache();
  return DEFAULT_SETTINGS;
}

export function timeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Menghitung waktu eksekusi Alpa secara dinamis:
 * Tepat 1 menit setelah batas toleransi ditutup (jamToleransi + 1 menit).
 */
export function getAlpaTriggerTime(jamToleransi?: string): {
  minutes: number;
  hour: number;
  minute: number;
  timeStr: string;
  fullTimeStr: string;
} {
  const [h, m] = (jamToleransi || '07:40').split(':').map(Number);
  const totalM = (((h ?? 7) * 60 + (m ?? 40) + 1) % (24 * 60));
  const hour = Math.floor(totalM / 60);
  const minute = totalM % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(hour)}:${pad(minute)}`;
  const fullTimeStr = `${timeStr}:00`;
  return { minutes: totalM, hour, minute, timeStr, fullTimeStr };
}
