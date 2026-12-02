/**
 * @file src/utils/cronWorker.ts
 * @description Background Scheduler Presisi Mandiri (Target-Timer & Event-Driven)
 * Tanpa Polling berulang: Menghitung selisih waktu menuju 17:00 WIB (Deteksi Bolos)
 * dan 23:00 WIB (Arsip Harian), lalu pasang 1 timer tunggal yang tidur hingga jam target.
 * Menerima sinyal 'settings_updated' jika jadwal diubah sewaktu-waktu.
 */

import { archiveAndResetDailyLogs, checkAndApplyAlpa, checkAndApplyBolos, syncDailyAttendanceAndPermissions } from './attendanceStorage';
import { getSchedulerState, saveSchedulerState, getAlpaTriggerTime, getSettings, type SchoolSettings } from './settingsStorage';
import { attendanceEmitter } from './attendanceEvents';

export interface CronWorkerStatus {
  initialized: boolean;
  timezone: string;
  targetSchedule: string;
  currentWibTime: string;
  lastRunDate: string | null;
  lastRunTime: string | null;
  lastBolosDate: string | null;
  lastStatusMessage: string;
  nextRunEstimated: string;
}

let activeTimer: NodeJS.Timeout | null = null;
let isInitialized = false;

function getWibNow() {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = parseInt(get('hour'), 10);
  const minute = parseInt(get('minute'), 10);
  const second = parseInt(get('second'), 10);
  const timeStr = `${get('hour')}:${get('minute')}:${get('second')}`;
  return { now, dateStr, hour, minute, second, timeStr };
}

function getMsUntilWibTarget(targetDateStr: string, targetHour: number, targetMinute = 0, targetSecond = 0): number {
  const pad = (n: number) => String(n).padStart(2, '0');
  const targetIso = `${targetDateStr}T${pad(targetHour)}:${pad(targetMinute)}:${pad(targetSecond)}+07:00`;
  const targetTimestamp = new Date(targetIso).getTime();
  const nowTimestamp = Date.now();
  return Math.max(1000, targetTimestamp - nowTimestamp);
}

export async function scheduleNextTarget(overrideSettings?: SchoolSettings) {
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }

  const { dateStr, hour, minute } = getWibNow();
  const curMinutes = hour * 60 + minute;
  const activeSettings = overrideSettings || (await getSettings());
  const state = getSchedulerState();
  const alpaTrigger = getAlpaTriggerTime(activeSettings.jamToleransi);
  const alpaH = alpaTrigger.hour;
  const alpaM = alpaTrigger.minute;
  const alpaMinutes = alpaTrigger.minutes;
  const [bolosH, bolosM] = (activeSettings.jamTutupPulang || '15:00').split(':').map(Number);
  const bolosMinutes = bolosH * 60 + bolosM;

  let nextType: 'alpa' | 'bolos' | 'archive' = 'alpa';
  let targetDate = dateStr;
  let targetHour = alpaH;
  let targetMinute = alpaM;
  let targetLabel = `${dateStr} ${alpaTrigger.fullTimeStr} WIB (Penetapan Siswa Alpa)`;

  // 1. Cek apakah penetapan Alpa hari ini belum jalan
  if (state.lastAlpaDate !== dateStr) {
    nextType = 'alpa';
    targetDate = dateStr;
    targetHour = alpaH;
    targetMinute = alpaM;
    targetLabel = curMinutes < alpaMinutes
      ? `${dateStr} ${alpaTrigger.fullTimeStr} WIB (Penetapan Siswa Alpa)`
      : `${dateStr} SEGERA (Penetapan Siswa Alpa Tertunda)`;
  }
  // 2. Cek apakah evaluasi bolos hari ini belum jalan
  else if (state.lastBolosDate !== dateStr) {
    nextType = 'bolos';
    targetDate = dateStr;
    targetHour = bolosH;
    targetMinute = bolosM;
    targetLabel = curMinutes < bolosMinutes
      ? `${dateStr} ${activeSettings.jamTutupPulang || '15:00'}:00 WIB (Deteksi Siswa Bolos Kepulangan)`
      : `${dateStr} SEGERA (Deteksi Siswa Bolos Tertunda)`;
  }
  // 3. Cek apakah arsip harian hari ini (23:00 WIB) belum jalan
  else if (state.lastArchivedDate !== dateStr) {
    nextType = 'archive';
    targetDate = dateStr;
    targetHour = 23;
    targetMinute = 0;
    targetLabel = curMinutes < 23 * 60
      ? `${dateStr} 23:00:00 WIB (Arsip & Reset Harian)`
      : `${dateStr} SEGERA (Arsip & Reset Harian Tertunda)`;
  }
  // 4. Semua tugas hari ini sudah selesai, jadwalkan untuk besok
  else {
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    const tomorrowDateStr = tomorrow.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    nextType = 'alpa';
    targetDate = tomorrowDateStr;
    targetHour = alpaH;
    targetMinute = alpaM;
    targetLabel = `${tomorrowDateStr} ${alpaTrigger.fullTimeStr} WIB (Penetapan Siswa Alpa)`;
  }

  const delayMs = getMsUntilWibTarget(targetDate, targetHour, targetMinute, 0);
  const hoursLeft = (delayMs / (1000 * 3600)).toFixed(2);

  // Perbarui file acuan JSON tanpa memicu kueri database
  saveSchedulerState({
    nextRunType: nextType,
    nextRunTime: targetLabel,
    lastStatusMessage: `Timer aktif: Menunggu jadwal berikutnya dalam ~${hoursLeft} jam (${targetLabel})`,
  });

  console.log(`[SCHEDULER MANDIRI] ⏱️ Timer disetel: Target ${targetLabel} (tidur selama ~${hoursLeft} jam, 0 kueri).`);

  activeTimer = setTimeout(async () => {
    try {
      const curWib = getWibNow();
      console.log(`[SCHEDULER MANDIRI] ⏰ Waktu target tiba (${curWib.timeStr} WIB). Mengeksekusi tugas: ${nextType.toUpperCase()}...`);

      if (nextType === 'alpa') {
        const alpaRes = await checkAndApplyAlpa(curWib.dateStr);
        saveSchedulerState({
          lastAlpaDate: curWib.dateStr,
          lastStatusMessage: `Sukses Evaluasi Alpa: ${alpaRes.alpaCount} siswa dicatat Alpa.`,
        });
        console.log(`[SCHEDULER MANDIRI] ✅ Penetapan Alpa selesai: ${alpaRes.alpaCount} siswa dicatat Alpa.`);
      } else if (nextType === 'bolos') {
        const bolosRes = await checkAndApplyBolos(curWib.dateStr);
        saveSchedulerState({
          lastBolosDate: curWib.dateStr,
          lastStatusMessage: `Sukses Evaluasi Bolos: ${bolosRes.bolosCount} siswa bolos ditindaklanjuti.`,
        });
        console.log(`[SCHEDULER MANDIRI] ✅ Evaluasi bolos selesai: ${bolosRes.bolosCount} siswa ditindaklanjuti.`);
      } else {
        const archiveRes = await archiveAndResetDailyLogs(curWib.dateStr);
        saveSchedulerState({
          lastArchivedDate: curWib.dateStr,
          lastStatusMessage: `Sukses Arsip: ${archiveRes.message} (${archiveRes.archivedCount} log, ${archiveRes.bolosCount} bolos).`,
        });
        console.log(`[SCHEDULER MANDIRI] ✅ Arsip harian selesai: ${archiveRes.archivedCount} log tersimpan di arsip permanen.`);
      }
    } catch (err: any) {
      console.error('[SCHEDULER MANDIRI] ❌ Kesalahan eksekusi timer target:', err);
      saveSchedulerState({
        lastStatusMessage: `Gagal eksekusi: ${err?.message || err}`,
      });
    } finally {
      // Otomatis pasang timer untuk jam target berikutnya
      scheduleNextTarget().catch(() => {});
    }
  }, delayMs);
}

