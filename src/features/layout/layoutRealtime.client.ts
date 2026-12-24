import { clearPrivateHtmlCaches } from "../../utils/clientCache";
import { showToast } from "./layoutClock.client";

export function initLayoutAuthGuard() {
  (window as any).__clearPrivateHtmlCaches = clearPrivateHtmlCaches;
  try {
    const path = window.location.pathname;
    const isLoginPage = path.startsWith("/login");
    const isProfilePage = path.startsWith("/profil-siswa");
    const authRaw = localStorage.getItem("auth_civitas");
    let civitas: any = null;
    try {
      if (authRaw) civitas = JSON.parse(authRaw);
    } catch {}

    let cookieRole = "";
    if (typeof document !== "undefined") {
      for (const rawPart of document.cookie.split(";")) {
        const part = rawPart.trim();
        if (part.startsWith("auth_session=")) {
          const val = decodeURIComponent(part.slice(13)).trim();
          if (val && val !== '""') cookieRole = val;
          break;
        }
      }
    }

    const sessionRole = document.body.dataset.sessionRole || "";
    const sessionId = document.body.dataset.sessionId || "";
    const sessionIsAdmin = document.body.dataset.sessionIsAdmin === "true";
    const authRole =
      sessionRole || localStorage.getItem("auth_role") || civitas?.role || cookieRole || "";
    const civitasTag = civitas?.tag || "";
    const isKepsek =
      civitasTag === "kepsek" ||
      (civitas?.className &&
        civitas.className.toLowerCase().includes("kepala sekolah"));
    const isWaka =
      civitasTag === "waka" ||
      (civitas?.className &&
        civitas.className.toLowerCase().includes("waka"));
    const isAdmin = authRole === "admin";
    const isAllowedAdmin =
      sessionIsAdmin ||
      isAdmin ||
      isKepsek ||
      isWaka ||
      cookieRole === "admin";
    const isAllowedRolePage =
      isProfilePage ||
      (authRole === "guru" && path.startsWith("/jadwal"));

    if (!isLoginPage && !sessionRole && !authRaw && !authRole && !cookieRole) {
      window.location.replace("/login");
    } else if (!isAllowedAdmin && !isAllowedRolePage && !isLoginPage) {
      const studentId = sessionId || civitas?.id || "";
      window.location.replace(
        studentId
          ? `/profil-siswa?id=${encodeURIComponent(studentId)}&auth=true`
          : "/profil-siswa",
      );
    }
  } catch {}
}

