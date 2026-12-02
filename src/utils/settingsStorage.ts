import { turso, initDatabase } from './tursoClient';
import { attendanceEmitter } from './attendanceEvents';
import fs from 'node:fs';
import path from 'node:path';

const settingsPath = path.resolve('src/data/settings.json');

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

export const DEFAULT_SETTINGS: SchoolSettings = {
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
};

export function readRawSettingsJson(): Record<string, any> {
  try {
    if (fs.existsSync(settingsPath)) {
      return JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
    }
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

let cachedSchedulerState: SchedulerState | null = null;

export function getSchedulerState(): SchedulerState {
  if (cachedSchedulerState) return cachedSchedulerState;
  const raw = readRawSettingsJson();
  return raw.scheduler || {
    lastBolosDate: null,
    lastArchivedDate: null,
    nextRunType: 'bolos',
    nextRunTime: '17:00:00 WIB',
    lastStatusMessage: 'Menunggu jadwal operasional',
  };
}

export function saveSchedulerState(state: Partial<SchedulerState>): SchedulerState {
  const raw = readRawSettingsJson();
  const current = cachedSchedulerState || raw.scheduler || {
    lastBolosDate: null,
    lastArchivedDate: null,
    nextRunType: 'bolos',
    nextRunTime: '17:00:00 WIB',
    lastStatusMessage: 'Menunggu jadwal operasional',
  };
  const updatedScheduler: SchedulerState = { ...current, ...state };
  cachedSchedulerState = updatedScheduler;
  raw.scheduler = updatedScheduler;
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(raw, null, 2), 'utf-8');
  } catch {}
  // Persist scheduler state to Turso for Vercel Serverless consistency
  turso.execute({
    sql: `INSERT OR REPLACE INTO settings (key, value) VALUES ('scheduler_state', ?);`,
    args: [JSON.stringify(updatedScheduler)],
  }).catch(() => {});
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
          cachedSchedulerState = JSON.parse(v);
        } catch {}
        continue;
      }
      map[k] = v;
    }
    const result: SchoolSettings = { ...DEFAULT_SETTINGS, ...map };

    // Sinkronkan ke file acuan JSON jika terdapat perubahan langsung di database Turso
    try {
      const raw = readRawSettingsJson();
      let hasChanges = false;
      for (const [k, v] of Object.entries(result)) {
        if (raw[k] !== v) {
          raw[k] = v;
          hasChanges = true;
        }
      }
      if (hasChanges) {
        fs.writeFileSync(settingsPath, JSON.stringify(raw, null, 2), 'utf-8');
        attendanceEmitter.emit('settings_updated', result);
      }
    } catch {}

    cachedSettings = result;
    cachedSettingsTime = Date.now();
    return result;
  } catch (err) {
    console.error('Turso getSettings error, fallback ke local JSON:', err);
    try {
      const raw = fs.readFileSync(settingsPath, 'utf-8');
      const result: SchoolSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      cachedSettings = result;
      cachedSettingsTime = Date.now();
      return result;
    } catch {
      return DEFAULT_SETTINGS;
    }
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

    // Perbarui file acuan JSON jika filesystem writable (lokal dev)
    try {
      const raw = readRawSettingsJson();
      for (const [k, v] of Object.entries(updated)) {
        raw[k] = v;
      }
      fs.writeFileSync(settingsPath, JSON.stringify(raw, null, 2), 'utf-8');
    } catch {}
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

    try {
      const raw = readRawSettingsJson();
      for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
        raw[k] = v;
      }
      fs.writeFileSync(settingsPath, JSON.stringify(raw, null, 2), 'utf-8');
    } catch {}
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