export function initCronWorker() {
  if (typeof globalThis === 'undefined' || isInitialized) return;
  isInitialized = true;

  console.log('[SCHEDULER MANDIRI] 🚀 Menginisialisasi scheduler hemat resource berbasis Turso & target timer.');

  // Sinkronkan settings & scheduler_state dari Turso terlebih dahulu sebelum startup self-healing & pasang timer
  getSettings()
    .then(() => {
      const { dateStr } = getWibNow();
      const state = getSchedulerState();
      if (!state.lastArchivedDate || state.lastArchivedDate < dateStr) {
        console.log(`[STARTUP SELF-HEALING] Menjadwalkan pemeriksaan arsip tanggal lampau (${state.lastArchivedDate || 'baru'}) dalam 3 detik...`);
        setTimeout(() => {
          syncDailyAttendanceAndPermissions().catch((e) => console.error('[STARTUP SELF-HEALING ERROR]:', e));
        }, 3000);
      }
      return scheduleNextTarget();
    })
    .catch(() => scheduleNextTarget().catch(() => {}));

  // Dengarkan sinyal jika pengaturan jadwal diubah dari UI web
  attendanceEmitter.on('settings_updated', (updatedSettings?: SchoolSettings) => {
    console.log('[SCHEDULER MANDIRI] ⚡ Sinyal perubahan jadwal diterima! Menyetel ulang timer target...');
    scheduleNextTarget(updatedSettings).catch(() => {});
  });

  // Sinkronisasi berkala jika ada perubahan jadwal langsung dari database Turso
  setInterval(() => {
    getSettings(true).catch(() => {});
  }, 5 * 60 * 1000);
}

export async function getCronStatus(): Promise<CronWorkerStatus> {
  const { dateStr, timeStr } = getWibNow();
  const activeSettings = await getSettings();
  const state = getSchedulerState();
  const alpaTrigger = getAlpaTriggerTime(activeSettings.jamToleransi);

  return {
    initialized: isInitialized,
    timezone: 'Asia/Jakarta (WIB)',
    targetSchedule: `${alpaTrigger.timeStr} WIB (Alpa), ${activeSettings.jamTutupPulang || '15:00'} WIB (Bolos), 23:00 WIB (Arsip)`,
    currentWibTime: `${dateStr} ${timeStr} WIB`,
    lastRunDate: state.lastArchivedDate,
    lastRunTime: state.lastArchivedDate ? '23:00:00 WIB' : null,
    lastBolosDate: state.lastBolosDate,
    lastStatusMessage: state.lastStatusMessage || 'Sistem siap',
    nextRunEstimated: state.nextRunTime || 'Menghitung...',
  };
}

export async function runCronNow(targetDate?: string) {
  const dateStr = targetDate || getWibNow().dateStr;
  const result = await archiveAndResetDailyLogs(dateStr);
  saveSchedulerState({
    lastArchivedDate: dateStr,
    lastStatusMessage: `Trigger Manual Sukses: ${result.message} (${result.archivedCount} log, ${result.bolosCount} bolos)`,
  });
  await scheduleNextTarget();
  return result;
}