export function initLayoutRealtime() {
  (window as any).listStudents = async function () {
    const res = await fetch("/api/students");
    const data = await res.json();
    console.table(data);
    return data;
  };

  (window as any).listAttendance = async function () {
    const res = await fetch("/api/attendance");
    const data = await res.json();
    if (!data.length)
      console.info("ℹ️ Belum ada presensi tercatat hari ini.");
    else console.table(data);
    return data;
  };

  (window as any).resetAttendance = async function () {
    const res = await fetch("/api/attendance", { method: "DELETE" });
    const data = await res.json();
    console.log("🔄", data.message);
    showToast("🔄 Riwayat presensi berhasil direset", "info");
    window.dispatchEvent(new CustomEvent("attendance-updated"));
    return data;
  };

  (window as any).tap = (window as any).tapCard = async function (
    input: string,
    options: any = {},
  ) {
    if (!input) {
      console.warn(
        '⚠️ Masukkan UID kartu atau nama siswa, contoh: tap("A1B2C3D4") atau tap("Alya")',
      );
      return;
    }
    let uid = String(input).trim();
    if (uid.length < 8 || !/^[0-9a-fA-F]+$/.test(uid)) {
      const studentsRes = await fetch("/api/students");
      const students = await studentsRes.json();
      const found = students.find((s: any) =>
        s.name.toLowerCase().includes(uid.toLowerCase()),
      );
      if (found) {
        uid = found.rfidUid;
        console.log(`🔍 Siswa Ditemukan: ${found.name} (UID: ${uid})`);
      }
    }

    const bodyPayload: any = { uid };
    if (options.simulatedTime)
      bodyPayload.simulatedTime = options.simulatedTime;
    if (options.type) bodyPayload.type = options.type;

    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyPayload),
    });
    const result = await res.json();

    if (result.status === "success") {
      const timeBadge = result.data.time || "";
      console.log(
        `%c✅ [${result.data.status.toUpperCase()}] ${result.data.name} (${result.data.className}) - ${timeBadge} WIB`,
        "color: #10b981; font-weight: bold; font-size: 12px;",
      );
      showToast(
        `✅ ${result.data.name} - ${result.data.status} (${timeBadge} WIB)`,
        result.data.status === "Terlambat" ? "warning" : "success",
      );
    } else if (result.status === "warning") {
      console.warn(`⚠️ [DOUBLE-TAP] ${result.message}`);
      showToast(`⚠️ ${result.message}`, "warning");
    } else {
      console.error(`❌ [ERROR] ${result.message}`);
      showToast(`❌ ${result.message}`, "error");
    }

    window.dispatchEvent(
      new CustomEvent("attendance-updated", { detail: result }),
    );
    return result;
  };

  let schoolHolidays: Array<{
    id: string;
    startDate: string;
    endDate: string;
    label: string;
    isActive?: boolean;
  }> = [];

  function getTodayWib(): string {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  }

  async function loadSchoolHolidays() {
    try {
      const res = await fetch("/api/holidays?active=1", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.holidays)) {
        schoolHolidays = data.holidays;
        (window as any).__schoolHolidays = schoolHolidays;
        window.dispatchEvent(new CustomEvent("holidays-updated", { detail: schoolHolidays }));
      }
    } catch {}
  }
  loadSchoolHolidays();

  function getSimDayMode(): string {
    return localStorage.getItem("sim_day_mode") || "auto";
  }
  function getSchoolHolidayLabel(dateStr?: string): string | null {
    const target = dateStr || getTodayWib();
    const matched = schoolHolidays.find(
      (h) => h.isActive !== false && target >= h.startDate && target <= h.endDate,
    );
    if (matched) return matched.label;
    const isSun = new Date(target + "T12:00:00+07:00").getDay() === 0;
    return isSun ? "Hari Libur Sekolah (Akhir Pekan / Tidak Ada KBM)" : null;
  }
  function isSchoolHoliday(dateStr?: string): boolean {
    const mode = getSimDayMode();
    if (mode === "sunday") return true;
    if (mode === "weekday") return false;
    const target = dateStr || getTodayWib();
    if (
      schoolHolidays.some(
        (h) => h.isActive !== false && target >= h.startDate && target <= h.endDate,
      )
    )
      return true;
    return new Date(target + "T12:00:00+07:00").getDay() === 0;
  }
  (window as any).getSimDayMode = getSimDayMode;
  (window as any).isSchoolHoliday = isSchoolHoliday;
  (window as any).getSchoolHolidayLabel = getSchoolHolidayLabel;
  (window as any).reloadSchoolHolidays = loadSchoolHolidays;

  let eventSource: EventSource | null = null;
  let sseAlive = false;
  let pollingTimer: ReturnType<typeof setInterval> | null = null;
  let connectTimeout: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  let lastHeartbeat = 0;

  const realtimeRole = (
    document.body.dataset.sessionRole ||
    localStorage.getItem("auth_role") ||
    ""
  ).toLowerCase();
  const isStaffRealtime =
    document.body.dataset.sessionIsStaff === "true" ||
    realtimeRole === "admin" ||
    realtimeRole === "guru";
  const isRealtimeAllowed = isStaffRealtime || realtimeRole === "siswa";
  let realtimeCivitas: any = null;
  try {
    realtimeCivitas = JSON.parse(localStorage.getItem("auth_civitas") || "null");
  } catch {}

  const pollIntervalMs =
    (isStaffRealtime ? 45000 : 120000) + Math.floor(Math.random() * 5000);
  const sseRetryMs = isStaffRealtime ? 30000 : 60000;
  let lastFocusRefresh = 0;
  let sseDisabledByServer = false;

  function isRelevantRealtimeEvent(payload: any): boolean {
    if (isStaffRealtime || !payload) return true;
    const myId = (realtimeCivitas?.id || "").trim();
    const myRfid = (realtimeCivitas?.rfidUid || "").trim().toUpperCase();
    const myName = (realtimeCivitas?.name || "").trim().toLowerCase();

    if (
      (payload.type === "new_log" || payload.type === "bolos_penalized") &&
      payload.log
    ) {
      const logRfid = (payload.log.rfidUid || "").trim().toUpperCase();
      const logName = (payload.log.name || "").trim().toLowerCase();
      return Boolean((myRfid && logRfid === myRfid) || (myName && logName === myName));
    }
    if (payload.type === "points_deducted" || payload.type === "points_reset") {
      const evId = (payload.studentId || "").trim();
      const evRfid = (payload.rfidUid || "").trim().toUpperCase();
      return Boolean((myId && evId === myId) || (myRfid && evRfid === myRfid));
    }
    if (payload.type === "permission_updated" && payload.data) {
      const d = payload.data;
      const dRfid = (d.rfidUid || "").trim().toUpperCase();
      const dName = (d.name || "").trim().toLowerCase();
      return Boolean(
        (myId && d.studentId === myId) ||
          (myRfid && dRfid === myRfid) ||
          (myName && dName === myName),
      );
    }
    return true;
  }

  function startSmartPolling() {
    if (!isRealtimeAllowed || pollingTimer) return;
    pollingTimer = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        window.dispatchEvent(
          new CustomEvent("attendance-updated", {
            detail: { type: "poll" },
          }),
        );
      }
    }, pollIntervalMs);
    console.log(
      `%c🔄 [Realtime] Mode: Smart Polling (${Math.round(pollIntervalMs / 1000)}s)`,
      "background: #f59e0b; color: #000; font-weight: bold; padding: 4px 8px; border-radius: 6px;",
    );
  }

  function stopSmartPolling() {
    if (pollingTimer) {
      clearInterval(pollingTimer);
      pollingTimer = null;
    }
  }

  function connectSSE() {
    if (!isRealtimeAllowed) return;
    if (sseDisabledByServer) {
      startSmartPolling();
      return;
    }
    if (eventSource) {
      try {
        eventSource.close();
      } catch {}
      eventSource = null;
    }
    if (connectTimeout) clearTimeout(connectTimeout);
    if (reconnectTimeout) clearTimeout(reconnectTimeout);

    sseAlive = false;
    lastHeartbeat = 0;

    if (typeof window.EventSource === "undefined") {
      startSmartPolling();
      return;
    }

    try {
      eventSource = new EventSource("/api/attendance-stream");
    } catch {
      startSmartPolling();
      return;
    }

    connectTimeout = setTimeout(() => {
      if (!sseAlive) startSmartPolling();
    }, 4000);

    eventSource.addEventListener("serverless", () => {
      sseDisabledByServer = true;
      sseAlive = false;
      if (connectTimeout) clearTimeout(connectTimeout);
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      try {
        eventSource?.close();
      } catch {}
      eventSource = null;
      startSmartPolling();
    });

    eventSource.addEventListener("connected", () => {
      sseAlive = true;
      lastHeartbeat = Date.now();
      stopSmartPolling();
      console.log(
        "%c📡 [Realtime] Mode: SSE Terhubung",
        "background: #22c55e; color: #fff; font-weight: bold; padding: 4px 8px; border-radius: 6px;",
      );
    });

    eventSource.addEventListener("heartbeat", () => {
      if (!sseAlive) {
        sseAlive = true;
        stopSmartPolling();
        console.log(
          "%c📡 [Realtime] Mode: SSE (Instan)",
          "background: #22c55e; color: #fff; font-weight: bold; padding: 4px 8px; border-radius: 6px;",
        );
      }
      lastHeartbeat = Date.now();
    });

    eventSource.addEventListener("attendance", (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === "holidays_updated") {
          loadSchoolHolidays();
          return;
        }
        if (!isRelevantRealtimeEvent(payload)) return;
        window.dispatchEvent(
          new CustomEvent("attendance-updated", { detail: payload }),
        );

        if (isStaffRealtime) {
          if (payload.type === "new_log" && payload.log) {
            const log = payload.log;
            showToast(
              `📡 [Realtime] ${log.name} - ${log.status} (${log.time} WIB)`,
              log.status === "Terlambat" ? "warning" : "success",
            );
          } else if (payload.type === "reset") {
            showToast("🔄 [Realtime] Seluruh data presensi direset", "info");
          }
        }
      } catch (err) {
        console.error("SSE Parse Error:", err);
      }
    });

    eventSource.onerror = () => {
      try {
        eventSource?.close();
      } catch {}
      eventSource = null;
      sseAlive = false;
      if (document.visibilityState === "visible") startSmartPolling();
      if (sseDisabledByServer) return;
      reconnectTimeout = setTimeout(() => {
        if (document.visibilityState === "visible" && !sseDisabledByServer)
          connectSSE();
      }, sseRetryMs);
    };
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      const nowTs = Date.now();
      if (nowTs - lastFocusRefresh >= 5000) {
        lastFocusRefresh = nowTs;
        window.dispatchEvent(
          new CustomEvent("attendance-updated", {
            detail: { type: "focus" },
          }),
        );
      }
      if (isRealtimeAllowed && !sseAlive) {
        if (sseDisabledByServer) startSmartPolling();
        else connectSSE();
      }
    } else {
      stopSmartPolling();
    }
  });

  if (isRealtimeAllowed) {
    connectSSE();

    window.addEventListener("pagehide", () => {
      if (connectTimeout) clearTimeout(connectTimeout);
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      stopSmartPolling();
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
        eventSource = null;
      }
      sseAlive = false;
    });

    window.addEventListener("pageshow", (e) => {
      if (e.persisted && document.visibilityState === "visible" && !sseDisabledByServer) {
        connectSSE();
      }
    });

    setInterval(() => {
      if (document.visibilityState !== "visible" || sseDisabledByServer) return;
      if (sseAlive && lastHeartbeat && Date.now() - lastHeartbeat > 25000) {
        sseAlive = false;
        startSmartPolling();
        try {
          eventSource?.close();
        } catch {}
        eventSource = null;
        connectSSE();
      }
    }, 15000);
  }

  console.log(
    "%c📡 [SI-HADIR IoT Tester Ready - Hybrid Realtime]",
    "background: #2563eb; color: #fff; font-weight: bold; padding: 4px 8px; border-radius: 6px;",
  );
}

export function initPageReveal() {
  const pc = document.getElementById("page-content");
  if (!pc) return;
  Array.from(pc.children).forEach((el) => {
    if (
      !el.id?.includes("modal") &&
      !el.classList.contains("fixed") &&
      el.tagName !== "SCRIPT" &&
      el.tagName !== "STYLE"
    ) {
      el.classList.add("revealed");
    }
  });
}
