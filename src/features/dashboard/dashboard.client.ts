import { findCivitasByRef, renderDefaultAvatarHtml } from "../../utils/studentProfile";
import { renderRectStamp } from "../../utils/statusStamp";
import type {
  DashboardAttendanceLog,
  DashboardPermission,
  DashboardSettings,
  DashboardStudent,
} from "./dashboard.types";

let cachedIndexSettings: DashboardSettings | null = null;
let activeMetricsAbort: AbortController | null = null;
let latestMetricsSeq = 0;

const escapeHtml = (str: unknown) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function renderDashboardData(
  students: DashboardStudent[],
  logs: DashboardAttendanceLog[],
  permissions: DashboardPermission[],
) {
  try {
    const cleanUid = (uid?: string) => (uid || "").trim().toUpperCase();
    const studentList = students.filter(
      (s) =>
        s.role === "siswa" &&
        !s.className?.toLowerCase().includes("alumni") &&
        !s.className?.toLowerCase().includes("lulus"),
    );
    const totalStudents = studentList.length;

    const studentUidMap = new Map<string, DashboardStudent>();
    const studentIdMap = new Map<string, DashboardStudent>();
    studentList.forEach((s) => {
      if (s.rfidUid) studentUidMap.set(cleanUid(s.rfidUid), s);
      if (s.id) studentIdMap.set(s.id, s);
    });

    const siswaMasukLogs = logs.filter((l) => {
      const u = cleanUid(l.rfidUid);
      return (
        l.type === "masuk" &&
        ((u && studentUidMap.has(u)) || (l.studentId && studentIdMap.has(l.studentId)))
      );
    });

    const todayStr = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Jakarta",
    });
    const todaySiswaPerms = permissions.filter((p) => {
      const start = p.startDate || "";
      const end = p.endDate || start;
      const isToday = todayStr >= start && todayStr <= end;
      const isSiswa =
        (p.studentId && studentIdMap.has(p.studentId)) || !p.studentId?.startsWith("GUR");
      return isToday && isSiswa;
    });
    const approvedSiswaPerms = todaySiswaPerms.filter((p) => p.status === "Disetujui");
    const sakitPermStudentIds = new Set(
      approvedSiswaPerms.filter((p) => p.category === "sakit").map((p) => p.studentId),
    );
    const izinDispPermStudentIds = new Set(
      approvedSiswaPerms
        .filter(
          (p) =>
            p.category === "keluarga" ||
            p.category === "izin" ||
            p.category === "dispensasi",
        )
        .map((p) => p.studentId),
    );

    const bolosSet = new Set<string>();
    const alpaLogSet = new Set<string>();
    logs.forEach((l) => {
      const u = cleanUid(l.rfidUid);
      if (l.type === "pulang" && l.status === "Bolos") {
        if (u) bolosSet.add(u);
        const std = studentList.find((s) => cleanUid(s.rfidUid) === u || s.name === l.name);
        if (std?.id) bolosSet.add(std.id.toUpperCase());
      } else if (l.status === "Alpa" && u) {
        alpaLogSet.add(u);
      }
    });

    const wibParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const getWib = (t: string) =>
      parseInt(wibParts.find((p) => p.type === t)?.value || "0", 10);
    const curMinutes = (getWib("hour") % 24) * 60 + getWib("minute");
    const [tHour, tMin] = (cachedIndexSettings?.jamToleransi || "07:40")
      .split(":")
      .map(Number);
    const isMorningClosed = curMinutes > tHour * 60 + tMin;
    const isHol =
      typeof (window as any).isSchoolHoliday === "function"
        ? (window as any).isSchoolHoliday()
        : new Date().getDay() === 0;
    const holLabel =
      isHol && typeof (window as any).getSchoolHolidayLabel === "function"
        ? (window as any).getSchoolHolidayLabel()
        : null;

    const hadirSet = new Set<string>();
    const terlambatSet = new Set<string>();
    const izinLogSet = new Set<string>();
    const sakitLogSet = new Set<string>();

    siswaMasukLogs.forEach((l) => {
      const u = cleanUid(l.rfidUid);
      if (!u || bolosSet.has(u)) return;
      if (l.status === "Hadir") hadirSet.add(u);
      else if (l.status === "Terlambat") terlambatSet.add(u);
      else if (l.status === "Sakit") sakitLogSet.add(u);
      else if (l.status === "Izin" || l.status === "Dispensasi") izinLogSet.add(u);
    });

    let hadirCount = 0;
    let terlambatCount = 0;
    let bolosCount = 0;
    let totalIzinDisp = 0;
    let totalSakit = 0;
    let alpaCount = 0;

    const getJurusan = (s: DashboardStudent) => {
      const cls = (s.className || "").toUpperCase();
      if (cls.includes("RPL")) return "rpl";
      if (cls.includes("AKL")) return "akl";
      const cat = (s.category || "").toLowerCase();
      if (cat.includes("rpl")) return "rpl";
      if (cat.includes("akl")) return "akl";
      return "";
    };

    const rplStudents = studentList.filter((s) => getJurusan(s) === "rpl");
    const aklStudents = studentList.filter((s) => getJurusan(s) === "akl");

    let rplHadir = 0;
    let aklHadir = 0;

    studentList.forEach((s) => {
      const u = cleanUid(s.rfidUid);
      const sId = (s.id || "").toUpperCase();
      const jur = getJurusan(s);

      if (bolosSet.has(u) || (sId && bolosSet.has(sId))) {
        bolosCount++;
      } else if (hadirSet.has(u)) {
        hadirCount++;
        if (jur === "rpl") rplHadir++;
        else if (jur === "akl") aklHadir++;
      } else if (terlambatSet.has(u)) {
        terlambatCount++;
        if (jur === "rpl") rplHadir++;
        else if (jur === "akl") aklHadir++;
      } else if (izinDispPermStudentIds.has(s.id) || izinLogSet.has(u)) {
        totalIzinDisp++;
      } else if (sakitPermStudentIds.has(s.id) || sakitLogSet.has(u)) {
        totalSakit++;
      } else if (!isHol && (isMorningClosed || alpaLogSet.has(u))) {
        alpaCount++;
      }
    });

    const totalHadir = hadirCount + terlambatCount;
    const belumCount = totalStudents - totalHadir;

    const topHadirPct =
      totalStudents > 0 ? ((hadirCount / totalStudents) * 100).toFixed(0) : "0";
    const topTerlambatPct =
      totalStudents > 0 ? ((terlambatCount / totalStudents) * 100).toFixed(0) : "0";

    const unexcusedCount = isMorningClosed ? alpaCount + bolosCount : belumCount;
    const topBelumPct =
      totalStudents > 0 ? ((unexcusedCount / totalStudents) * 100).toFixed(0) : "100";

    const elHadirPct = document.getElementById("metric-hadir-pct");
    const elHadirCount = document.getElementById("metric-hadir-count");
    const elTerlambatPct = document.getElementById("metric-terlambat-pct");
    const elTerlambatCount = document.getElementById("metric-terlambat-count");
    const elBelumPct = document.getElementById("metric-belum-pct");
    const elBelumCount = document.getElementById("metric-belum-count");

    const card3Title = document.getElementById("metric-card3-title");
    if (card3Title) {
      card3Title.textContent = isHol
        ? "Libur Sekolah"
        : isMorningClosed
          ? bolosCount > 0
            ? "Alpa & Bolos"
            : "Alpa (Tanpa Ket.)"
          : "Belum Hadir";
    }

    if (elHadirPct) elHadirPct.textContent = `${topHadirPct}%`;
    if (elHadirCount) elHadirCount.textContent = `${hadirCount} / ${totalStudents} Siswa`;
    if (elTerlambatPct) elTerlambatPct.textContent = `${topTerlambatPct}%`;
    if (elTerlambatCount)
      elTerlambatCount.textContent = `${terlambatCount} / ${totalStudents} Siswa`;
    if (elBelumPct)
      elBelumPct.textContent = isHol && totalHadir === 0 ? "100%" : `${topBelumPct}%`;
    if (elBelumCount)
      elBelumCount.textContent =
        isHol && totalHadir === 0
          ? `${totalStudents} / ${totalStudents} Siswa (Libur)`
          : isMorningClosed
            ? `${unexcusedCount} / ${totalStudents} Siswa (${bolosCount > 0 ? "Alpa/Bolos" : "Alpa"})`
            : `${belumCount} / ${totalStudents} Siswa`;

    const feedContainer = document.getElementById("live-feed-container");
    if (feedContainer) {
      if (!logs.length) {
        feedContainer.innerHTML = `
          <div id="live-feed-empty" class="text-center py-4 text-xs text-slate-400 font-medium">
            ${isHol ? `Hari ini libur: ${holLabel || "Hari Libur Sekolah"}. KBM ditiadakan.` : "Belum ada aktivitas presensi hari ini."}
          </div>
        `;
      } else {
        const authRole =
          document.body.dataset.sessionRole || localStorage.getItem("auth_role") || "";
        const isAdminUser =
          document.body.dataset.sessionIsAdmin === "true" || authRole === "admin";

        feedContainer.innerHTML = logs
          .slice(0, 5)
          .map((log) => {
            const showUid =
              isAdminUser && log.role !== "admin" && Boolean(log.rfidUid);
            const clsLabel = log.className || "-";
            const subInfo = showUid
              ? `${escapeHtml(clsLabel)} • UID: ${escapeHtml(log.rfidUid)}`
              : escapeHtml(clsLabel);
            const matchedCiv = findCivitasByRef(
              { rfidUid: log.rfidUid, studentId: log.studentId, name: log.name },
              students as any[],
            );
            return `
            <div class="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200/80 shadow-2xs gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                ${renderDefaultAvatarHtml(log.name || "Siswa", matchedCiv?.gender || log.gender, "w-7 h-7 rounded")}
                <div class="min-w-0">
                  <p class="font-medium text-xs text-slate-900 truncate">${escapeHtml(log.name || "Siswa")}</p>
                  <p class="text-[10px] text-slate-500 font-mono truncate">${subInfo}</p>
                </div>
              </div>
              <div class="text-right flex items-center gap-2.5 shrink-0">
                ${renderRectStamp(log.status || "Hadir", log.status)}
                <span class="text-xs font-mono text-slate-500">${escapeHtml(log.time ? log.time.slice(0, 5) : "-")} WIB</span>
              </div>
            </div>
          `;
          })
          .join("");
      }
    }

    const sakitAlpaCount = totalSakit + alpaCount + bolosCount;

    const d1Sub = document.getElementById("d1-subtitle");
    const d1Badge = document.getElementById("d1-badge");
    const d1Center = document.getElementById("d1-center-pct");
    const d1Tepat = document.getElementById("d1-tepat-waktu");
    const d1Terlambat = document.getElementById("d1-terlambat");
    const d1Izin = document.getElementById("d1-izin");
    const d1SakitAlpa = document.getElementById("d1-sakit-alpa");
    const d1Status = document.getElementById("d1-footer-status");
    const d1SegHadir = document.getElementById("d1-seg-hadir") as HTMLElement | null;
    const d1SegTerlambat = document.getElementById("d1-seg-terlambat") as HTMLElement | null;
    const d1SegIzin = document.getElementById("d1-seg-izin") as HTMLElement | null;
    const d1SegSakitAlpa = document.getElementById("d1-seg-sakit-alpa") as HTMLElement | null;

    const tepatPct =
      totalStudents > 0 ? ((hadirCount / totalStudents) * 100).toFixed(1) : "0.0";
    const terlambatPct =
      totalStudents > 0 ? ((terlambatCount / totalStudents) * 100).toFixed(1) : "0.0";
    const izinPct =
      totalStudents > 0 ? ((totalIzinDisp / totalStudents) * 100).toFixed(1) : "0.0";
    const sakitAlpaPct =
      totalStudents > 0 ? ((sakitAlpaCount / totalStudents) * 100).toFixed(1) : "0.0";
    const kehadiranPct =
      totalStudents > 0 ? ((totalHadir / totalStudents) * 100).toFixed(1) : "0.0";

    if (d1Sub) d1Sub.textContent = "Presensi siswa hari ini.";
    if (d1Center) d1Center.textContent = `${kehadiranPct}%`;
    if (d1Tepat) d1Tepat.textContent = `${hadirCount} (${tepatPct}%)`;
    if (d1Terlambat) d1Terlambat.textContent = `${terlambatCount} (${terlambatPct}%)`;
    if (d1Izin) d1Izin.textContent = `${totalIzinDisp} (${izinPct}%)`;
    if (d1SakitAlpa) d1SakitAlpa.textContent = `${sakitAlpaCount} (${sakitAlpaPct}%)`;

    if (d1Badge) {
      const numKehadiran = parseFloat(kehadiranPct);
      if (totalHadir === 0) {
        d1Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-slate-600";
        d1Badge.textContent = "0 Scan";
      } else if (numKehadiran >= 90) {
        d1Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-emerald-700";
        d1Badge.textContent = "Sangat Baik";
      } else if (numKehadiran >= 75) {
        d1Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-blue-700";
        d1Badge.textContent = "Baik";
      } else {
        d1Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-amber-700";
        d1Badge.textContent = "Rendah";
      }
    }

    if (d1Status) {
      const numKehadiran = parseFloat(kehadiranPct);
      const diff = (numKehadiran - 90).toFixed(1);
      if (totalHadir === 0) {
        d1Status.textContent = "Menunggu data";
        d1Status.className = "text-slate-400 font-semibold";
      } else if (numKehadiran >= 90) {
        d1Status.textContent = `Tercapai (+${diff}%)`;
        d1Status.className = "text-blue-600 font-semibold";
      } else {
        d1Status.textContent = `Kurang (${diff}%)`;
        d1Status.className = "text-amber-600 font-semibold";
      }
    }

    if (d1SegHadir) d1SegHadir.style.width = `${tepatPct}%`;
    if (d1SegTerlambat) d1SegTerlambat.style.width = `${terlambatPct}%`;
    if (d1SegIzin) d1SegIzin.style.width = `${izinPct}%`;
    if (d1SegSakitAlpa) d1SegSakitAlpa.style.width = `${sakitAlpaPct}%`;

    const rplPct =
      rplStudents.length > 0 ? ((rplHadir / rplStudents.length) * 100).toFixed(1) : "0.0";
    const aklPct =
      aklStudents.length > 0 ? ((aklHadir / aklStudents.length) * 100).toFixed(1) : "0.0";
    let avgJurusan = "0.0";
    if (rplStudents.length > 0 && aklStudents.length > 0) {
      avgJurusan = ((parseFloat(rplPct) + parseFloat(aklPct)) / 2).toFixed(1);
    } else if (rplStudents.length > 0) {
      avgJurusan = rplPct;
    } else if (aklStudents.length > 0) {
      avgJurusan = aklPct;
    }

    const d2Center = document.getElementById("d2-center-pct");
    const d2Rpl = document.getElementById("d2-rpl-val");
    const d2Akl = document.getElementById("d2-akl-val");
    const d2Best = document.getElementById("d2-best-jurusan");
    const d2Status = document.getElementById("d2-footer-status");
    const d2RplBar = document.getElementById("d2-rpl-bar") as HTMLElement | null;
    const d2AklBar = document.getElementById("d2-akl-bar") as HTMLElement | null;

    if (d2Center) d2Center.textContent = `${avgJurusan}%`;
    if (d2Rpl) d2Rpl.textContent = `${rplPct}% (${rplHadir}/${rplStudents.length})`;
    if (d2Akl) d2Akl.textContent = `${aklPct}% (${aklHadir}/${aklStudents.length})`;
    if (d2RplBar) d2RplBar.style.width = `${Math.min(100, parseFloat(rplPct) || 0)}%`;
    if (d2AklBar) d2AklBar.style.width = `${Math.min(100, parseFloat(aklPct) || 0)}%`;

    if (d2Best) {
      if (totalHadir === 0) d2Best.textContent = "-";
      else if (parseFloat(rplPct) > parseFloat(aklPct)) d2Best.textContent = "RPL";
      else if (parseFloat(aklPct) > parseFloat(rplPct)) d2Best.textContent = "AKL";
      else d2Best.textContent = "RPL & AKL";
    }
    if (d2Status) {
      if (totalHadir === 0) {
        d2Status.textContent = "Belum ada scan";
        d2Status.className = "text-slate-400 font-semibold";
      } else if (parseFloat(rplPct) === 100 && parseFloat(aklPct) === 100) {
        d2Status.textContent = "Hadir Semua";
        d2Status.className = "text-emerald-600 font-semibold";
      } else {
        d2Status.textContent = `${totalHadir}/${totalStudents} Hadir`;
        d2Status.className = "text-slate-600 font-semibold";
      }
    }

    const sakitPerms = todaySiswaPerms.filter((p) => p.category === "sakit");
    const dispPerms = todaySiswaPerms.filter((p) => p.category === "dispensasi");
    const keluargaPerms = todaySiswaPerms.filter(
      (p) => p.category === "keluarga" || p.category === "izin",
    );
    const totalBerkas = todaySiswaPerms.length;
    const disetujuiCount = approvedSiswaPerms.length;
    const pendingCount = todaySiswaPerms.filter(
      (p) => p.status === "Menunggu" || p.status === "Pending",
    ).length;
    const rejectedCount = todaySiswaPerms.filter((p) => p.status === "Ditolak").length;
    const approvedPct =
      totalBerkas > 0 ? Math.round((disetujuiCount / totalBerkas) * 100) : 0;

    const sakitPermPct =
      totalBerkas > 0 ? Math.round((sakitPerms.length / totalBerkas) * 100) : 0;
    const dispPermPct =
      totalBerkas > 0 ? Math.round((dispPerms.length / totalBerkas) * 100) : 0;
    const keluargaPermPct =
      totalBerkas > 0 ? Math.round((keluargaPerms.length / totalBerkas) * 100) : 0;

    const d3Sub = document.getElementById("d3-subtitle");
    const d3Badge = document.getElementById("d3-badge");
    const d3Center = document.getElementById("d3-center-pct");
    const d3SegSakit = document.getElementById("d3-seg-sakit") as HTMLElement | null;
    const d3SegDisp = document.getElementById("d3-seg-disp") as HTMLElement | null;
    const d3SegKeluarga = document.getElementById("d3-seg-keluarga") as HTMLElement | null;
    const d3Sakit = document.getElementById("d3-sakit");
    const d3Disp = document.getElementById("d3-dispensasi");
    const d3Keluarga = document.getElementById("d3-keluarga");
    const d3PendingReject = document.getElementById("d3-pending-reject");
    const d3VerifCount = document.getElementById("d3-verifikasi-count");

    if (d3Sub) d3Sub.textContent = "Rincian perizinan siswa.";
    if (d3Badge) {
      d3Badge.textContent = `${totalBerkas} Berkas`;
      d3Badge.className =
        totalBerkas > 0
          ? "text-[11px] font-mono font-bold tracking-wider uppercase text-blue-700"
          : "text-[11px] font-mono font-bold tracking-wider uppercase text-slate-600";
    }
    if (d3Center) d3Center.textContent = `${approvedPct}%`;
    if (d3Sakit) d3Sakit.textContent = `${sakitPerms.length} (${sakitPermPct}%)`;
    if (d3Disp) d3Disp.textContent = `${dispPerms.length} (${dispPermPct}%)`;
    if (d3Keluarga)
      d3Keluarga.textContent = `${keluargaPerms.length} (${keluargaPermPct}%)`;
    if (d3PendingReject) {
      d3PendingReject.textContent =
        rejectedCount > 0 ? `${pendingCount} / ${rejectedCount}` : String(pendingCount);
    }

    if (d3VerifCount) d3VerifCount.textContent = `${disetujuiCount}/${totalBerkas}`;
    const d3PendingText = document.getElementById("d3-footer-pending-text");
    if (d3PendingText) d3PendingText.textContent = `${pendingCount} Perlu Dicek`;

    if (d3SegSakit) d3SegSakit.style.width = `${sakitPermPct}%`;
    if (d3SegDisp) d3SegDisp.style.width = `${dispPermPct}%`;
    if (d3SegKeluarga) d3SegKeluarga.style.width = `${keluargaPermPct}%`;

    const d4Badge = document.getElementById("d4-badge");
    const d4Center = document.getElementById("d4-center-pct");
    const d4BarAwal = document.getElementById("d4-bar-awal") as HTMLElement | null;
    const d4BarStandar = document.getElementById("d4-bar-standar") as HTMLElement | null;
    const d4BarLewat = document.getElementById("d4-bar-lewat") as HTMLElement | null;
    const d4Awal = document.getElementById("d4-awal");
    const d4Standar = document.getElementById("d4-standar");
    const d4Lewat = document.getElementById("d4-lewat");
    const d4LblAwal = document.getElementById("d4-lbl-awal");
    const d4LblStandar = document.getElementById("d4-lbl-standar");
    const d4LblLewat = document.getElementById("d4-lbl-lewat");
    const d4Puncak = document.getElementById("d4-puncak-range");
    const d4Rata = document.getElementById("d4-footer-rata");

    const jamMasukStr = cachedIndexSettings?.jamMasuk || "07:30";
    const [jmH, jmM] = jamMasukStr.split(":").map(Number);
    const masukMin = (Number.isFinite(jmH) ? jmH : 7) * 60 + (Number.isFinite(jmM) ? jmM : 30);
    const earlyMin = Math.max(0, masukMin - 15);
    const fmtMin = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const earlyLabel = fmtMin(earlyMin);
    const masukLabel = fmtMin(masukMin);

    if (d4LblAwal) d4LblAwal.textContent = `< ${earlyLabel} WIB`;
    if (d4LblStandar) d4LblStandar.textContent = `${earlyLabel} - ${masukLabel}`;
    if (d4LblLewat) d4LblLewat.textContent = `> ${masukLabel} WIB`;

    const gateTapLogsMap = new Map<string, DashboardAttendanceLog>();
    siswaMasukLogs.forEach((l) => {
      if (l.status !== "Hadir" && l.status !== "Terlambat") return;
      const key = cleanUid(l.rfidUid) || (l.name || "").trim().toUpperCase();
      if (key && !gateTapLogsMap.has(key)) gateTapLogsMap.set(key, l);
    });
    const gateTapLogs = Array.from(gateTapLogsMap.values());
    const totalScan = gateTapLogs.length;
    let awalCount = 0;
    let standarCount = 0;
    let lewatCount = 0;

    gateTapLogs.forEach((l) => {
      const [h, m] = (l.time || "00:00").split(":").map(Number);
      const totalM = (h || 0) * 60 + (m || 0);
      if (totalM < earlyMin) awalCount++;
      else if (totalM <= masukMin) standarCount++;
      else lewatCount++;
    });
    const tepatCount = awalCount + standarCount;

    const awalPct =
      totalScan > 0 ? ((awalCount / totalScan) * 100).toFixed(1) : "0.0";
    const standarPct =
      totalScan > 0 ? ((standarCount / totalScan) * 100).toFixed(1) : "0.0";
    const lewatPct =
      totalScan > 0 ? ((lewatCount / totalScan) * 100).toFixed(1) : "0.0";
    const tepatWaktuPct =
      totalScan > 0 ? ((tepatCount / totalScan) * 100).toFixed(1) : "0.0";

    if (d4Center) d4Center.textContent = `${tepatWaktuPct}%`;
    if (d4Awal) d4Awal.textContent = `${awalCount} (${awalPct}%)`;
    if (d4Standar) d4Standar.textContent = `${standarCount} (${standarPct}%)`;
    if (d4Lewat) d4Lewat.textContent = `${lewatCount} (${lewatPct}%)`;

    if (d4Badge) {
      const numTepat = parseFloat(tepatWaktuPct);
      if (totalScan === 0) {
        d4Badge.textContent = "Menunggu";
        d4Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-slate-600";
      } else if (numTepat >= 95) {
        d4Badge.textContent = "Grade A+";
        d4Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-emerald-700";
      } else if (numTepat >= 85) {
        d4Badge.textContent = "Grade A";
        d4Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-blue-700";
      } else if (numTepat >= 75) {
        d4Badge.textContent = "Grade B";
        d4Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-amber-700";
      } else {
        d4Badge.textContent = "Grade C";
        d4Badge.className =
          "text-[11px] font-mono font-bold tracking-wider uppercase text-rose-700";
      }
    }

    if (d4Puncak) {
      if (totalScan === 0) {
        d4Puncak.textContent = "-";
      } else if (awalCount >= standarCount && awalCount >= lewatCount) {
        d4Puncak.textContent = `< ${earlyLabel}`;
      } else if (standarCount >= awalCount && standarCount >= lewatCount) {
        d4Puncak.textContent = `${earlyLabel} - ${masukLabel}`;
      } else {
        d4Puncak.textContent = `> ${masukLabel}`;
      }
    }

    if (d4Rata) {
      if (totalScan === 0) {
        d4Rata.textContent = "Rata-rata: -";
      } else {
        const totalMinutes = gateTapLogs.reduce((acc: number, l) => {
          const [h, m] = (l.time || "00:00").split(":").map(Number);
          return acc + ((h || 0) * 60 + (m || 0));
        }, 0);
        const avgMin = Math.round(totalMinutes / totalScan);
        const avgH = String(Math.floor(avgMin / 60)).padStart(2, "0");
        const avgM = String(avgMin % 60).padStart(2, "0");
        d4Rata.textContent = `Rata-rata ${avgH}:${avgM}`;
      }
    }

    if (d4BarAwal)
      d4BarAwal.style.height =
        awalCount > 0 ? `${Math.max(8, parseFloat(awalPct) || 0)}%` : "0%";
    if (d4BarStandar)
      d4BarStandar.style.height =
        standarCount > 0 ? `${Math.max(8, parseFloat(standarPct) || 0)}%` : "0%";
    if (d4BarLewat)
      d4BarLewat.style.height =
        lewatCount > 0 ? `${Math.max(8, parseFloat(lewatPct) || 0)}%` : "0%";
  } catch (err) {
    console.error("Error updating dashboard metrics:", err);
  }
}

export function loadCachedMetrics() {
  try {
    const cached = localStorage.getItem("dashboard_metrics_cache");
    if (cached) {
      const { students, logs, permissions, settings } = JSON.parse(cached);
      if (settings && typeof settings === "object") {
        cachedIndexSettings = settings;
      }
      if (Array.isArray(students) && Array.isArray(logs)) {
        renderDashboardData(students, logs, permissions || []);
      }
    }
  } catch {}
}

export async function updateDashboardMetrics() {
  const seq = ++latestMetricsSeq;
  if (activeMetricsAbort) {
    activeMetricsAbort.abort();
  }
  const controller = new AbortController();
  activeMetricsAbort = controller;

  try {
    const ts = Date.now();
    const [studentsRes, logsRes, permsRes, setRes] = await Promise.all([
      fetch("/api/students?t=" + ts, { signal: controller.signal }),
      fetch("/api/attendance?t=" + ts, { signal: controller.signal }),
      fetch("/api/permissions?t=" + ts, { signal: controller.signal }),
      fetch("/api/settings?t=" + ts, { signal: controller.signal }),
    ]);
    if (seq !== latestMetricsSeq) return;

    const students = studentsRes.ok ? await studentsRes.json().catch(() => null) : null;
    const logs = logsRes.ok ? await logsRes.json().catch(() => null) : null;
    const permissions = permsRes.ok ? await permsRes.json().catch(() => []) : [];
    if (setRes.ok) {
      cachedIndexSettings = await setRes.json().catch(() => cachedIndexSettings);
    }
    if (seq !== latestMetricsSeq) return;

    if (Array.isArray(students) && Array.isArray(logs)) {
      const safePerms = Array.isArray(permissions) ? permissions : [];
      try {
        localStorage.setItem(
          "dashboard_metrics_cache",
          JSON.stringify({ students, logs, permissions: safePerms, settings: cachedIndexSettings }),
        );
        localStorage.setItem(
          "civitas_data_cache",
          JSON.stringify({ students, logs, permissions: safePerms }),
        );
      } catch {}

      renderDashboardData(students, logs, safePerms);
    }
  } catch (err: any) {
    if (err?.name === "AbortError") return;
    console.error("Error updating dashboard metrics:", err);
  } finally {
    if (activeMetricsAbort === controller) {
      activeMetricsAbort = null;
    }
  }
}

export function initDashboard() {
  loadCachedMetrics();
  window.addEventListener("attendance-updated", updateDashboardMetrics);
  window.addEventListener("holidays-updated", updateDashboardMetrics);
  updateDashboardMetrics();
}
