    import { REKAP_REPORT_TEMPLATE } from "../../config/rekapReportTemplate";
    import { generateRekapPdfFile } from "../../utils/rekapPdfGenerator";
    import { evaluateStudentSP, formatPointsWithSP } from "../../utils/attendanceLogic";
    import { renderRectStamp } from "../../utils/statusStamp";
    import { findCivitasByRef, renderDefaultAvatarHtml, resolveDefaultAvatar } from "../../utils/studentProfile";

export function initRekapitulasiPage() {
    let cachedLogs: any[] = [];
    let cachedTodayLogs: any[] = [];
    let hasFetchedTodayLogs = false;
    let cachedStudents: any[] = [];
    let cachedPermits: any[] = [];
    let cachedDeductions: any[] = [];
    let cachedSettings: any = null;
    let activeRekapUpdate: Promise<void> | null = null;
    let pendingRekapRefresh = false;
    let loadedArchiveFilter: string | null = null;
    let archiveFetchSeq = 0;
    let currentFilter: "today" | "week" | "month" | "all" = "today";
    let selectedClass: string = "all";
    let searchQuery: string = "";

    const filterTitles: Record<string, string> = {
      today: "Riwayat Presensi Hari Ini (Realtime Turso Cloud)",
      week: "Arsip Presensi 7 Hari Terakhir (Turso Cloud)",
      month: "Arsip Presensi 30 Hari Terakhir (Turso Cloud)",
      all: "Seluruh Riwayat & Arsip Presensi (Turso Cloud)",
    };

    // Sub-nav Tab Switcher untuk Sidebar Khusus Rekap
    function setupRekapSubnav() {
      const navBtns = document.querySelectorAll(".rekap-nav-btn");
      const sections = document.querySelectorAll(".rekap-section");
      const titleEl = document.getElementById("rekap-current-tab-title");
      const descEl = document.getElementById("rekap-current-tab-desc");

      function switchTab(targetId: string) {
        navBtns.forEach((btn) => {
          const b = btn as HTMLElement;
          const isTarget = b.dataset.target === targetId;
          const chev = b.querySelector(
            ".material-symbols-outlined:last-child",
          ) as HTMLElement | null;

          if (isTarget) {
            b.className =
              "rekap-nav-btn active w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] text-left cursor-pointer bg-blue-50 text-blue-700 border border-blue-200/80 shadow-2xs";
            const icon = b.querySelector(
              ".material-symbols-outlined:first-child",
            );
            if (icon)
              icon.className =
                "material-symbols-outlined text-[17px] text-blue-600";
            if (chev)
              chev.className =
                "material-symbols-outlined text-xs text-blue-600";

            if (titleEl && b.dataset.title)
              titleEl.textContent = b.dataset.title;
            if (descEl && b.dataset.desc) descEl.textContent = b.dataset.desc;
          } else {
            b.className =
              "rekap-nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] text-left cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent";
            const icon = b.querySelector(
              ".material-symbols-outlined:first-child",
            );
            if (icon)
              icon.className =
                "material-symbols-outlined text-[17px] text-slate-500";
            if (chev)
              chev.className =
                "material-symbols-outlined text-xs text-slate-400";
          }
        });

        document.querySelectorAll(".rekap-bottom-nav-btn").forEach((btn) => {
          const b = btn as HTMLElement;
          const isTarget = b.dataset.target === targetId;
          const box = b.querySelector(".bnav-icon-box") as HTMLElement | null;
          const label = b.querySelector(".bnav-label") as HTMLElement | null;
          const icon = box?.querySelector(
            ".material-symbols-outlined",
          ) as HTMLElement | null;

          if (isTarget) {
            if (box) {
              box.className =
                "bnav-icon-box w-11 h-7 rounded-full flex items-center justify-center transition-all duration-200 bg-blue-100 text-blue-700 shadow-2xs ease-[cubic-bezier(0.32,0.72,0,1)]";
            }
            if (icon) icon.classList.add("font-bold");
            if (label) {
              label.className =
                "bnav-label text-[10px] tracking-tight leading-tight transition-colors duration-200 whitespace-nowrap text-blue-700 font-bold mt-1";
            }
          } else {
            if (box) {
              box.className =
                "bnav-icon-box w-11 h-7 rounded-full flex items-center justify-center transition-all duration-200 text-slate-400 group-hover:text-slate-600 group-hover:bg-slate-100 ease-[cubic-bezier(0.32,0.72,0,1)]";
            }
            if (icon) icon.classList.remove("font-bold");
            if (label) {
              label.className =
                "bnav-label text-[10px] tracking-tight leading-tight transition-colors duration-200 whitespace-nowrap text-slate-500 font-medium group-hover:text-slate-700 mt-1";
            }
          }
        });

        sections.forEach((sec) => {
          if (sec.id === targetId) {
            sec.classList.remove("hidden");
            if (targetId === "sec-statistik") {
              if (
                trend7dData.length === 0 ||
                Date.now() - lastTrendFetchedAt > 30000
              ) {
                calculateTrendData(
                  hasFetchedTodayLogs ? cachedTodayLogs : undefined,
                );
              } else {
                renderTrendChartUI();
              }
            }
          } else {
            sec.classList.add("hidden");
          }
        });
      }

      navBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const targetId = (btn as HTMLElement).dataset.target;
          if (targetId) switchTab(targetId);
        });
      });

      // Bundaran dan tab HANYA berpindah saat tombol diklik (bukan saat digeser/slide)
      const rekapTabOrder = [
        "sec-statistik",
        "sec-dokumen",
        "sec-riwayat",
        "sec-otomatisasi",
        "sec-kelola-poin",
      ];
      let rekapIsSwiping = false;

      document.querySelectorAll(".rekap-bottom-nav-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          if (rekapIsSwiping) {
            e.preventDefault();
            return;
          }
          const targetId = (btn as HTMLElement).dataset.target;
          if (targetId) switchTab(targetId);
        });
      });

      // Swipe responsif pada bottom bar untuk ganti tab rekap
      const rekapNavEl = document.getElementById("rekap-bottom-nav");
      let rTouchStartX = 0;
      let rTouchStartY = 0;
      let rTouchStartTime = 0;

      rekapNavEl?.addEventListener(
        "touchstart",
        (e) => {
          rTouchStartX = e.touches[0].clientX;
          rTouchStartY = e.touches[0].clientY;
          rTouchStartTime = Date.now();
          rekapIsSwiping = false;
        },
        { passive: true },
      );

      rekapNavEl?.addEventListener(
        "touchmove",
        (e) => {
          const diffX = Math.abs(e.touches[0].clientX - rTouchStartX);
          const diffY = Math.abs(e.touches[0].clientY - rTouchStartY);
          if (diffX > 8 && diffX > diffY) {
            rekapIsSwiping = true;
          }
        },
        { passive: true },
      );

      rekapNavEl?.addEventListener(
        "touchend",
        (e) => {
          const diffX = rTouchStartX - e.changedTouches[0].clientX;
          const elapsed = Date.now() - rTouchStartTime;
          const isFlick = elapsed < 320 && Math.abs(diffX) > 16;
          const isDrag = Math.abs(diffX) > 28;

          if (isFlick || isDrag) {
            const activeSec = Array.from(sections).find(
              (s) => !s.classList.contains("hidden"),
            );
            const currentId = activeSec ? activeSec.id : "sec-statistik";
            const curIdx = rekapTabOrder.indexOf(currentId);
            if (diffX > 0 && curIdx < rekapTabOrder.length - 1) {
              switchTab(rekapTabOrder[curIdx + 1]);
            } else if (diffX < 0 && curIdx > 0) {
              switchTab(rekapTabOrder[curIdx - 1]);
            }
          }
          setTimeout(() => {
            rekapIsSwiping = false;
          }, 80);
        },
        { passive: true },
      );
    }

    let studentByRfid: Record<string, any> = {};
    let studentByName: Record<string, any> = {};

    function getStudentPoints(
      rfidUid?: string,
      studentId?: string,
      role?: string,
    ): number {
      if (role === "guru" || role === "admin") return 100;
      let totalDed = 0;
      const cleanRfid = (rfidUid || "").trim().toUpperCase();
      const cleanSid = (studentId || "").trim().toUpperCase();

      if (Array.isArray(cachedDeductions)) {
        cachedDeductions.forEach((d: any) => {
          const dRfid = (d.rfidUid || "").trim().toUpperCase();
          const dSid = (d.studentId || "").trim().toUpperCase();
          if (
            (cleanRfid && dRfid === cleanRfid) ||
            (cleanSid && dSid === cleanSid)
          ) {
            totalDed += Number(d.pointsDeducted) || 0;
          }
        });
      }
      return Math.max(0, 100 - totalDed);
    }

    function isHolidayRow(l: any): boolean {
      return (
        l?.status === "Libur" ||
        l?.role === "system" ||
        l?.rfidUid === "HOLIDAY"
      );
    }

    function escapeHtml(val: unknown): string {
      return String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

    function csvCell(val: unknown): string {
      let s = String(val ?? "");
      if (s !== "-" && /^[=+\-@\t\r]/.test(s)) {
        s = "'" + s;
      }
      return `"${s.replace(/"/g, '""')}"`;
    }

    function getPermitStatusLabel(p: any): string {
      if (p?.category === "sakit") return "Sakit";
      if (p?.category === "dispensasi") return "Dispensasi";
      return "Izin";
    }

    function getPermitTimeWib(p: any): string {
      if (!p?.approvedAt) return "07:00";
      try {
        const d = new Date(p.approvedAt);
        if (Number.isNaN(d.getTime())) return "07:00";
        return d.toLocaleTimeString("en-GB", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
        });
      } catch {
        return "07:00";
      }
    }

    async function parseMutationJson(
      res: Response,
      fallbackError: string,
    ): Promise<any> {
      const result = await res.json().catch(() => ({}));
      if (!res.ok || result?.status === "error") {
        throw new Error(
          result?.message || `HTTP ${res.status} ${fallbackError}`,
        );
      }
      return result;
    }

    function formatWibLongDate(date = new Date()): string {
      return date.toLocaleDateString("id-ID", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "Asia/Jakarta",
      });
    }

    function formatHolidayRowText(dateStr: string): string {
      const customLabel =
        typeof (window as any).getSchoolHolidayLabel === "function"
          ? (window as any).getSchoolHolidayLabel(dateStr)
          : null;
      const suffix = customLabel || "Hari Libur Sekolah (Akhir Pekan / Tidak Ada KBM)";
      try {
        const d = new Date(dateStr + "T12:00:00+07:00");
        const formatted = d.toLocaleDateString("id-ID", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "Asia/Jakarta",
        });
        return `${formatted} - ${suffix}`;
      } catch {
        return `${dateStr} - ${suffix}`;
      }
    }

    function getFilteredLogs(): any[] {
      let logs = [...cachedLogs];
      if (selectedClass !== "all") {
        if (selectedClass === "guru") {
          logs = logs.filter(
            (l: any) =>
              isHolidayRow(l) ||
              l.role === "guru" ||
              (l.className &&
                (l.className.toLowerCase().includes("guru") ||
                  l.className.toLowerCase().includes("kepala"))),
          );
        } else {
          logs = logs.filter(
            (l: any) => isHolidayRow(l) || l.className === selectedClass,
          );
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        logs = logs.filter((l: any) => {
          const name = (l.name || "").toLowerCase();
          const rfid = (l.rfidUid || "").toLowerCase();
          const cls = (l.className || "").toLowerCase();
          const dt = (l.date || "").toLowerCase();
          const st =
            (l.rfidUid && studentByRfid[l.rfidUid.trim().toUpperCase()]) ||
            (l.name && studentByName[l.name.trim().toLowerCase()]);
          const ident = (st?.identifier || "").toLowerCase();
          return (
            name.includes(q) ||
            rfid.includes(q) ||
            cls.includes(q) ||
            dt.includes(q) ||
            ident.includes(q)
          );
        });
      }
      return logs;
    }

    // 0ms Cache First: Render rekapitulasi instan dari cache lokal tanpa fetch ulang tren
    function loadCachedRekap() {
      try {
        const raw = localStorage.getItem("rekap_cache");
        if (raw) {
          const data = JSON.parse(raw);
          if (Array.isArray(data.students) && data.students.length > 0) {
            cachedStudents = data.students;
            cachedPermits = data.permits || [];
            cachedDeductions = data.deductions || [];
            cachedTodayLogs = Array.isArray(data.todayLogs)
              ? data.todayLogs
              : [];
            renderRekapFromData(cachedTodayLogs, {
              skipTrend: true,
              reuseArchiveLogs: true,
            });
          }
        }
      } catch (e) {}
    }

    function refreshFilteredView(refetchArchive = false) {
      if (hasFetchedTodayLogs || cachedStudents.length > 0) {
        return renderRekapFromData(cachedTodayLogs, {
          skipTrend: true,
          reuseArchiveLogs: !refetchArchive,
        });
      }
      return updateRekapStats();
    }

    async function updateRekapStats() {
      if (activeRekapUpdate) {
        pendingRekapRefresh = true;
        return activeRekapUpdate;
      }

      activeRekapUpdate = (async () => {
        do {
          pendingRekapRefresh = false;
          try {
            const ts = Date.now();
            const [sRes, pRes, ptRes, lRes, setRes] = await Promise.all([
              fetch("/api/students?t=" + ts),
              fetch("/api/permissions?t=" + ts),
              fetch("/api/points?t=" + ts),
              fetch("/api/attendance?t=" + ts),
              fetch("/api/settings?t=" + ts),
            ]);
            const sData = sRes.ok ? await sRes.json().catch(() => null) : null;
            const pData = pRes.ok ? await pRes.json().catch(() => null) : null;
            const ptData = ptRes.ok
              ? await ptRes.json().catch(() => null)
              : null;
            const lData = lRes.ok ? await lRes.json().catch(() => null) : null;
            if (setRes.ok) {
              cachedSettings = await setRes.json().catch(() => cachedSettings);
            }

            if (Array.isArray(sData)) cachedStudents = sData;
            if (Array.isArray(pData)) cachedPermits = pData;
            if (Array.isArray(ptData)) cachedDeductions = ptData;
            if (Array.isArray(lData)) {
              cachedTodayLogs = lData;
              hasFetchedTodayLogs = true;
            }
            const todayLogs = Array.isArray(lData) ? lData : cachedTodayLogs;

            if (Array.isArray(sData) && Array.isArray(lData)) {
              try {
                localStorage.setItem(
                  "rekap_cache",
                  JSON.stringify({
                    students: cachedStudents,
                    permits: cachedPermits,
                    deductions: cachedDeductions,
                    todayLogs,
                  }),
                );
              } catch (e) {}
            }

            await renderRekapFromData(todayLogs);
          } catch (e) {
            console.error(e);
          }
        } while (pendingRekapRefresh);
      })().finally(() => {
        activeRekapUpdate = null;
      });

      return activeRekapUpdate;
    }

    async function renderRekapFromData(
      todayLogs: any[],
      opts: { skipTrend?: boolean; reuseArchiveLogs?: boolean } = {},
    ) {
      try {
        // Bangun kamus student berdasarkan RFID dan Nama untuk lookup cepat & filter NISN
        studentByRfid = {};
        studentByName = {};
        cachedStudents.forEach((s: any) => {
          if (s.rfidUid) studentByRfid[s.rfidUid.trim().toUpperCase()] = s;
          if (s.name) studentByName[s.name.trim().toLowerCase()] = s;
        });

        if (!opts.skipTrend) {
          calculateTrendData(todayLogs);
        }
        renderPointManagementLists();

        // Fetch logs according to active filter for Riwayat & Dokumen
        if (currentFilter === "today") {
          cachedLogs = [...todayLogs];
        } else if (
          !opts.reuseArchiveLogs ||
          loadedArchiveFilter !== currentFilter
        ) {
          const reqFilter = currentFilter;
          const seq = ++archiveFetchSeq;
          const aRes = await fetch(
            `/api/attendance/archive?filter=${reqFilter}&t=${Date.now()}`,
          );
          const aData = aRes.ok ? await aRes.json().catch(() => null) : null;
          if (seq !== archiveFetchSeq || currentFilter !== reqFilter) return;
          cachedLogs = Array.isArray(aData) ? aData : [];
          loadedArchiveFilter = reqFilter;
        }

        const displayLogs = getFilteredLogs();

        // Tanggal Hari Ini Standar WIB (Asia/Jakarta)
        const todayStr = new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Jakarta",
        });
        const approvedPermits = cachedPermits.filter(
          (p: any) =>
            p.status === "Disetujui" &&
            p.startDate <= todayStr &&
            (p.endDate || p.startDate) >= todayStr,
        );
        const permitStudentIds = new Set(
          approvedPermits.map((p: any) => p.studentId),
        );

        const isHol =
          typeof (window as any).isSchoolHoliday === "function"
            ? (window as any).isSchoolHoliday()
            : new Date().getDay() === 0;

        // Jika hari ini hari libur, tampilkan 1 baris penanda Libur di Riwayat & Log (Hari Ini)
        if (
          currentFilter === "today" &&
          isHol &&
          !displayLogs.some((l: any) => isHolidayRow(l) && l.date === todayStr)
        ) {
          displayLogs.unshift({
            id: `ATT-LIBUR-${todayStr}`,
            rfidUid: "HOLIDAY",
            name: formatHolidayRowText(todayStr),
            className: "Hari Libur",
            role: "system",
            date: todayStr,
            time: "-",
            type: "masuk",
            status: "Libur",
          });
        }
        const wibParts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).formatToParts(new Date());
        const getWib = (t: string) =>
          parseInt(wibParts.find((p) => p.type === t)?.value || "0", 10);
        const curMinutes = getWib("hour") * 60 + getWib("minute");
        const [toleransiH, toleransiM] = (
          cachedSettings?.jamToleransi || "07:40"
        )
          .split(":")
          .map(Number);
        const [tutupH, tutupM] = (cachedSettings?.jamTutupPulang || "15:00")
          .split(":")
          .map(Number);
        const isMorningClosed = curMinutes > toleransiH * 60 + toleransiM;
        const afternoonClosed = curMinutes >= tutupH * 60 + tutupM;

        // Siswa dan log harian (khusus siswa aktif, kecualikan alumni)
        const siswaList = cachedStudents.filter(
          (s: any) =>
            s.role === "siswa" &&
            !s.className?.toLowerCase().includes("alumni") &&
            !s.className?.toLowerCase().includes("lulus"),
        );
        const logMap = new Map<string, any[]>();
        todayLogs.forEach((l: any) => {
          const key = (l.rfidUid || l.name || "").trim().toUpperCase();
          if (!logMap.has(key)) logMap.set(key, []);
          logMap.get(key)!.push(l);
        });

        let siswaHadirTepat = 0;
        let siswaTerlambat = 0;
        let siswaBolos = 0;
        let siswaAlpa = 0;
        let siswaBelum = 0;
        const activeSiswaIds = new Set(siswaList.map((s: any) => s.id));
        const activePermitIds = new Set(
          approvedPermits
            .filter((p: any) => activeSiswaIds.has(p.studentId))
            .map((p: any) => p.studentId),
        );
        let siswaIzin = isHol ? 0 : activePermitIds.size;

        if (isHol) {
          siswaBelum = siswaList.length;
        } else {
          siswaList.forEach((s: any) => {
            const keyRfid = (s.rfidUid || "").trim().toUpperCase();
            const keyName = (s.name || "").trim().toUpperCase();
            const sLogs =
              (keyRfid ? logMap.get(keyRfid) : null) ||
              (keyName ? logMap.get(keyName) : null) ||
              [];
            const masukLog = sLogs.find((l: any) => l.type === "masuk");
            const pulangLog = sLogs.find((l: any) => l.type === "pulang");
            const hasPermit = permitStudentIds.has(s.id);

            if (hasPermit) {
              // Izin sudah dihitung dari approvedPermits
            } else if (masukLog) {
              if (masukLog.status === "Alpa") {
                siswaAlpa++;
              } else if (pulangLog) {
                if (pulangLog.status === "Bolos") siswaBolos++;
                else if (masukLog.status === "Terlambat") siswaTerlambat++;
                else siswaHadirTepat++;
              } else if (afternoonClosed || masukLog.status === "Bolos") {
                siswaBolos++;
              } else {
                if (masukLog.status === "Terlambat") siswaTerlambat++;
                else siswaHadirTepat++;
              }
            } else if (pulangLog) {
              if (pulangLog.status === "Alpa") siswaAlpa++;
              else if (pulangLog.status === "Bolos") siswaBolos++;
              else siswaHadirTepat++;
            } else {
              if (isMorningClosed) {
                siswaAlpa++;
              } else {
                siswaBelum++;
              }
            }
          });
        }

        // Guru Hadir (guru tap 1x sehari di sesi masuk atau siang)
        const guruLogs = todayLogs.filter((l: any) => l.role === "guru");
        const guruHadirUids = new Set(
          guruLogs.map((l: any) => (l.rfidUid || "").trim().toUpperCase()),
        );
        const guruHadirCount = isHol ? 0 : guruHadirUids.size;

        const hadir = siswaHadirTepat + guruHadirCount;
        const terlambat = siswaTerlambat;
        const bolos = siswaBolos;
        const izin = siswaIzin;
        const alpa = siswaAlpa;
        const belum = siswaBelum;

        const el = (id: string) => document.getElementById(id);
        const set = (id: string, v: string) => {
          const e = el(id);
          if (e) e.textContent = v;
        };

        // Bind 6 Kartu Metrik Menu 1
        set("rekap-hadir", String(hadir));
        set("rekap-terlambat", String(terlambat));
        set("rekap-bolos", String(bolos));
        set("rekap-izin", String(izin));
        set("rekap-alpa", String(alpa));
        set(
          "rekap-belum",
          isHol ? `${siswaList.length} (Libur)` : String(belum),
        );
        set("rekap-stat-total-badge", `${todayLogs.length} Data Tercatat`);

        // Bind Metrik di Menu 3 (Riwayat Log) - kecualikan baris penanda Libur dari hitungan
        const realDisplayLogs = displayLogs.filter((l: any) => !isHolidayRow(l));
        const targetHadirRole = selectedClass === "guru" ? "guru" : "siswa";
        const uniqueFilteredHadir = new Set(
          realDisplayLogs
            .filter(
              (l: any) =>
                (l.role || "siswa") === targetHadirRole &&
                (l.status === "Hadir" || l.status === "Terlambat"),
            )
            .map((l: any) =>
              (l.rfidUid || l.name || "").trim().toUpperCase(),
            )
            .filter(Boolean),
        );
        set("rekap-log-count", `${realDisplayLogs.length} Data`);
        set("log-stat-count", `${realDisplayLogs.length} Data`);
        set(
          "log-stat-hadir",
          `${uniqueFilteredHadir.size} ${selectedClass === "guru" ? "Guru" : "Siswa"}`,
        );

        // Update 3 Bar Kehadiran per Jurusan & Guru Hari Ini
        const absenUids = new Set(
          todayLogs
            .filter(
              (l: any) =>
                l.status === "Hadir" ||
                l.status === "Terlambat" ||
                l.status === "Pulang",
            )
            .map((l: any) => (l.rfidUid || "").trim().toUpperCase()),
        );
        const matchesStudentDept = (s: any, dept: "akl" | "rpl") => {
          const cat = (s.category || "").toLowerCase();
          const cls = (s.className || "").toUpperCase();
          return cat === dept || cls.includes(dept.toUpperCase());
        };
        const aklTotal = cachedStudents.filter(
          (s: any) =>
            s.role !== "guru" &&
            s.role !== "admin" &&
            matchesStudentDept(s, "akl") &&
            !s.className?.toLowerCase().includes("alumni") &&
            !s.className?.toLowerCase().includes("lulus"),
        );
        const aklHadir = aklTotal.filter((s: any) =>
          absenUids.has((s.rfidUid || "").trim().toUpperCase()),
        );
        const aklPct = aklTotal.length
          ? Math.round((aklHadir.length / aklTotal.length) * 100)
          : 0;
        set("jurusan-akl-ratio", `${aklHadir.length}/${aklTotal.length} Siswa`);
        set("jurusan-akl-pct", `${aklPct}%`);
        const aklBar = el("jurusan-akl-bar");
        if (aklBar) aklBar.style.width = `${aklPct}%`;

        const rplTotal = cachedStudents.filter(
          (s: any) =>
            s.role !== "guru" &&
            s.role !== "admin" &&
            matchesStudentDept(s, "rpl") &&
            !s.className?.toLowerCase().includes("alumni") &&
            !s.className?.toLowerCase().includes("lulus"),
        );
        const rplHadir = rplTotal.filter((s: any) =>
          absenUids.has((s.rfidUid || "").trim().toUpperCase()),
        );
        const rplPct = rplTotal.length
          ? Math.round((rplHadir.length / rplTotal.length) * 100)
          : 0;
        set("jurusan-rpl-ratio", `${rplHadir.length}/${rplTotal.length} Siswa`);
        set("jurusan-rpl-pct", `${rplPct}%`);
        const rplBar = el("jurusan-rpl-bar");
        if (rplBar) rplBar.style.width = `${rplPct}%`;

        const guruTotal = cachedStudents.filter((s: any) => s.role === "guru");
        const guruHadir = guruTotal.filter((s: any) =>
          absenUids.has((s.rfidUid || "").trim().toUpperCase()),
        );
        const guruPct = guruTotal.length
          ? Math.round((guruHadir.length / guruTotal.length) * 100)
          : 0;
        set(
          "jurusan-guru-ratio",
          `${guruHadir.length}/${guruTotal.length} Guru`,
        );
        set("jurusan-guru-pct", `${guruPct}%`);
        const guruBar = el("jurusan-guru-bar");
        if (guruBar) guruBar.style.width = `${guruPct}%`;

        // Update KPI Summary Bar
        const totalCivitas =
          aklTotal.length + rplTotal.length + guruTotal.length;
        const totalHadirCivitas =
          aklHadir.length + rplHadir.length + guruHadir.length;
        const totalPctCivitas = totalCivitas
          ? Math.round((totalHadirCivitas / totalCivitas) * 100)
          : 0;
        set("jurusan-summary-pct", `${totalPctCivitas}%`);
        set(
          "jurusan-summary-ratio",
          `${totalHadirCivitas}/${totalCivitas} Civitas`,
        );

        const isTargetMet = totalPctCivitas >= 90;
        const targetBadge = el("jurusan-summary-target-badge");
        if (targetBadge) {
          targetBadge.textContent = isTargetMet
            ? "Optimal (≥90%)"
            : "Di Bawah Target";
          targetBadge.className = isTargetMet
            ? "text-[11px] font-mono font-semibold text-emerald-700"
            : "text-[11px] font-mono font-semibold text-amber-700";
        }

        const aklStatusEl = el("jurusan-akl-status");
        if (aklStatusEl) {
          aklStatusEl.textContent =
            aklPct >= 90 ? "Memenuhi Target" : "Perlu Perhatian";
          aklStatusEl.className =
            aklPct >= 90
              ? "text-[11px] font-mono font-semibold text-emerald-700"
              : "text-[11px] font-mono font-semibold text-amber-700";
        }

        const rplStatusEl = el("jurusan-rpl-status");
        if (rplStatusEl) {
          rplStatusEl.textContent =
            rplPct >= 90 ? "Memenuhi Target" : "Perlu Perhatian";
          rplStatusEl.className =
            rplPct >= 90
              ? "text-[11px] font-mono font-semibold text-emerald-700"
              : "text-[11px] font-mono font-semibold text-amber-700";
        }

        const guruStatusEl = el("jurusan-guru-status");
        if (guruStatusEl) {
          guruStatusEl.textContent =
            guruPct >= 90 ? "Memenuhi Target" : "Perlu Perhatian";
          guruStatusEl.className =
            guruPct >= 90
              ? "text-[11px] font-mono font-semibold text-emerald-700"
              : "text-[11px] font-mono font-semibold text-amber-700";
        }

        let bestJurusan = "Belum Ada Kehadiran";
        if (aklPct > 0 || rplPct > 0 || guruPct > 0) {
          if (aklPct >= rplPct && aklPct >= guruPct)
            bestJurusan = "🏆 AKL Terdepan (" + aklPct + "%)";
          else if (rplPct >= aklPct && rplPct >= guruPct)
            bestJurusan = "🏆 RPL Terdepan (" + rplPct + "%)";
          else bestJurusan = "🏆 Dewan Guru Terdepan (" + guruPct + "%)";
        }
        set("jurusan-top-badge", bestJurusan);

        // Update Feed 5 Tap Kartu Terbaru (Langsung Ambil 5 Tap Paling Baru)
        const recentTapsEl = el("rekap-recent-taps");
        if (recentTapsEl) {
          const recentLogs = [...todayLogs].reverse().slice(0, 5);
          if (!recentLogs.length) {
            recentTapsEl.innerHTML =
              '<div class="py-6 text-center text-slate-400 text-xs font-medium">Belum ada tap kartu RFID hari ini.</div>';
          } else {
            recentTapsEl.innerHTML = recentLogs
              .map((t: any) => {
                const matchedTap = findCivitasByRef(
                  { rfidUid: t.rfidUid, studentId: t.studentId, name: t.name },
                  cachedStudents,
                );
                return `
                <div class="flex items-center justify-between p-2 rounded-lg bg-slate-50/70 hover:bg-slate-100/70 border border-slate-200/60 transition-colors gap-2">
                  <div class="flex items-center gap-2.5 min-w-0">
                    ${renderDefaultAvatarHtml(t.name, matchedTap?.gender || t.gender, "w-7 h-7 rounded-md")}
                    <div class="min-w-0">
                      <p class="font-semibold text-slate-900 text-xs truncate leading-tight">${escapeHtml(t.name)}</p>
                      <p class="text-[10px] text-slate-400 font-mono truncate mt-0.5">${escapeHtml(t.className)} • ${escapeHtml(t.time ? t.time.slice(0, 5) : "-")} WIB</p>
                    </div>
                  </div>
                  <div class="shrink-0">
                    ${renderRectStamp(t.status || "Hadir", t.status)}
                  </div>
                </div>
              `;
              })
              .join("");
          }
        }

        // Filter Izin berdasarkan rombel aktif
        const filteredPermits =
          selectedClass === "all"
            ? approvedPermits
            : selectedClass === "guru"
              ? []
              : approvedPermits.filter(
                  (p: any) => p.className === selectedClass,
                );

        // Update Print Header & Stat
        const targetLabel =
          selectedClass === "all"
            ? "SASARAN: SEMUA ROMBEL & DEWAN GURU"
            : selectedClass === "guru"
              ? "SASARAN: DEWAN GURU & STAF"
              : `SASARAN: ROMBEL KELAS ${selectedClass.toUpperCase()}`;
        set("print-doc-target", targetLabel);
        set("print-stat-hadir", String(hadir));
        set("print-stat-terlambat", String(terlambat));
        set("print-stat-bolos", String(bolos));
        set("print-stat-izin", String(filteredPermits.length));

        // Ambil Data Pejabat Pengesah Dinamis dari Database Civitas
        const kepsekCivitas = cachedStudents.find(
          (s: any) =>
            s.tag === "kepsek" ||
            (s.className &&
              s.className.toLowerCase().includes("kepala sekolah")),
        );
        const wakaCivitas = cachedStudents.find(
          (s: any) =>
            s.tag === "waka" ||
            (s.className &&
              (s.className.toLowerCase().includes("kesiswaan") ||
                s.className.toLowerCase().includes("waka"))),
        );

        const kepsekName = kepsekCivitas?.name || "(Kepala Sekolah Belum Diatur)";
        const kepsekNipRaw = kepsekCivitas?.identifier || "-";
        const kepsekNip = kepsekNipRaw.startsWith("NIP")
          ? kepsekNipRaw
          : kepsekNipRaw !== "-"
            ? `NIP. ${kepsekNipRaw}`
            : "-";

        const wakaName = wakaCivitas?.name || "Waka Kesiswaan";
        const wakaNipRaw = wakaCivitas?.identifier || "-";
        const wakaNip = wakaNipRaw.startsWith("NIP")
          ? wakaNipRaw
          : wakaNipRaw !== "-"
            ? `NIP. ${wakaNipRaw}`
            : "-";

        // Pasang ke Layar Pratinjau Pejabat Menu 2
        set("screen-kepsek-name", kepsekName);
        set("screen-kepsek-nip", `Kepala Sekolah • ${kepsekNip}`);
        set("screen-waka-name", wakaName);
        set("screen-waka-nip", `Waka Kesiswaan • ${wakaNip}`);

        // Pasang ke Lembar Cetak Dokumen Resmi
        set("print-kepsek-name", kepsekName);
        set("print-kepsek-nip", kepsekNip);
        set("print-waka-name", wakaName);
        set("print-waka-nip", wakaNip);

        const tbody = el("rekap-log-body");
        if (tbody) {
          if (!displayLogs.length) {
            tbody.innerHTML = `
            <tr>
              <td colspan="6" class="py-14 text-center">
                <div class="max-w-xs mx-auto flex flex-col items-center justify-center space-y-2">
                  <div class="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 mb-1">
                    <span class="material-symbols-outlined text-2xl">history_toggle_off</span>
                  </div>
                  <p class="text-sm font-bold text-slate-800">Belum Ada Riwayat</p>
                  <p class="text-xs text-slate-400 leading-relaxed">belum ada history terbaru nih</p>
                  <div class="flex items-center gap-2 mt-2">
                    <button type="button" onclick="document.querySelector('[data-target=\'sec-otomatisasi\']')?.click()" class="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs border border-blue-200 inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer">
                      <span class="material-symbols-outlined text-sm">tune</span>
                      <span>Pusat Otomatisasi</span>
                    </button>
                    <a href="/" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200 inline-flex items-center gap-1.5 transition">
                      <span class="material-symbols-outlined text-sm">contactless</span>
                      <span>Beranda Tap</span>
                    </a>
                  </div>
                </div>
              </td>
            </tr>
          `;
          } else {
            tbody.innerHTML = displayLogs
          .map((l: any) => {
            if (isHolidayRow(l)) {
              return `<tr class="bg-sky-50/70 border-b border-sky-200/70 last:border-b-0">
                <td colspan="6" class="py-3 px-4">
                  <div class="flex items-center justify-between gap-3 flex-wrap">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <div class="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
                        <span class="material-symbols-outlined text-base">event_busy</span>
                      </div>
                      <div class="min-w-0">
                        <p class="font-semibold text-sky-950 text-xs">${escapeHtml(l.name)}</p>
                        <p class="font-mono text-[10px] text-sky-700">${escapeHtml(l.date)} • Libur Akhir Pekan (Tidak Ada KBM)</p>
                      </div>
                    </div>
                    ${renderRectStamp("LIBUR", "libur")}
                  </div>
                </td>
              </tr>`;
            }

            const st =
              (l.rfidUid && studentByRfid[l.rfidUid.trim().toUpperCase()]) ||
              (l.name && studentByName[l.name.trim().toLowerCase()]);
            const nisn =
              st?.identifier || (l.role === "guru" ? "NIP Guru" : "NISN. -");
            const pts = getStudentPoints(l.rfidUid, st?.id, l.role);

            const badgeText = l.status ? l.status.toUpperCase() : "HADIR";

            let pointBadge = `<span class="font-mono font-semibold text-emerald-700 text-[11px]">${pts} Poin</span>`;
            if (l.role === "guru") {
              pointBadge = `<span class="text-slate-600 font-medium text-[11px]">Pendidik</span>`;
            } else if (pts === 0) {
              pointBadge = `<span class="font-mono font-bold text-rose-700 text-[11px]">0 Poin</span>`;
            } else if (pts < 75) {
              pointBadge = `<span class="font-mono font-semibold text-rose-700 text-[11px]">${pts} Poin</span>`;
            } else if (pts < 100) {
              pointBadge = `<span class="font-mono font-semibold text-amber-700 text-[11px]">${pts} Poin</span>`;
            }

            return `<tr class="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-b-0">
            <td class="py-2.5 px-4">
              <div class="flex items-center gap-2.5">
                ${renderDefaultAvatarHtml(l.name, st?.gender || l.gender, "w-7 h-7 rounded-lg")}
                <div class="min-w-0">
                  <p class="font-semibold text-slate-900 text-xs truncate">${escapeHtml(l.name)}</p>
                  <p class="font-mono text-[10px] text-slate-400 truncate">${escapeHtml(nisn)}</p>
                </div>
              </div>
            </td>
            <td class="py-2.5 px-3">
              <span class="text-slate-700 font-mono text-[11px] font-semibold">${escapeHtml(l.className || "-")}</span>
            </td>
            <td class="py-2.5 px-3 font-mono text-slate-500 text-xs">${escapeHtml(l.date)}</td>
            <td class="py-2.5 px-3">
              <span class="capitalize font-medium text-slate-800 text-xs">${escapeHtml(l.type)}</span>
              <span class="text-slate-400 text-[11px] font-mono">(${escapeHtml(l.time ? l.time.slice(0, 5) : "-")})</span>
            </td>
            <td class="py-2.5 px-3">
              ${renderRectStamp(badgeText, l.status || "hadir")}
            </td>
            <td class="py-2.5 px-3">${pointBadge}</td>
          </tr>`;
          })
              .join("");
          }
        }
      } catch (e) {
        console.error(e);
      }
    }

    // 1. Ekspor CSV / Excel Terfilter
    function downloadExcelCSV() {
      const logs = getFilteredLogs();
      const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta",
      });
      const studentByRfid: Record<string, any> = {};
      const studentByName: Record<string, any> = {};
      cachedStudents.forEach((s: any) => {
        if (s.rfidUid) studentByRfid[s.rfidUid.trim().toUpperCase()] = s;
        if (s.name) studentByName[s.name.trim().toLowerCase()] = s;
      });

      let exportItems: any[] = [...logs];
      if (currentFilter === "today") {
        const approvedPermits = cachedPermits.filter(
          (p: any) =>
            p.status === "Disetujui" &&
            p.startDate <= today &&
            (p.endDate || p.startDate) >= today,
        );
        const qSearch = (searchQuery || "").trim().toLowerCase();
        approvedPermits.forEach((p: any) => {
          let matchClass = true;
          if (selectedClass !== "all") {
            matchClass =
              selectedClass === "guru" ? false : p.className === selectedClass;
          }
          const matchSearch =
            !qSearch ||
            (p.name || "").toLowerCase().includes(qSearch) ||
            (p.className || "").toLowerCase().includes(qSearch);
          if (
            matchClass &&
            matchSearch &&
            !exportItems.some(
              (l: any) =>
                !isHolidayRow(l) &&
                l.status !== "Alpa" &&
                l.status !== "Bolos" &&
                (l.name || "").trim().toLowerCase() ===
                  (p.name || "").trim().toLowerCase(),
            )
          ) {
            exportItems.push({
              name: p.name,
              className: p.className,
              role: "siswa",
              rfidUid: "-",
              date: today,
              type: "izin",
              time: getPermitTimeWib(p),
              status: getPermitStatusLabel(p),
            });
          }
        });
      }

      if (!exportItems.length) {
        alert("Belum ada data presensi pada rombel/filter ini untuk diekspor.");
        return;
      }

      let csv =
        "No,NISN/NIP,Nama Siswa,Kelas / Rombel,Peran,Sisa Poin Disiplin,Tanggal,Sesi Presensi,Waktu Presensi,Status Kehadiran,Nomor RFID\r\n";
      let rowNum = 0;
      exportItems.forEach((l) => {
        if (isHolidayRow(l)) {
          csv +=
            [
              csvCell("-"),
              csvCell("-"),
              csvCell(l.name),
              csvCell("Hari Libur"),
              csvCell("system"),
              csvCell("-"),
              csvCell(l.date),
              csvCell("libur"),
              csvCell("-"),
              csvCell("Libur"),
              csvCell("HOLIDAY"),
            ].join(",") + "\r\n";
          return;
        }
        const st =
          (l.rfidUid && studentByRfid[l.rfidUid.trim().toUpperCase()]) ||
          (l.name && studentByName[l.name.trim().toLowerCase()]);
        const nisn = st?.identifier || (l.role === "guru" ? "NIP" : "NISN");
        const pts = getStudentPoints(l.rfidUid, st?.id, l.role);
        csv +=
          [
            csvCell(++rowNum),
            csvCell(nisn),
            csvCell(l.name),
            csvCell(l.className),
            csvCell(l.role),
            csvCell(l.role === "guru" ? "Pendidik" : `${pts} Poin`),
            csvCell(l.date),
            csvCell(l.type),
            csvCell(l.time && l.time !== "-" ? `${l.time} WIB` : "-"),
            csvCell(l.status),
            csvCell(l.rfidUid || "-"),
          ].join(",") + "\r\n";
      });

      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const classSlug =
        selectedClass === "all"
          ? "Semua_Rombel"
          : selectedClass.replace(/\s+/g, "_");
      a.download = `Rekap_Presensi_SMK_Maarif_${classSlug}_${currentFilter}_${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    // === 2. GENERATOR DOKUMEN RESMI (STEP-BY-STEP & UNDUH PDF) ===
    let genDept: "all" | "akl" | "rpl" | "guru" = "all";
    let genClass: string = "all";
    let genTime: "today" | "week" | "month" | "all" = "today";

    const classOptionsByDept: Record<
      string,
      { label: string; value: string }[]
    > = {
      all: [
        { label: "Semua Kelas & Seluruh Siswa", value: "all" },
        { label: "X RPL", value: "X RPL" },
        { label: "XI RPL", value: "XI RPL" },
        { label: "XII RPL", value: "XII RPL" },
        { label: "X AKL", value: "X AKL" },
        { label: "XI AKL", value: "XI AKL" },
        { label: "XII AKL", value: "XII AKL" },
        { label: "Belum Pilih Kelas", value: "__unassigned__" },
        { label: "Alumni (Lulus)", value: "Alumni (Lulus)" },
        { label: "Dewan Guru & Staf", value: "guru" },
      ],
      rpl: [
        { label: "Semua Kelas RPL (X, XI, XII)", value: "all" },
        { label: "X RPL", value: "X RPL" },
        { label: "XI RPL", value: "XI RPL" },
        { label: "XII RPL", value: "XII RPL" },
        { label: "RPL (Belum Pilih Kelas)", value: "__unassigned__" },
      ],
      akl: [
        { label: "Semua Kelas AKL (X, XI, XII)", value: "all" },
        { label: "X AKL", value: "X AKL" },
        { label: "XI AKL", value: "XI AKL" },
        { label: "XII AKL", value: "XII AKL" },
        { label: "AKL (Belum Pilih Kelas)", value: "__unassigned__" },
      ],
      guru: [{ label: "Seluruh Dewan Guru & Staf Pengajar", value: "guru" }],
    };

    function renderCustomClassOptions() {
      const menu = document.getElementById("custom-class-menu");
      const label = document.getElementById("custom-class-label");
      if (!menu) return;

      const opts = classOptionsByDept[genDept] || classOptionsByDept.all;
      const currentOpt = opts.find((o) => o.value === genClass) || opts[0];
      if (label && currentOpt) {
        label.textContent = currentOpt.label;
      }

      menu.innerHTML = opts
        .map((opt) => {
          const isSelected = opt.value === genClass;
          return `
          <button
            type="button"
            class="custom-class-item w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
              isSelected
                ? "font-semibold text-blue-700 bg-blue-50/70"
                : "text-slate-700 hover:bg-slate-50 font-medium"
            }"
            data-value="${opt.value}"
          >
            <span class="truncate">${opt.label}</span>
            ${isSelected ? '<span class="material-symbols-outlined text-sm text-blue-600">check</span>' : ""}
          </button>
        `;
        })
        .join("");

      menu.querySelectorAll(".custom-class-item").forEach((item) => {
        item.addEventListener("click", (e) => {
          const val =
            (e.currentTarget as HTMLElement).getAttribute("data-value") ||
            "all";
          genClass = val;
          const select = document.getElementById(
            "gen-class-select",
          ) as HTMLSelectElement | null;
          if (select) {
            select.value = val;
            select.dispatchEvent(new Event("change"));
          }
          renderCustomClassOptions();
          closeCustomClassMenu();
        });
      });
    }

    function toggleCustomClassMenu() {
      const menu = document.getElementById("custom-class-menu");
      const chevron = document.getElementById("custom-class-chevron");
      if (!menu) return;
      const isOpen = !menu.classList.contains("hidden");
      if (isOpen) {
        closeCustomClassMenu();
      } else {
        menu.classList.remove("hidden");
        chevron?.classList.add("rotate-180");
      }
    }

    function closeCustomClassMenu() {
      const menu = document.getElementById("custom-class-menu");
      const chevron = document.getElementById("custom-class-chevron");
      if (menu && !menu.classList.contains("hidden")) {
        menu.classList.add("hidden");
        chevron?.classList.remove("rotate-180");
      }
    }

    function updateGeneratorClasses() {
      const select = document.getElementById(
        "gen-class-select",
      ) as HTMLSelectElement | null;
      if (!select) return;
      const opts = classOptionsByDept[genDept] || classOptionsByDept.all;
      select.innerHTML = opts
        .map((o) => `<option value="${o.value}">${o.label}</option>`)
        .join("");
      genClass = select.value || "all";
      renderCustomClassOptions();
    }

    const filterRombelOptions = [
      { value: "all", label: "Semua Rombel & Guru" },
      { value: "X RPL", label: "X RPL" },
      { value: "XI RPL", label: "XI RPL" },
      { value: "XII RPL", label: "XII RPL" },
      { value: "X AKL", label: "X AKL" },
      { value: "XI AKL", label: "XI AKL" },
      { value: "XII AKL", label: "XII AKL" },
      { value: "guru", label: "Dewan Guru & Staf" },
    ];

    function renderFilterRombelOptions() {
      const menu = document.getElementById("custom-filter-rombel-menu");
      const label = document.getElementById("custom-filter-rombel-label");
      if (!menu) return;

      const current =
        filterRombelOptions.find((o) => o.value === selectedClass) ||
        filterRombelOptions[0];
      if (label && current) {
        label.textContent = current.label;
      }

      menu.innerHTML = filterRombelOptions
        .map((opt) => {
          const isSelected = opt.value === selectedClass;
          return `
          <button
            type="button"
            class="custom-filter-rombel-item w-full px-3 py-1.5 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
              isSelected
                ? "font-semibold text-blue-700 bg-blue-50/70"
                : "text-slate-700 hover:bg-slate-50 font-medium"
            }"
            data-value="${opt.value}"
          >
            <span class="truncate">${opt.label}</span>
            ${isSelected ? '<span class="material-symbols-outlined text-sm text-blue-600">check</span>' : ""}
          </button>
        `;
        })
        .join("");

      menu.querySelectorAll(".custom-filter-rombel-item").forEach((item) => {
        item.addEventListener("click", (e) => {
          const val =
            (e.currentTarget as HTMLElement).getAttribute("data-value") ||
            "all";
          selectedClass = val;
          const select = document.getElementById(
            "filter-rombel",
          ) as HTMLSelectElement | null;
          if (select) {
            select.value = val;
          }
          renderFilterRombelOptions();
          closeFilterRombelMenu();
          refreshFilteredView();
        });
      });
    }

    function toggleFilterRombelMenu() {
      const menu = document.getElementById("custom-filter-rombel-menu");
      const chevron = document.getElementById("custom-filter-rombel-chevron");
      if (!menu) return;
      const isOpen = !menu.classList.contains("hidden");
      if (isOpen) {
        closeFilterRombelMenu();
      } else {
        menu.classList.remove("hidden");
        chevron?.classList.add("rotate-180");
      }
    }

    function closeFilterRombelMenu() {
      const menu = document.getElementById("custom-filter-rombel-menu");
      const chevron = document.getElementById("custom-filter-rombel-chevron");
      if (menu && !menu.classList.contains("hidden")) {
        menu.classList.add("hidden");
        chevron?.classList.remove("rotate-180");
      }
    }

    // ==========================================
    // NATIVE HIGH-PERFORMANCE TREND CHART LOGIC
    // ==========================================
    let trendActiveRange: "7d" | "30d" = "7d";
    let trendHoveredIdx: number | null = null;
    let trend7dData: any[] = [];
    let trend30dData: any[] = [];
    let activeTrendTask: Promise<void> | null = null;
    let pendingTrendRefresh = false;
    let pendingTrendTodayLogs: any[] | undefined = undefined;
    let lastTrendFetchedAt = 0;

    async function calculateTrendData(prefetchedTodayLogs?: any[]) {
      if (Array.isArray(prefetchedTodayLogs)) {
        pendingTrendTodayLogs = prefetchedTodayLogs;
      }
      if (activeTrendTask) {
        pendingTrendRefresh = true;
        return activeTrendTask;
      }

      activeTrendTask = (async () => {
        do {
          pendingTrendRefresh = false;
          const providedToday = pendingTrendTodayLogs;
          pendingTrendTodayLogs = undefined;

          const siswaList = cachedStudents.filter(
            (s: any) =>
              s.role === "siswa" &&
              !s.className?.toLowerCase().includes("alumni") &&
              !s.className?.toLowerCase().includes("lulus"),
          );
          const totalStudents = siswaList.length || 7;

          let monthLogs: any[] = [];
          let activeTodayLogs: any[] = Array.isArray(providedToday)
            ? providedToday
            : [];
          try {
            const needTodayFetch = !Array.isArray(providedToday);
            const [aRes, tRes] = await Promise.all([
              fetch("/api/attendance/archive?filter=month").catch(() => null),
              needTodayFetch
                ? fetch("/api/attendance").catch(() => null)
                : Promise.resolve(null),
            ]);
            if (aRes && aRes.ok) monthLogs = await aRes.json().catch(() => []);
            if (needTodayFetch && tRes && tRes.ok) {
              activeTodayLogs = await tRes.json().catch(() => []);
            }
          } catch {
            monthLogs = [];
            if (!Array.isArray(providedToday)) activeTodayLogs = [];
          }

      const allLogs: any[] = [];
      const seenIds = new Set<string>();
      [...(activeTodayLogs || []), ...(monthLogs || [])].forEach((l: any) => {
        const id = l.id || `${l.rfidUid}-${l.date}-${l.time}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          allLogs.push(l);
        }
      });

      const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
      const monthNames = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "Mei",
        "Jun",
        "Jul",
        "Agu",
        "Sep",
        "Okt",
        "Nov",
        "Des",
      ];

      // 1. Generate 6 Hari Sekolah Terakhir (Lewati Hari Libur Sekolah)
      const pastSchoolDays: {
        iso: string;
        dayName: string;
        dateLabel: string;
      }[] = [];
      const cursor = new Date();
      let attempts = 0;
      while (pastSchoolDays.length < 6 && attempts < 60) {
        attempts++;
        const iso = cursor.toLocaleDateString("en-CA", {
          timeZone: "Asia/Jakarta",
        });
        const dayOfWeek = cursor.getDay();
        const isHol =
          typeof (window as any).isSchoolHoliday === "function"
            ? (window as any).isSchoolHoliday(iso)
            : dayOfWeek === 0;
        if (!isHol) {
          const dNum = String(cursor.getDate()).padStart(2, "0");
          const mName = monthNames[cursor.getMonth()];
          pastSchoolDays.unshift({
            iso,
            dayName: dayNames[dayOfWeek],
            dateLabel: `${dNum} ${mName}`,
          });
        }
        cursor.setDate(cursor.getDate() - 1);
      }

      const summarizeTrendLogs = (bucketLogs: any[]) => {
        const presentKeys = new Set<string>();
        const lateKeys = new Set<string>();
        const alpaKeys = new Set<string>();
        bucketLogs.forEach((l: any) => {
          const person = (l.name || l.rfidUid || "").trim().toLowerCase();
          if (!person) return;
          const key = `${l.date || ""}|${person}`;
          if (l.status === "Hadir" || l.status === "Pulang") {
            presentKeys.add(key);
          } else if (l.status === "Terlambat") {
            presentKeys.add(key);
            lateKeys.add(key);
          } else if (l.status === "Alpa" || l.status === "Bolos") {
            alpaKeys.add(key);
          }
        });
        return {
          hadir: presentKeys.size,
          terlambat: lateKeys.size,
          alpa: alpaKeys.size,
        };
      };

      trend7dData = pastSchoolDays.map((day) => {
        const dayLogs = allLogs.filter(
          (l: any) => l.date === day.iso && (l.role === "siswa" || !l.role),
        );

        if (dayLogs.length > 0) {
          const sum = summarizeTrendLogs(dayLogs);
          const hadir = Math.min(totalStudents, sum.hadir);
          const pct =
            totalStudents > 0
              ? Math.min(100, Math.round((hadir / totalStudents) * 100))
              : 100;
          const calculatedAlpa = Math.max(sum.alpa, totalStudents - hadir);

          return {
            date: day.dateLabel,
            dayName: day.dayName,
            fullDate: day.iso,
            hadir,
            terlambat: sum.terlambat,
            alpa: calculatedAlpa,
            total: totalStudents,
            percentage: pct,
          };
        }

        return {
          date: day.dateLabel,
          dayName: day.dayName,
          fullDate: day.iso,
          hadir: 0,
          terlambat: 0,
          alpa: totalStudents,
          total: totalStudents,
          percentage: 0,
        };
      });

      // 2. Generate 4 Minggu Bulan Ini (30 Hari)
      const now = new Date();
      const currentMonth = now.getMonth();
      const currentYear = now.getFullYear();

      const weeks = [
        { label: "Mgg 1", name: "W1", start: 1, end: 7 },
        { label: "Mgg 2", name: "W2", start: 8, end: 14 },
        { label: "Mgg 3", name: "W3", start: 15, end: 21 },
        { label: "Mgg 4", name: "W4", start: 22, end: 31 },
      ];

      trend30dData = weeks.map((w) => {
        const weekLogs = allLogs.filter((l: any) => {
          if (!l.date) return false;
          const [y, m, d] = l.date.split("-").map(Number);
          return (
            y === currentYear &&
            m - 1 === currentMonth &&
            d >= w.start &&
            d <= w.end &&
            (l.role === "siswa" || !l.role)
          );
        });

        const daysInWeekCount = Math.min(
          6,
          Math.max(
            1,
            now.getDate() >= w.start
              ? Math.min(now.getDate(), w.end) - w.start + 1
              : 6,
          ),
        );
        const totalExpected = totalStudents * daysInWeekCount;

        if (weekLogs.length > 0) {
          const sum = summarizeTrendLogs(weekLogs);
          const hadir = Math.min(totalExpected, sum.hadir);
          const pct =
            totalExpected > 0
              ? Math.min(100, Math.round((hadir / totalExpected) * 100))
              : 95;

          return {
            date: w.label,
            dayName: w.name,
            hadir,
            terlambat: sum.terlambat,
            alpa: Math.max(sum.alpa, totalExpected - hadir),
            total: totalExpected,
            percentage: pct,
          };
        }

        return {
          date: w.label,
          dayName: w.name,
          hadir: 0,
          terlambat: 0,
          alpa: totalExpected,
          total: totalExpected,
          percentage: 0,
        };
      });

      renderTrendChartUI();
      lastTrendFetchedAt = Date.now();
        } while (pendingTrendRefresh);
      })().finally(() => {
        activeTrendTask = null;
      });

      return activeTrendTask;
    }

    function renderTrendChartUI() {
      const data = trendActiveRange === "7d" ? trend7dData : trend30dData;
      if (!data || !data.length) return;

      const sum = data.reduce((acc, curr) => acc + curr.percentage, 0);
      const avg = Math.round(sum / data.length);

      const activeIdx =
        trendHoveredIdx !== null && data[trendHoveredIdx]
          ? trendHoveredIdx
          : data.length - 1;
      const activePoint = data[activeIdx];

      const avgEl = document.getElementById("trend-metric-avg");
      const selPctEl = document.getElementById("trend-metric-selected-pct");
      const selDateEl = document.getElementById("trend-metric-selected-date");
      const hadirEl = document.getElementById("trend-metric-hadir");
      const hadirTotEl = document.getElementById("trend-metric-hadir-total");
      const issuesEl = document.getElementById("trend-metric-issues");
      const issuesDetEl = document.getElementById("trend-metric-issues-detail");

      if (avgEl) avgEl.textContent = `${avg}%`;
      if (selPctEl) selPctEl.textContent = `${activePoint.percentage}%`;
      if (selDateEl)
        selDateEl.textContent = `${activePoint.dayName}, ${activePoint.date}`;
      if (hadirEl) hadirEl.textContent = `${activePoint.hadir} Siswa`;
      if (hadirTotEl)
        hadirTotEl.textContent = `Dari total ${activePoint.total}`;
      if (issuesEl)
        issuesEl.textContent = `${activePoint.terlambat + activePoint.alpa} Kasus`;
      if (issuesDetEl)
        issuesDetEl.textContent = `${activePoint.terlambat} tunda, ${activePoint.alpa} alpa`;

      const barsContainer = document.getElementById("trend-bars-container");
      if (!barsContainer) return;

      barsContainer.innerHTML = data
        .map((item, idx) => {
          const isHighlighted = idx === activeIdx;
          return `
          <div
            class="flex-1 flex flex-col items-center gap-2 group cursor-pointer h-full justify-end trend-bar-item"
            data-idx="${idx}"
          >
            <div
              class="text-[10px] font-mono font-semibold transition-all ${
                isHighlighted
                  ? "text-blue-700 opacity-100 -translate-y-0.5"
                  : "text-slate-400 opacity-0 group-hover:opacity-100"
              }"
            >
              ${item.percentage}%
            </div>

            <div class="w-full max-w-[40px] bg-slate-100 rounded-t-md overflow-hidden flex flex-col justify-end h-28 relative">
              <div
                class="absolute inset-x-0 border-t border-dashed border-slate-300 z-10 pointer-events-none"
                style="bottom: 90%"
                title="Ambang Batas 90%"
              ></div>

              <div
                class="w-full rounded-t-md transition-all duration-300 ${
                  isHighlighted
                    ? "bg-blue-600 shadow-xs"
                    : item.percentage >= 90
                      ? "bg-slate-300 group-hover:bg-blue-400"
                      : "bg-amber-300 group-hover:bg-amber-400"
                }"
                style="height: ${item.percentage}%"
              ></div>
            </div>

            <div class="text-center">
              <span
                class="block text-[11px] font-mono leading-tight transition-colors ${
                  isHighlighted
                    ? "text-slate-900 font-semibold"
                    : "text-slate-500"
                }"
              >
                ${item.dayName}
              </span>
              <span class="block text-[9px] text-slate-400 font-mono">
                ${item.date.split(" ")[0]}
              </span>
            </div>
          </div>
        `;
        })
        .join("");

      barsContainer.querySelectorAll(".trend-bar-item").forEach((bar) => {
        bar.addEventListener("mouseenter", (e) => {
          const idx = Number(
            (e.currentTarget as HTMLElement).getAttribute("data-idx"),
          );
          trendHoveredIdx = idx;
          renderTrendChartUI();
        });
        bar.addEventListener("mouseleave", () => {
          trendHoveredIdx = null;
          renderTrendChartUI();
        });
      });
    }

    function initTrendRangeSelector() {
      const btn7d = document.getElementById("trend-btn-7d");
      const btn30d = document.getElementById("trend-btn-30d");

      btn7d?.addEventListener("click", () => {
        trendActiveRange = "7d";
        trendHoveredIdx = null;
        btn7d.className =
          "trend-range-btn px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer bg-white text-blue-700 shadow-xs font-semibold";
        btn30d?.setAttribute(
          "class",
          "trend-range-btn px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer text-slate-600 hover:text-slate-900 font-medium",
        );
        renderTrendChartUI();
      });

      btn30d?.addEventListener("click", () => {
        trendActiveRange = "30d";
        trendHoveredIdx = null;
        btn30d.className =
          "trend-range-btn px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer bg-white text-blue-700 shadow-xs font-semibold";
        btn7d?.setAttribute(
          "class",
          "trend-range-btn px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer text-slate-600 hover:text-slate-900 font-medium",
        );
        renderTrendChartUI();
      });
    }

    async function prepareOfficialDocument() {
      // 1. Ambil rekaman logs sesuai opsi yang dipilih:
      // Opsi "Hari Ini" mengambil data presensi hari ini (/api/attendance)
      // Opsi "1 Minggu / 1 Bulan / 1 Tahun" mengambil data dari tabel arsip (/api/attendance/archive)
      let activeLogs: any[] = [];
      let spSourceLogs: any[] = [];
      try {
        const [logRes, spRes] = await Promise.all([
          fetch(genTime === "today" ? `/api/attendance?t=${Date.now()}` : `/api/attendance/archive?filter=${genTime}&t=${Date.now()}`),
          genTime === "today" ? fetch(`/api/attendance/archive?filter=all&t=${Date.now()}`) : Promise.resolve(null),
        ]);
        const logJson = logRes.ok ? await logRes.json().catch(() => []) : [];
        activeLogs = Array.isArray(logJson) ? logJson : [];
        if (spRes && spRes.ok) {
          const spJson = await spRes.json().catch(() => []);
          spSourceLogs = Array.isArray(spJson) ? spJson : activeLogs;
        } else {
          spSourceLogs = activeLogs;
        }
      } catch {
        activeLogs = [];
        spSourceLogs = [];
      }

      const spLogsByStudent = new Map<string, any[]>();
      spSourceLogs.forEach((l: any) => {
        const k = (l.rfidUid || l.name || "").trim().toUpperCase();
        if (!k) return;
        if (!spLogsByStudent.has(k)) spLogsByStudent.set(k, []);
        spLogsByStudent.get(k)!.push(l);
      });
      const getPtsTextWithSP = (rfidUid: string | undefined, studentId: string | undefined, name?: string) => {
        const pts = getStudentPoints(rfidUid, studentId, "siswa");
        const kRfid = (rfidUid || "").trim().toUpperCase();
        const kName = (name || "").trim().toUpperCase();
        const sHist = (kRfid && spLogsByStudent.get(kRfid)) || (kName && spLogsByStudent.get(kName)) || [];
        const sp = evaluateStudentSP(sHist, cachedSettings);
        return { pts, ptsText: formatPointsWithSP(pts, sp.spBadge) };
      };

      // Lookup data siswa cepat untuk NISN, Jurusan & Poin
      const studentByRfid: Record<string, any> = {};
      const studentByName: Record<string, any> = {};
      const studentById: Record<string, any> = {};
      cachedStudents.forEach((s: any) => {
        if (s.id) studentById[String(s.id)] = s;
        if (s.rfidUid) studentByRfid[s.rfidUid.trim().toUpperCase()] = s;
        if (s.name) studentByName[s.name.trim().toLowerCase()] = s;
      });
      const findMatchedStudent = (rec: any) =>
        (rec?.studentId && studentById[String(rec.studentId)]) ||
        (rec?.rfidUid && studentByRfid[String(rec.rfidUid).trim().toUpperCase()]) ||
        (rec?.name && studentByName[String(rec.name).trim().toLowerCase()]) ||
        null;
      const resolveRecordDept = (rec: any): string => {
        const directCat = String(rec?.category || "").toLowerCase();
        if (directCat === "rpl" || directCat === "akl") return directCat;
        const directCls = String(rec?.className || "").toUpperCase();
        if (directCls.includes("RPL")) return "rpl";
        if (directCls.includes("AKL")) return "akl";
        const st = findMatchedStudent(rec);
        if (!st) return "";
        const stCat = String(st.category || "").toLowerCase();
        if (stCat === "rpl" || stCat === "akl") return stCat;
        const stCls = String(st.className || "").toUpperCase();
        if (stCls.includes("RPL")) return "rpl";
        if (stCls.includes("AKL")) return "akl";
        return "";
      };
      const resolveRecordClass = (rec: any): string => {
        const raw = String(rec?.className || "").trim();
        if (raw && raw !== "-") return raw;
        const st = findMatchedStudent(rec);
        return String(st?.className || "").trim();
      };

      // 2. Filter HANYA SISWA (role === 'siswa' - mengecualikan guru & admin), kecuali baris penanda Libur di mode arsip
      let filteredLogs = activeLogs.filter(
        (l: any) =>
          l.role === "siswa" || (genTime !== "today" && isHolidayRow(l)),
      );
      if (genDept === "rpl")
        filteredLogs = filteredLogs.filter(
          (l: any) => isHolidayRow(l) || resolveRecordDept(l) === "rpl",
        );
      if (genDept === "akl")
        filteredLogs = filteredLogs.filter(
          (l: any) => isHolidayRow(l) || resolveRecordDept(l) === "akl",
        );
      if (genClass === "__unassigned__")
        filteredLogs = filteredLogs.filter(
          (l: any) => isHolidayRow(l) || !resolveRecordClass(l),
        );
      else if (genClass !== "all" && genClass !== "guru")
        filteredLogs = filteredLogs.filter(
          (l: any) => isHolidayRow(l) || resolveRecordClass(l) === genClass,
        );

      // Khusus opsi "Hari Ini": sertakan juga surat izin sah yang disetujui hari ini
      if (genTime === "today") {
        const todayStr = new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Jakarta",
        });
        const todayPermits = cachedPermits.filter(
          (p: any) =>
            p.status === "Disetujui" &&
            p.startDate <= todayStr &&
            (p.endDate || p.startDate) >= todayStr,
        );
        todayPermits.forEach((p: any) => {
          let matchDept = true;
          if (genDept === "rpl") matchDept = resolveRecordDept(p) === "rpl";
          if (genDept === "akl") matchDept = resolveRecordDept(p) === "akl";
          if (genDept === "guru") matchDept = false;

          let matchClass = true;
          if (genClass === "__unassigned__")
            matchClass = !resolveRecordClass(p);
          else if (genClass !== "all" && genClass !== "guru")
            matchClass = resolveRecordClass(p) === genClass;

          if (matchDept && matchClass) {
            const alreadyInLog = filteredLogs.some(
              (l: any) =>
                !isHolidayRow(l) &&
                l.status !== "Alpa" &&
                l.status !== "Bolos" &&
                (l.name || "").trim().toLowerCase() ===
                  (p.name || "").trim().toLowerCase(),
            );
            if (!alreadyInLog) {
              filteredLogs.push({
                id: p.id,
                name: p.name,
                className: p.className,
                role: "siswa",
                type: "izin",
                time: getPermitTimeWib(p),
                status: getPermitStatusLabel(p),
                isPermit: true,
                reason: p.title || p.attachmentNote || "",
              });
            }
          }
        });
      }

      // 3. Cek apakah hari ini Hari Libur Sekolah (Hari Minggu atau simulasi Sunday)
      const isHoliday =
        typeof (window as any).isSchoolHoliday === "function"
          ? (window as any).isSchoolHoliday()
          : new Date().getDay() === 0;
      const isTodayHoliday = genTime === "today" && isHoliday;

      // Filter Siswa Target Sesuai Jurusan & Kelas (kecualikan alumni kecuali jika sengaja memilih kelas Alumni)
      const isAlumniSelected = genClass.toLowerCase().includes("alumni");
      let targetStudents = cachedStudents.filter(
        (s: any) =>
          s.role === "siswa" &&
          (isAlumniSelected ||
            (!s.className?.toLowerCase().includes("alumni") &&
              !s.className?.toLowerCase().includes("lulus"))),
      );
      if (genDept === "rpl")
        targetStudents = targetStudents.filter(
          (s: any) => resolveRecordDept(s) === "rpl",
        );
      if (genDept === "akl")
        targetStudents = targetStudents.filter(
          (s: any) => resolveRecordDept(s) === "akl",
        );
      if (genClass === "__unassigned__")
        targetStudents = targetStudents.filter(
          (s: any) => !String(s.className || "").trim(),
        );
      else if (genClass !== "all" && genClass !== "guru")
        targetStudents = targetStudents.filter(
          (s: any) => s.className === genClass,
        );

      let studentItems: any[] = [];
      let hadirCount = 0;
      let telatCount = 0;
      let izinCount = 0;
      let bolosCount = 0;
      let liburCount = 0;

      if (isTodayHoliday) {
        // Mode Hari Libur: Seluruh siswa tercatat status "Libur", jam presensi "-", poin tetap aman (100 Poin)
        studentItems = targetStudents.map((s: any) => {
          const { pts, ptsText } = getPtsTextWithSP(s.rfidUid, s.id, s.name);
          return {
            id: s.id,
            rfidUid: s.rfidUid,
            nisn: s.identifier || "-",
            name: s.name,
            className: s.className || "-",
            time: "-",
            status: "Libur",
            pts,
            ptsText,
            statusPoinText: `Libur • ${ptsText}`,
          };
        });
        liburCount = studentItems.length;
      } else if (genTime === "today") {
        // Mode Hari Ini (log presensi + izin sah hari ini yang sudah digabung di filteredLogs)
        if (filteredLogs.length === 0) {
          studentItems = [];
          hadirCount = 0;
          telatCount = 0;
          izinCount = 0;
          bolosCount = 0;
        } else {
          // Kelompokkan rekaman presensi hari ini per siswa
          const logMap = new Map<string, any[]>();
          filteredLogs.forEach((l: any) => {
            const key = (l.rfidUid || l.name || "").trim().toUpperCase();
            if (!logMap.has(key)) logMap.set(key, []);
            logMap.get(key)!.push(l);
          });

          const attendedStudents = targetStudents.filter((s: any) => {
            const keyRfid = (s.rfidUid || "").trim().toUpperCase();
            const keyName = (s.name || "").trim().toUpperCase();
            return logMap.has(keyRfid) || logMap.has(keyName);
          });

          studentItems = attendedStudents.map((s: any) => {
            const keyRfid = (s.rfidUid || "").trim().toUpperCase();
            const keyName = (s.name || "").trim().toUpperCase();
            const sLogs =
              (keyRfid ? logMap.get(keyRfid) : null) ||
              (keyName ? logMap.get(keyName) : null) ||
              [];
            const izinLog = sLogs.find(
              (l: any) => l.isPermit || l.type === "izin" || l.status === "Izin" || l.status === "Sakit" || l.status === "Dispensasi",
            );
            const masukLog = sLogs.find((l: any) => l.type === "masuk");
            const pulangLog = sLogs.find((l: any) => l.type === "pulang");

            const { pts, ptsText } = getPtsTextWithSP(s.rfidUid, s.id, s.name);

            let status = "Hadir";
            let timeText = "-";

            if (izinLog) {
              status = izinLog.status || "Izin";
              timeText = "-";
            } else if (masukLog) {
              timeText = `${masukLog.time.slice(0, 5)} WIB (masuk)`;
              if (masukLog.status === "Alpa") {
                status = "Alpa";
                timeText = "-";
              } else if (
                masukLog.status === "Izin" ||
                masukLog.status === "Sakit" ||
                masukLog.status === "Dispensasi"
              ) {
                status = masukLog.status;
                timeText = masukLog.time && masukLog.time !== "-" ? `${masukLog.time.slice(0, 5)} WIB` : "-";
              } else if (pulangLog) {
                status =
                  pulangLog.status === "Bolos"
                    ? "Bolos"
                    : masukLog.status === "Terlambat"
                      ? "Terlambat"
                      : "Hadir";
                timeText = `${masukLog.time.slice(0, 5)} - ${pulangLog.time.slice(0, 5)} WIB`;
              } else if (masukLog.status === "Bolos" || (pulangLog && (pulangLog as any).status === "Bolos")) {
                status = "Bolos";
              } else {
                status =
                  masukLog.status === "Terlambat" ? "Terlambat" : "Hadir";
              }
            } else if (pulangLog) {
              status = pulangLog.status || "Hadir";
              timeText = `${pulangLog.time.slice(0, 5)} WIB (siang)`;
            }

            const statusDisplay = status;

            return {
              id: s.id,
              rfidUid: s.rfidUid,
              nisn: s.identifier || "-",
              name: s.name,
              className: s.className || "-",
              time: timeText,
              status,
              statusDisplay,
              pts,
              ptsText,
              statusPoinText: `${statusDisplay} • ${ptsText}`,
            };
          });

          hadirCount = studentItems.filter(
            (it: any) => it.status === "Hadir",
          ).length;
          telatCount = studentItems.filter(
            (it: any) => it.status === "Terlambat",
          ).length;
          izinCount = studentItems.filter(
            (it: any) =>
              it.status === "Izin" ||
              it.status === "Sakit" ||
              it.status === "Dispensasi",
          ).length;
          bolosCount = studentItems.filter(
            (it: any) => it.status === "Bolos",
          ).length;
        }
      } else {
        // Mode Arsip (1 Minggu, 1 Bulan, 1 Tahun): gabungkan masuk & pulang per (tanggal + siswa)
        const archiveGroups = new Map<string, { isHoliday?: boolean; holidayRow?: any; date: string; logs: any[] }>();
        const groupOrder: string[] = [];

        filteredLogs.forEach((l: any, idx: number) => {
          if (isHolidayRow(l)) {
            const hKey = `HOL|${l.date || idx}`;
            if (!archiveGroups.has(hKey)) {
              archiveGroups.set(hKey, { isHoliday: true, holidayRow: l, date: l.date || "", logs: [] });
              groupOrder.push(hKey);
            }
            return;
          }
          const uidOrName = (l.rfidUid || l.name || String(idx)).trim().toUpperCase();
          const gKey = `${l.date || ""}|${uidOrName}`;
          if (!archiveGroups.has(gKey)) {
            archiveGroups.set(gKey, { date: l.date || "", logs: [] });
            groupOrder.push(gKey);
          }
          archiveGroups.get(gKey)!.logs.push(l);
        });

        studentItems = groupOrder.map((gKey) => {
          const grp = archiveGroups.get(gKey)!;
          if (grp.isHoliday) {
            const l = grp.holidayRow;
            return {
              isHoliday: true,
              date: l.date,
              name: l.name,
              status: "Libur",
              pts: 100,
              ptsText: "-",
            };
          }

          const masukLog = grp.logs.find((x: any) => x.type === "masuk");
          const pulangLog = grp.logs.find((x: any) => x.type === "pulang");
          const refLog = masukLog || pulangLog || grp.logs[0];

          const st =
            (refLog.rfidUid && studentByRfid[refLog.rfidUid.trim().toUpperCase()]) ||
            (refLog.name && studentByName[refLog.name.trim().toLowerCase()]);
          const nisn = st?.identifier || "-";
          const { pts, ptsText } = getPtsTextWithSP(refLog.rfidUid, st?.id, refLog.name);

          const dateShort = refLog.date ? `${refLog.date.split("-").slice(1).join("/")} ` : "";
          let status = refLog.status || "Hadir";
          let timeText = `${dateShort}${refLog.time ? refLog.time.slice(0, 5) : "-"} WIB`;

          if (masukLog && pulangLog) {
            if (masukLog.status === "Alpa") {
              status = "Alpa";
              timeText = `${dateShort}-`;
            } else {
              status =
                pulangLog.status === "Bolos"
                  ? "Bolos"
                  : masukLog.status === "Terlambat"
                    ? "Terlambat"
                    : "Hadir";
              const mTime = masukLog.time ? masukLog.time.slice(0, 5) : "-";
              const pTime = pulangLog.time ? pulangLog.time.slice(0, 5) : "-";
              timeText = `${dateShort}${mTime}-${pTime}`;
            }
          } else if (masukLog) {
            status = masukLog.status || "Hadir";
            const mTime = masukLog.time && masukLog.time !== "-" ? `${masukLog.time.slice(0, 5)} WIB` : "-";
            timeText =
              status === "Alpa" || status === "Izin" || status === "Sakit" || status === "Dispensasi"
                ? `${dateShort}${mTime}`
                : `${dateShort}${mTime} (masuk)`;
          } else if (pulangLog) {
            status = pulangLog.status || "Hadir";
            const pTime = pulangLog.time ? `${pulangLog.time.slice(0, 5)} WIB` : "-";
            timeText = `${dateShort}${pTime} (pulang)`;
          }

          return {
            id: st?.id,
            rfidUid: refLog.rfidUid,
            nisn,
            name: refLog.name,
            className: refLog.className || st?.className || "-",
            time: timeText,
            status,
            statusDisplay: status,
            pts,
            ptsText,
            statusPoinText: `${status} • ${ptsText}`,
          };
        });

        hadirCount = studentItems.filter(
          (it: any) => !it.isHoliday && it.status === "Hadir",
        ).length;
        telatCount = studentItems.filter(
          (it: any) => !it.isHoliday && it.status === "Terlambat",
        ).length;
        izinCount = studentItems.filter(
          (it: any) =>
            !it.isHoliday &&
            (it.status === "Izin" ||
              it.status === "Sakit" ||
              it.status === "Dispensasi"),
        ).length;
        bolosCount = studentItems.filter(
          (it: any) => !it.isHoliday && it.status === "Bolos",
        ).length;
      }

      const alpaCount = studentItems.filter(
        (it: any) => it.status === "Alpa",
      ).length;

      // Update Angka Statistik Lembar Cetak
      const statHadir = document.getElementById("print-stat-hadir");
      const statTelat = document.getElementById("print-stat-terlambat");
      const statIzin = document.getElementById("print-stat-izin");
      const statBolos = document.getElementById("print-stat-bolos");
      const statCol4Header = document.getElementById("print-stat-col4-header");
      if (statCol4Header)
        statCol4Header.textContent = isTodayHoliday
          ? "LIBUR SEKOLAH"
          : "ALPA / BOLOS";
      if (statHadir) statHadir.textContent = `${hadirCount} Siswa`;
      if (statTelat) statTelat.textContent = `${telatCount} Siswa`;
      if (statIzin) statIzin.textContent = `${izinCount} Siswa`;
      if (statBolos)
        statBolos.textContent = isTodayHoliday
          ? `${liburCount} Siswa`
          : alpaCount > 0
            ? `${bolosCount} Bolos, ${alpaCount} Alpa`
            : `${bolosCount} Siswa`;

      // Header Dokumen Lembar Cetak
      const dateStr = formatWibLongDate();
      const docDateEl = document.getElementById("print-doc-date");
      const signDateEl = document.getElementById("print-sign-date");
      if (docDateEl) docDateEl.textContent = dateStr;
      if (signDateEl) signDateEl.textContent = dateStr;

      const deptLabel =
        genDept === "all"
          ? "SEMUA JURUSAN"
          : genDept === "guru"
            ? "DEWAN GURU"
            : `JURUSAN ${genDept.toUpperCase()}`;
      const classLabel =
        genClass === "all"
          ? "SEMUA KELAS"
          : genClass === "__unassigned__"
            ? "BELUM PILIH KELAS"
            : genClass.toUpperCase();
      const timeLabel =
        genTime === "today"
          ? isTodayHoliday
            ? "HARI INI (LIBUR AKHIR PEKAN)"
            : "HARI INI"
          : genTime === "week"
            ? "7 HARI TERAKHIR"
            : genTime === "month"
              ? "BULAN INI"
              : "SEMUA ARSIP";

      const targetEl = document.getElementById("print-doc-target");
      if (targetEl)
        targetEl.textContent = `SASARAN: ${deptLabel} (${classLabel}) • PERIODE: ${timeLabel}`;

      const titleEl = document.getElementById("print-doc-title");
      if (titleEl) titleEl.textContent = REKAP_REPORT_TEMPLATE.documentTitle;

      const realStudentCount = studentItems.filter(
        (it: any) => !it.isHoliday,
      ).length;
      const tableTitleEl = document.getElementById("print-table-title");
      if (tableTitleEl)
        tableTitleEl.textContent = `Rincian Data Kehadiran (${realStudentCount} Data):`;

      // Pejabat Pengesah Dinamis
      const kepsekCivitas = cachedStudents.find(
        (s: any) =>
          s.tag === "kepsek" ||
          (s.className &&
            s.className.toLowerCase().includes("kepala sekolah")),
      );
      if (!kepsekCivitas) {
        (window as any).showToast?.(
          "Pejabat Kepala Sekolah belum diatur. Tandai tag Kepsek di menu Siswa & Guru.",
          "warning",
        );
      }
      const wakaCivitas = cachedStudents.find(
        (s: any) =>
          s.tag === "waka" ||
          (s.className &&
            (s.className.toLowerCase().includes("kesiswaan") ||
              s.className.toLowerCase().includes("waka"))),
      );
      const kName = kepsekCivitas?.name || "(Kepala Sekolah Belum Diatur)";
      const kNipRaw = kepsekCivitas?.identifier || "-";
      const kNip = kNipRaw.startsWith("NIP")
        ? kNipRaw
        : kNipRaw !== "-"
          ? `NIP. ${kNipRaw}`
          : "-";
      const wName = wakaCivitas?.name || "Waka Kesiswaan";
      const wNipRaw = wakaCivitas?.identifier || "-";
      const wNip = wNipRaw.startsWith("NIP")
        ? wNipRaw
        : wNipRaw !== "-"
          ? `NIP. ${wNipRaw}`
          : "-";

      const printKepsekName = document.getElementById("print-kepsek-name");
      const printKepsekNip = document.getElementById("print-kepsek-nip");
      const printWakaName = document.getElementById("print-waka-name");
      const printWakaNip = document.getElementById("print-waka-nip");
      if (printKepsekName) printKepsekName.textContent = kName;
      if (printKepsekNip) printKepsekNip.textContent = kNip;
      if (printWakaName) printWakaName.textContent = wName;
      if (printWakaNip) printWakaNip.textContent = wNip;

      // 5. Buat Baris Tabel 7 Kolom (Status & Poin Dipisah)
      const emptyMsg =
        genTime === "today"
          ? "Tidak ada rekaman presensi siswa untuk hari ini."
          : "Tidak ada rekaman arsip presensi siswa pada periode ini.";
      let rowsHtml = "";
      if (!studentItems.length) {
        rowsHtml = `<tr><td colspan="7" class="py-6 text-center italic text-slate-400">${emptyMsg}</td></tr>`;
      } else {
        let realIdx = 0;
        rowsHtml = studentItems
          .map((item: any) => {
            if (item.isHoliday) {
              return `
            <tr class="border-b border-slate-200 bg-sky-50/70 text-xs">
              <td colspan="7" class="py-2.5 px-3 text-center font-semibold text-sky-900">
                ${escapeHtml(item.name)}
              </td>
            </tr>
          `;
            }
            realIdx++;
            return `
            <tr class="border-b border-slate-200 text-xs hover:bg-slate-50">
              <td class="py-2 px-1 text-center border-r border-slate-200 text-slate-600">${realIdx}</td>
              <td class="py-2 px-2 font-mono text-center border-r border-slate-200 text-slate-700">${escapeHtml(item.nisn)}</td>
              <td class="py-2 px-3 font-bold border-r border-slate-200 text-slate-900">${escapeHtml(item.name)}</td>
              <td class="py-2 px-2 text-center border-r border-slate-200 text-slate-700">${escapeHtml(item.className)}</td>
              <td class="py-2 px-2 text-center font-mono border-r border-slate-200 text-slate-700">${escapeHtml(item.time)}</td>
              <td class="py-2 px-2 text-center font-semibold text-slate-800 border-r border-slate-200">${escapeHtml(item.status)}</td>
              <td class="py-2 px-2 text-center font-semibold ${item.pts < 75 ? "text-rose-600 font-bold" : "text-slate-700"}">${escapeHtml(item.ptsText)}</td>
            </tr>
          `;
          })
          .join("");
      }

      const printTbody = document.getElementById("print-table-body");
      if (printTbody) printTbody.innerHTML = rowsHtml;

      return {
        studentItems,
        filtered: studentItems,
        hadirCount,
        telatCount,
        bolosCount,
        izinCount,
        liburCount,
        isTodayHoliday,
        alpaCount: studentItems.filter((it: any) => it.status === "Alpa")
          .length,
        belumCount: studentItems.filter(
          (it: any) => it.status === "Belum Hadir",
        ).length,
        kName,
        kNip,
        wName,
        wNip,
        dateStr,
        deptLabel,
        classLabel,
        timeLabel,
      };
    }

    // Unduh Langsung Berkas PDF Vektor Menggunakan jsPDF + autoTable (Cepat & Anti Macet)
    async function generateAndDownloadPDF() {
      const btn = document.getElementById(
        "btn-gen-download-pdf",
      ) as HTMLButtonElement | null;
      const modalBtn = document.getElementById(
        "modal-btn-download",
      ) as HTMLButtonElement | null;
      const origContent = btn ? btn.innerHTML : "";
      const origModalContent = modalBtn ? modalBtn.innerHTML : "";

      if (btn) {
        btn.disabled = true;
        btn.innerHTML =
          '<span class="material-symbols-outlined text-sm animate-spin">sync</span><span>Menyusun PDF...</span>';
      }
      if (modalBtn) {
        modalBtn.disabled = true;
        modalBtn.innerHTML =
          '<span class="material-symbols-outlined text-sm animate-spin">sync</span><span>Menyusun PDF...</span>';
      }

      try {
        const jsPdfLib = (window as any).jspdf?.jsPDF || (window as any).jsPDF;
        if (!jsPdfLib) {
          alert("Pustaka pembuat PDF sedang dimuat, silakan coba sesaat lagi.");
          return;
        }

        const docData = await prepareOfficialDocument();
        generateRekapPdfFile({
          docData,
          genDept,
          genClass: genClass === "__unassigned__" ? "Belum Pilih Kelas" : genClass,
          genTime,
        });

        if (typeof (window as any).showToast === "function") {
          (window as any).showToast(
            "File PDF resmi berhasil diunduh langsung!",
            "success",
          );
        }
      } catch (err: any) {
        console.error("PDF Generation Error:", err);
        alert("Gagal menyusun PDF: " + (err?.message || err));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = origContent;
        }
        if (modalBtn) {
          modalBtn.disabled = false;
          modalBtn.innerHTML = origModalContent;
        }
      }
    }

    // Buka Modal Pratinjau Dokumen A4 di Layar
    async function openDocumentPreviewModal() {
      await prepareOfficialDocument();
      const printEl = document.getElementById("print-area");
      const container = document.getElementById("modal-paper-container");
      const modal = document.getElementById("modal-print-preview");
      if (printEl && container && modal) {
        container.innerHTML = printEl.innerHTML;
        modal.classList.remove("hidden");
      }
    }

    function closeDocumentPreviewModal() {
      const modal = document.getElementById("modal-print-preview");
      if (modal) modal.classList.add("hidden");
    }

    // Salin Ringkasan Sesuai Filter Generator ke WhatsApp
    async function copyGeneratedWhatsApp() {
      const {
        hadirCount,
        telatCount,
        bolosCount,
        izinCount,
        liburCount,
        isTodayHoliday,
        studentItems,
      } = await prepareOfficialDocument();
      const dateStr = formatWibLongDate();
      const deptLabel =
        genDept === "all"
          ? "Semua Jurusan (AKL & RPL)"
          : genDept === "guru"
            ? "Dewan Guru"
            : `Jurusan ${genDept.toUpperCase()}`;
      const classLabel =
        genClass === "all"
          ? "Semua Kelas"
          : genClass === "__unassigned__"
            ? "Belum Pilih Kelas"
            : genClass;

      const text = `*LAPORAN PRESENSI & KEDISIPLINAN RESMI SMK MA'ARIF PADANG RATU*
🎯 Sasaran: *${deptLabel} (${classLabel})*
📅 Tanggal: ${dateStr}

📊 *Ringkasan Kehadiran:*
• Hadir Tepat Waktu : ${hadirCount} orang
• Terlambat         : ${telatCount} orang
• Bolos             : ${bolosCount} orang
• Izin / Dispensasi : ${izinCount} orang
• Alpa              : ${studentItems.filter((it: any) => it.status === "Alpa").length} orang
• Libur / Belum     : ${isTodayHoliday ? `${liburCount} siswa (Libur)` : `${studentItems.filter((it: any) => it.status === "Belum Hadir").length} orang`}

⭐ *Kedisiplinan & Poin:* Disertakan otomatis di berkas PDF resmi.
Total Siswa Ditinjau: ${studentItems.filter((it: any) => !it.isHoliday).length} siswa.
_Dokumen resmi sah sistem presensi terintegrasi SI-HADIR IoT._`;

      if (
        navigator &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        navigator.clipboard
          .writeText(text)
          .then(() => {
            if (typeof (window as any).showToast === "function") {
              (window as any).showToast(
                "Ringkasan WA berhasil disalin ke clipboard!",
                "success",
              );
            } else {
              alert("Ringkasan laporan presensi berhasil disalin!");
            }
          })
          .catch(() => {
            prompt("Salin teks laporan berikut:", text);
          });
      } else {
        prompt("Salin teks laporan berikut:", text);
      }
    }

    // Listener Filter Search Realtime (Debounce 120ms untuk responsivitas optimal)
    let searchDebounceTimer: any = null;
    document.getElementById("filter-search")?.addEventListener("input", (e) => {
      searchQuery = (e.target as HTMLInputElement).value;
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        refreshFilteredView();
      }, 120);
    });

    // Listener Filter Rombel
    document
      .getElementById("filter-rombel")
      ?.addEventListener("change", (e) => {
        selectedClass = (e.target as HTMLSelectElement).value;
        renderFilterRombelOptions();
        refreshFilteredView();
      });

    document
      .getElementById("custom-filter-rombel-trigger")
      ?.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFilterRombelMenu();
      });

    document.addEventListener("click", (e) => {
      const container = document.getElementById(
        "filter-rombel-dropdown-container",
      );
      if (container && !container.contains(e.target as Node)) {
        closeFilterRombelMenu();
      }
    });

    renderFilterRombelOptions();

    // Filter Buttons Switcher Periode
    document.querySelectorAll(".filter-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const target = e.currentTarget as HTMLButtonElement;
        const filter = target.getAttribute("data-filter") as any;
        if (!filter) return;
        currentFilter = filter;

        // UI styling
        document.querySelectorAll(".filter-btn").forEach((b) => {
          b.classList.remove(
            "active",
            "bg-white",
            "text-blue-700",
            "shadow-xs",
            "font-semibold",
          );
          b.classList.add("text-slate-600", "font-medium");
        });
        target.classList.add(
          "active",
          "bg-white",
          "text-blue-700",
          "shadow-xs",
          "font-semibold",
        );
        target.classList.remove("text-slate-600", "font-medium");

        const titleEl = document.getElementById("rekap-table-title");
        if (titleEl)
          titleEl.textContent = filterTitles[filter] || "Riwayat Presensi";

        refreshFilteredView(filter !== "today");
      });
    });

    // === LOGIKA STEP-BY-STEP TINDAK LANJUT SISWA BOLOS ===
    let bolosStep = 1;
    let selectedBolosDept = "";
    let selectedBolosClass = "";
    let selectedBolosStudent: any = null;

    function openBolosModal() {
      bolosStep = 1;
      selectedBolosDept = "";
      selectedBolosClass = "";
      selectedBolosStudent = null;
      renderBolosStep();
      const modal = document.getElementById("modal-tindak-bolos");
      if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
      }
    }

    function closeBolosModal() {
      const modal = document.getElementById("modal-tindak-bolos");
      if (modal) {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
      }
    }

    function renderBolosStep() {
      const line = document.getElementById("bolos-progress-line");
      if (line) line.style.width = `${((bolosStep - 1) / 3) * 100}%`;

      for (let s = 1; s <= 4; s++) {
        const badge = document.getElementById(`bolos-badge-${s}`);
        const label = document.getElementById(`bolos-label-${s}`);
        const panel = document.getElementById(`bolos-panel-${s}`);

        if (panel) {
          if (s === bolosStep) panel.classList.remove("hidden");
          else panel.classList.add("hidden");
        }

        if (badge && label) {
          if (s === bolosStep) {
            badge.className =
              "w-6 h-6 rounded-full bg-rose-600 text-white font-semibold text-xs flex items-center justify-center shadow-xs transition-all";
            badge.textContent = String(s);
            label.className =
              "text-[10px] font-semibold text-rose-700 whitespace-nowrap";
          } else if (s < bolosStep) {
            badge.className =
              "w-6 h-6 rounded-full bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center transition-all";
            badge.textContent = "✓";
            label.className =
              "text-[10px] font-medium text-emerald-700 whitespace-nowrap";
          } else {
            badge.className =
              "w-6 h-6 rounded-full bg-slate-100 text-slate-400 font-semibold text-xs flex items-center justify-center transition-all";
            badge.textContent = String(s);
            label.className =
              "text-[10px] font-medium text-slate-400 whitespace-nowrap";
          }
        }
      }

      const backBtn = document.getElementById("btn-bolos-back");
      const submitBtn = document.getElementById("btn-bolos-submit");
      if (backBtn) {
        if (bolosStep > 1) backBtn.classList.remove("hidden");
        else backBtn.classList.add("hidden");
      }
      if (submitBtn) {
        if (bolosStep === 4) submitBtn.classList.remove("hidden");
        else submitBtn.classList.add("hidden");
      }
    }

    function populateBolosClasses() {
      const container = document.getElementById("bolos-class-list");
      if (!container) return;

      const deptLabel = selectedBolosDept === "rpl" ? "RPL" : "AKL";
      const classes = [
        {
          label: `Semua Kelas ${deptLabel}`,
          value: "all",
          desc: `Seluruh Siswa ${deptLabel}`,
        },
        { label: `X ${deptLabel}`, value: `X ${deptLabel}`, desc: "Kelas 10" },
        {
          label: `XI ${deptLabel}`,
          value: `XI ${deptLabel}`,
          desc: "Kelas 11",
        },
        {
          label: `XII ${deptLabel}`,
          value: `XII ${deptLabel}`,
          desc: "Kelas 12",
        },
      ];

      container.className = "grid grid-cols-2 gap-2.5 pt-1";
      container.innerHTML = classes
        .map(
          (c: any) => `
        <button type="button" class="bolos-class-pick-btn p-3 rounded-lg border border-slate-200 hover:border-rose-400 hover:bg-rose-50/40 bg-white transition-all active:scale-95 cursor-pointer text-left flex flex-col justify-between group" data-class="${c.value}">
          <span class="font-semibold text-slate-900 text-xs sm:text-sm group-hover:text-rose-600 transition-colors">${c.label}</span>
          <span class="text-[10px] text-slate-400 font-medium mt-0.5">${c.desc}</span>
        </button>
      `,
        )
        .join("");

      container.querySelectorAll(".bolos-class-pick-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          selectedBolosClass =
            (e.currentTarget as HTMLElement).dataset.class || "all";
          bolosStep = 3;
          renderBolosStep();
          populateBolosStudents();
        });
      });
    }

    function populateBolosStudents(searchFilter: string = "") {
      const container = document.getElementById("bolos-student-list");
      const hint = document.getElementById("bolos-student-class-hint");
      const deptLabel = selectedBolosDept === "rpl" ? "RPL" : "AKL";
      const classTitle =
        selectedBolosClass === "all"
          ? `Semua Kelas ${deptLabel}`
          : `Kelas ${selectedBolosClass}`;
      if (hint)
        hint.textContent = `${classTitle} • Pilih siswa yang melakukan pelanggaran bolos`;
      if (!container) return;

      let students = cachedStudents.filter((s: any) => {
        if (s.role !== "siswa") return false;
        if (
          s.className &&
          (s.className.toLowerCase().includes("alumni") ||
            s.className.toLowerCase().includes("lulus"))
        )
          return false;
        const sCategory = (s.category || "").toLowerCase();
        const sClass = (s.className || "").toUpperCase();

        const matchDept =
          selectedBolosDept === "rpl"
            ? sCategory === "rpl" || sClass.includes("RPL")
            : sCategory === "akl" || sClass.includes("AKL");
        if (!matchDept) return false;

        if (selectedBolosClass && selectedBolosClass !== "all") {
          const cleanClass = sClass.replace(/\s*[12]$/, "").trim();
          return (
            cleanClass === selectedBolosClass.toUpperCase() ||
            sClass === selectedBolosClass.toUpperCase()
          );
        }

        return true;
      });

      if (searchFilter.trim()) {
        const q = searchFilter.toLowerCase().trim();
        students = students.filter(
          (s: any) =>
            (s.name || "").toLowerCase().includes(q) ||
            (s.identifier || "").toLowerCase().includes(q) ||
            (s.className || "").toLowerCase().includes(q),
        );
      }

      if (!students.length) {
        container.innerHTML =
          '<p class="text-xs text-slate-400 italic text-center py-6">Tidak ada data siswa ditemukan.</p>';
        return;
      }

      container.innerHTML = students
        .map((s: any) => {
          const pts = getStudentPoints(s.rfidUid, s.id, s.role);
          return `
          <button type="button" class="bolos-student-pick-btn w-full p-2.5 rounded-lg border border-slate-200/80 hover:border-rose-400 hover:bg-rose-50/40 bg-white transition flex items-center justify-between text-left cursor-pointer active:scale-[0.99]" data-id="${escapeHtml(s.id)}">
            <div class="flex items-center gap-2.5 min-w-0">
              ${renderDefaultAvatarHtml(s.name, s.gender, "w-8 h-8 rounded-lg")}
              <div class="min-w-0">
                <p class="font-semibold text-xs text-slate-900 truncate">${escapeHtml(s.name)}</p>
                <p class="text-[10px] text-slate-400 font-mono">${escapeHtml(s.className)} • NISN: ${escapeHtml(s.identifier || "-")}</p>
              </div>
            </div>
            <div class="text-right shrink-0">
              <span class="text-xs font-black font-mono ${pts < 75 ? "text-rose-600" : "text-slate-800"}">${pts} P</span>
              <span class="block text-[9px] text-slate-400">Pilih →</span>
            </div>
          </button>
        `;
        })
        .join("");

      container.querySelectorAll(".bolos-student-pick-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          const sid = (e.currentTarget as HTMLElement).dataset.id;
          selectedBolosStudent = cachedStudents.find((s: any) => s.id === sid);
          if (selectedBolosStudent) {
            bolosStep = 4;
            renderBolosStep();
            populateBolosConfirmation();
          }
        });
      });
    }

    function populateBolosConfirmation() {
      if (!selectedBolosStudent) return;
      const avatarImg = document.getElementById("bolos-conf-avatar") as HTMLImageElement | null;
      const name = document.getElementById("bolos-conf-name");
      const meta = document.getElementById("bolos-conf-meta");
      const currentPts = document.getElementById("bolos-conf-current-pts");

      const pts = getStudentPoints(
        selectedBolosStudent.rfidUid,
        selectedBolosStudent.id,
        selectedBolosStudent.role,
      );

      if (avatarImg) {
        avatarImg.src = resolveDefaultAvatar(selectedBolosStudent.gender);
        avatarImg.alt = `Foto ${selectedBolosStudent.name || "Siswa"}`;
      }
      if (name) name.textContent = selectedBolosStudent.name;
      if (meta)
        meta.textContent = `NISN: ${selectedBolosStudent.identifier || "-"} • Kelas: ${selectedBolosStudent.className || "-"}`;
      if (currentPts) currentPts.textContent = `${pts} Poin`;
    }

    async function submitSingleBolos() {
      if (!selectedBolosStudent) return;
      const btn = document.getElementById(
        "btn-bolos-submit",
      ) as HTMLButtonElement | null;
      const origText = btn ? btn.innerHTML : "";
      if (btn) {
        btn.disabled = true;
        btn.innerHTML =
          '<span class="material-symbols-outlined text-sm animate-spin">sync</span><span>Memproses...</span>';
      }

      try {
        const res = await fetch("/api/attendance/bolos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studentId: selectedBolosStudent.id }),
        });
        const result = await parseMutationJson(
          res,
          "Gagal mengeksekusi sanksi bolos",
        );
        alert(
          result.message ||
            `Siswa ${selectedBolosStudent.name} berhasil ditindaklanjuti!`,
        );
        closeBolosModal();
        await updateRekapStats();
      } catch (err: any) {
        alert("Gagal mengeksekusi sanksi: " + (err?.message || err));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = origText;
        }
      }
    }

    async function runBulkBolos() {
      const rawBolos = Number(cachedSettings?.poinBolos);
      const bolosPts = Number.isFinite(rawBolos) && rawBolos >= 0 ? Math.floor(rawBolos) : 10;
      const confirmRun = confirm(
        "Jalankan Evaluasi Deteksi Bolos untuk SELURUH SISWA hari ini?\n\n" +
          `Siswa yang masuk pagi tanpa tap pulang akan otomatis dikategorikan "Bolos" dan dipotong ${bolosPts} Poin (kecuali sudah Alpa/Izin).`,
      );
      if (!confirmRun) return;
      const bulkBtn = document.getElementById("btn-bulk-bolos") as HTMLButtonElement | null;
      const origHtml = bulkBtn?.innerHTML || "";
      if (bulkBtn) {
        if (bulkBtn.disabled) return;
        bulkBtn.disabled = true;
        bulkBtn.textContent = "Memproses...";
      }
      try {
        const res = await fetch("/api/attendance/bolos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const result = await parseMutationJson(
          res,
          "Gagal mengeksekusi evaluasi bolos",
        );
        closeBolosModal();
        alert(result.message || "Evaluasi bolos massal selesai!");
        await updateRekapStats();
      } catch (err: any) {
        alert("Gagal mengeksekusi evaluasi bolos: " + (err?.message || err));
      } finally {
        if (bulkBtn) {
          bulkBtn.disabled = false;
          bulkBtn.innerHTML = origHtml;
        }
      }
    }

    // Event Listeners Modal Bolos
    document
      .getElementById("btn-eval-bolos")
      ?.addEventListener("click", openBolosModal);
    document
      .getElementById("btn-close-bolos-modal")
      ?.addEventListener("click", closeBolosModal);
    document
      .getElementById("btn-bolos-cancel")
      ?.addEventListener("click", closeBolosModal);
    document
      .getElementById("btn-bolos-submit")
      ?.addEventListener("click", submitSingleBolos);
    document
      .getElementById("btn-bolos-bulk-all")
      ?.addEventListener("click", runBulkBolos);

    document.getElementById("btn-bolos-back")?.addEventListener("click", () => {
      if (bolosStep > 1) {
        bolosStep--;
        renderBolosStep();
      }
    });

    document.querySelectorAll(".bolos-step-indicator").forEach((ind) => {
      ind.addEventListener("click", () => {
        const target = parseInt((ind as HTMLElement).dataset.step || "1", 10);
        if (target === bolosStep) return;
        if (target > bolosStep) {
          if (target >= 2 && !selectedBolosDept) return;
          if (target >= 3 && !selectedBolosClass) return;
          if (target >= 4 && !selectedBolosStudent) return;
        }
        bolosStep = target;
        renderBolosStep();
        if (target === 2) populateBolosClasses();
        if (target === 3) populateBolosStudents();
        if (target === 4) populateBolosConfirmation();
      });
    });

    document.querySelectorAll(".bolos-dept-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        selectedBolosDept =
          (e.currentTarget as HTMLElement).dataset.dept || "rpl";
        bolosStep = 2;
        renderBolosStep();
        populateBolosClasses();
      });
    });

    let bolosSearchTimer: ReturnType<typeof setTimeout> | null = null;
    document
      .getElementById("bolos-student-search")
      ?.addEventListener("input", (e) => {
        const val = (e.target as HTMLInputElement).value;
        if (bolosSearchTimer) clearTimeout(bolosSearchTimer);
        bolosSearchTimer = setTimeout(() => {
          populateBolosStudents(val);
        }, 150);
      });

    // Action 2: Arsip Jam 23:00 Riil
    document
      .getElementById("btn-trigger-archive")
      ?.addEventListener("click", async () => {
        const confirmRun = confirm(
          "Simulasikan otomatisasi Jam 23:00 WIB?\n\n" +
            "Sistem akan:\n" +
            "1. Menghukum siswa bolos\n" +
            "2. Memindahkan log hari ini ke tabel arsip historis (attendance_history)\n" +
            "3. Mengosongkan status aktif agar esok hari kembali bersih.",
        );
        if (!confirmRun) return;

        const btn = document.getElementById(
          "btn-trigger-archive",
        ) as HTMLButtonElement;
        const origText = btn ? btn.innerHTML : "";
        if (btn) {
          btn.disabled = true;
          btn.innerHTML =
            '<span class="material-symbols-outlined text-sm animate-spin">sync</span><span>Mengarsip...</span>';
        }

        try {
          const res = await fetch("/api/attendance/archive", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          });
          const result = await parseMutationJson(res, "Gagal mengarsip log");
          alert(result.message || "Arsip harian berhasil diselesaikan!");
          await updateRekapStats();
        } catch (err: any) {
          alert("Gagal mengeksekusi arsip: " + (err?.message || err));
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.innerHTML = origText;
          }
        }
      });

    // === BINDING GENERATOR DOKUMEN & UNDUH PDF ===
    (window as any).generateAndDownloadPDF = generateAndDownloadPDF;
    (window as any).openDocumentPreviewModal = openDocumentPreviewModal;
    (window as any).closeDocumentPreviewModal = closeDocumentPreviewModal;
    (window as any).copyGeneratedWhatsApp = copyGeneratedWhatsApp;
    (window as any).downloadExcelCSV = downloadExcelCSV;

    // Step 1: Pilihan Jurusan
    document.querySelectorAll(".gen-dept-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const target = e.currentTarget as HTMLButtonElement;
        const dept = target.getAttribute("data-dept") as any;
        if (!dept) return;
        genDept = dept;

        document.querySelectorAll(".gen-dept-btn").forEach((b) => {
          b.classList.remove(
            "border-2",
            "border-blue-600",
            "bg-blue-50/70",
            "text-blue-900",
          );
          b.classList.add(
            "border",
            "border-slate-200",
            "bg-white",
            "text-slate-700",
          );
        });
        target.classList.add(
          "border-2",
          "border-blue-600",
          "bg-blue-50/70",
          "text-blue-900",
        );
        target.classList.remove(
          "border",
          "border-slate-200",
          "bg-white",
          "text-slate-700",
        );

        const badge = document.getElementById("gen-jurusan-badge");
        if (badge) {
          const names: Record<string, string> = {
            all: "Semua Jurusan",
            akl: "Jurusan AKL",
            rpl: "Jurusan RPL",
            guru: "Dewan Guru",
          };
          badge.textContent = names[dept] || dept;
        }

        updateGeneratorClasses();
      });
    });

    // Step 2: Pilihan Kelas
    document
      .getElementById("gen-class-select")
      ?.addEventListener("change", (e) => {
        genClass = (e.target as HTMLSelectElement).value;
      });

    document
      .getElementById("custom-class-trigger")
      ?.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleCustomClassMenu();
      });

    document.addEventListener("click", (e) => {
      const container = document.getElementById(
        "custom-class-dropdown-container",
      );
      if (container && !container.contains(e.target as Node)) {
        closeCustomClassMenu();
      }
    });

    updateGeneratorClasses();

    // Step 3: Pilihan Waktu
    document.querySelectorAll(".gen-time-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const target = e.currentTarget as HTMLButtonElement;
        const time = target.getAttribute("data-time") as any;
        if (!time) return;
        genTime = time;

        document.querySelectorAll(".gen-time-btn").forEach((b) => {
          b.classList.remove(
            "border-2",
            "border-blue-600",
            "bg-blue-50/70",
            "text-blue-900",
          );
          b.classList.add(
            "border",
            "border-slate-200",
            "bg-white",
            "text-slate-700",
          );
        });
        target.classList.add(
          "border-2",
          "border-blue-600",
          "bg-blue-50/70",
          "text-blue-900",
        );
        target.classList.remove(
          "border",
          "border-slate-200",
          "bg-white",
          "text-slate-700",
        );

        const badge = document.getElementById("gen-period-badge");
        if (badge) {
          const names: Record<string, string> = {
            today: "Hari Ini",
            week: "1 Minggu",
            month: "1 Bulan",
            all: "1 Tahun / Arsip",
          };
          badge.textContent = names[time] || time;
        }
      });
    });

    // Action Generator Buttons
    document
      .getElementById("btn-gen-download-pdf")
      ?.addEventListener("click", generateAndDownloadPDF);
    document
      .getElementById("btn-gen-preview")
      ?.addEventListener("click", openDocumentPreviewModal);
    document
      .getElementById("btn-gen-copy-wa")
      ?.addEventListener("click", copyGeneratedWhatsApp);

    // Modal Action Buttons
    document
      .getElementById("modal-btn-download")
      ?.addEventListener("click", generateAndDownloadPDF);
    document
      .getElementById("modal-btn-close")
      ?.addEventListener("click", closeDocumentPreviewModal);

    // Export & Action Listeners
    document
      .getElementById("btn-export-excel")
      ?.addEventListener("click", downloadExcelCSV);
    document
      .getElementById("sidebar-btn-excel")
      ?.addEventListener("click", downloadExcelCSV);
    document
      .getElementById("sidebar-btn-wa")
      ?.addEventListener("click", copyGeneratedWhatsApp);

    // Inisialisasi Hak Akses & Kelola Poin Siswa (Admin, Kepsek & Waka)
    function canResetPoints(): boolean {
      if (document.body.dataset.sessionIsAdmin === "true") return true;
      const authRaw = localStorage.getItem("auth_civitas");
      let civitas: any = null;
      try {
        if (authRaw) civitas = JSON.parse(authRaw);
      } catch {}
      const authRole =
        document.body.dataset.sessionRole ||
        localStorage.getItem("auth_role") ||
        civitas?.role ||
        "";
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

      return isAdmin || isKepsek || isWaka;
    }

    function requireResetPointsAccess(actionDesc: string): boolean {
      if (canResetPoints()) return true;
      alert(
        `Akses Ditolak: Hanya Admin, Kepala Sekolah, atau Waka Kesiswaan yang dapat ${actionDesc}.`,
      );
      return false;
    }

    function escapePointHtml(str: any): string {
      return escapeHtml(str);
    }

    function getStudentPointDetails() {
      const activeStudents = cachedStudents.filter(
        (s: any) =>
          s.role === "siswa" &&
          !s.className?.toLowerCase().includes("alumni") &&
          !s.className?.toLowerCase().includes("lulus"),
      );

      return activeStudents.map((s: any) => {
        const sid = (s.id || "").trim().toUpperCase();
        const rfid = (s.rfidUid || "").trim().toUpperCase().replace(/\s+/g, "");
        const pts = getStudentPoints(s.rfidUid, s.id, "siswa");

        const deds = Array.isArray(cachedDeductions)
          ? cachedDeductions.filter((d: any) => {
              const dSid = (d.studentId || "").trim().toUpperCase();
              const dRfid = (d.rfidUid || "").trim().toUpperCase().replace(/\s+/g, "");
              return (sid && dSid === sid) || (rfid && dRfid === rfid);
            })
          : [];

        let telatCount = 0;
        let bolosCount = 0;
        let alpaCount = 0;
        deds.forEach((d: any) => {
          const did = String(d.id || "");
          const rsn = String(d.reason || "").toLowerCase();
          if (did.startsWith("DED-ALPA-") || rsn.includes("alpa")) alpaCount++;
          else if (did.startsWith("DED-BOLOS-") || rsn.includes("bolos")) bolosCount++;
          else telatCount++;
        });

        const summaryParts: string[] = [];
        if (alpaCount > 0) summaryParts.push(`Alpa ${alpaCount}x`);
        if (bolosCount > 0) summaryParts.push(`Bolos ${bolosCount}x`);
        if (telatCount > 0) summaryParts.push(`Terlambat ${telatCount}x`);
        const reasonSummary = summaryParts.length
          ? summaryParts.join(", ")
          : `${deds.length}x pelanggaran`;

        return {
          id: s.id,
          rfidUid: s.rfidUid || "",
          name: s.name || "Siswa",
          className: s.className || "-",
          pts,
          reasonSummary,
        };
      });
    }

    let lockedStudentsCache: any[] = [];

    function syncPointRuleInputs() {
      const ruleMap: [string, string, string][] = [
        ["rule-poin-alpa", "poinAlpa", "10"],
        ["rule-poin-bolos", "poinBolos", "10"],
        ["rule-poin-telat-1", "poinTelat1", "2"],
        ["rule-poin-telat-2", "poinTelat2", "3"],
        ["rule-poin-telat-3", "poinTelat3", "5"],
        ["rule-poin-telat-4", "poinTelat4", "30"],
        ["rule-poin-telat-5", "poinTelat5", "40"],
      ];
      ruleMap.forEach(([elId, key, defVal]) => {
        const inp = document.getElementById(elId) as HTMLInputElement | null;
        if (inp && document.activeElement !== inp) {
          inp.value = String(cachedSettings?.[key] ?? defVal);
        }
      });
    }

    function renderPointManagementLists() {
      syncPointRuleInputs();
      const canReset = canResetPoints();
      const details = getStudentPointDetails();

      // 1. Kartu Dibekukan (0 Poin)
      const lockedListEl = document.getElementById("locked-students-list");
      const lockedCountEl = document.getElementById("locked-students-count");
      const btnUnlockAll = document.getElementById(
        "btn-unlock-all-cards",
      ) as HTMLButtonElement | null;
      const lockedSearchEl = document.getElementById(
        "search-locked-students",
      ) as HTMLInputElement | null;

      const allLocked = details.filter((item) => item.pts <= 0);
      lockedStudentsCache = allLocked;

      if (lockedCountEl) {
        lockedCountEl.textContent = `${allLocked.length} siswa terkunci.`;
      }
      if (btnUnlockAll) {
        btnUnlockAll.disabled = !canReset || allLocked.length === 0;
      }

      if (lockedListEl) {
        const qLocked = (lockedSearchEl?.value || "").trim().toLowerCase();
        const filteredLocked = qLocked
          ? allLocked.filter(
              (item) =>
                item.name.toLowerCase().includes(qLocked) ||
                item.className.toLowerCase().includes(qLocked) ||
                item.rfidUid.toLowerCase().includes(qLocked),
            )
          : allLocked;

        if (filteredLocked.length === 0) {
          lockedListEl.innerHTML = `<div class="p-4 text-center text-[11px] text-slate-400">${
            allLocked.length === 0
              ? "Tidak ada kartu siswa yang dibekukan (0 poin)."
              : "Tidak ditemukan siswa dibekukan pada pencarian ini."
          }</div>`;
        } else {
          lockedListEl.innerHTML = filteredLocked
            .map(
              (item) => `
              <div class="p-3 flex items-center justify-between gap-3 hover:bg-rose-50/50 transition-colors">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="material-symbols-outlined text-rose-500 text-lg shrink-0">no_accounts</span>
                  <div class="min-w-0">
                    <p class="text-xs font-semibold text-slate-900 truncate">${escapePointHtml(item.name)}</p>
                    <p class="text-[11px] text-slate-500 truncate">${escapePointHtml(item.className)} • RFID: ${escapePointHtml(item.rfidUid || "-")}</p>
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-[11px] font-mono font-bold text-rose-700">0 Poin</span>
                  <button
                    type="button"
                    data-student-id="${escapePointHtml(item.id)}"
                    data-rfid="${escapePointHtml(item.rfidUid)}"
                    data-name="${escapePointHtml(item.name)}"
                    ${canReset ? "" : "disabled"}
                    class="btn-unlock-single px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Buka Kunci
                  </button>
                </div>
              </div>`,
            )
            .join("");
        }
      }

      // 2. Daftar Reset Poin Siswa (< 100 Poin)
      const resetListEl = document.getElementById("reset-points-list");
      const resetSearchEl = document.getElementById(
        "search-reset-points",
      ) as HTMLInputElement | null;

      if (resetListEl) {
        const reducedStudents = details
          .filter((item) => item.pts < 100)
          .sort((a, b) => a.pts - b.pts);

        const qReset = (resetSearchEl?.value || "").trim().toLowerCase();
        const filteredReset = qReset
          ? reducedStudents.filter(
              (item) =>
                item.name.toLowerCase().includes(qReset) ||
                item.className.toLowerCase().includes(qReset) ||
                item.rfidUid.toLowerCase().includes(qReset),
            )
          : reducedStudents;

        if (filteredReset.length === 0) {
          resetListEl.innerHTML = `<div class="p-8 text-center text-xs text-slate-400">${
            reducedStudents.length === 0
              ? "Seluruh siswa dalam kondisi aman (100 Poin penuh)."
              : "Tidak ditemukan siswa pada pencarian ini."
          }</div>`;
        } else {
          resetListEl.innerHTML = filteredReset
            .map((item) => {
              const badgeCls =
                item.pts === 0
                  ? "text-rose-700"
                  : item.pts < 75
                    ? "text-rose-700"
                    : "text-amber-700";
              return `
              <div class="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
                <div class="min-w-0">
                  <p class="text-xs font-semibold text-slate-900 truncate">${escapePointHtml(item.name)}</p>
                  <p class="text-[11px] text-slate-500 truncate">${escapePointHtml(item.className)} • ${escapePointHtml(item.reasonSummary)}</p>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-[11px] font-mono font-bold ${badgeCls}">${item.pts} Poin</span>
                  <button
                    type="button"
                    data-student-id="${escapePointHtml(item.id)}"
                    data-rfid="${escapePointHtml(item.rfidUid)}"
                    data-name="${escapePointHtml(item.name)}"
                    ${canReset ? "" : "disabled"}
                    class="btn-reset-single px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-[11px] font-semibold border border-amber-200 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Reset
                  </button>
                </div>
              </div>`;
            })
            .join("");
        }
      }
    }

    async function resetSingleStudentPoints(
      studentId: string,
      rfidUid: string,
      studentName: string,
      actionLabel: string,
      btnEl?: HTMLButtonElement | null,
    ) {
      if (!requireResetPointsAccess("mereset poin siswa")) {
        return;
      }
      if (btnEl?.disabled) return;
      if (
        !confirm(
          `${actionLabel} untuk "${studentName}"? Poin kedisiplinan siswa akan dikembalikan ke 100 Poin penuh.`,
        )
      ) {
        return;
      }
      const origText = btnEl?.textContent || "";
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = "Mereset...";
      }
      try {
        const params = new URLSearchParams();
        if (studentId) params.set("studentId", studentId);
        if (rfidUid) params.set("rfid", rfidUid);
        const res = await fetch(`/api/points?${params.toString()}`, {
          method: "DELETE",
        });
        await parseMutationJson(res, "Gagal mereset poin siswa");
        if (typeof (window as any).showToast === "function") {
          (window as any).showToast(
            `${studentName} kembali ke 100 Poin penuh.`,
            "success",
          );
        }
        await updateRekapStats();
      } catch (err: any) {
        alert("Gagal memproses pemutihan poin: " + (err?.message || err));
      } finally {
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.textContent = origText;
        }
      }
    }

    function initResetPointsAuth() {
      const canReset = canResetPoints();
      const btnReset = document.getElementById(
        "btn-reset-points-action",
      ) as HTMLButtonElement | null;
      const authNote = document.getElementById("reset-points-auth-note");

      if (btnReset) {
        if (!canReset) {
          btnReset.disabled = true;
          btnReset.title =
            "Akses ditolak: Hanya Admin, Kepala Sekolah, atau Waka Kesiswaan yang dapat mereset poin.";
          if (authNote) authNote.textContent = "Terkunci (Admin/Kepsek/Waka)";
        } else {
          btnReset.disabled = false;
        }
      }
      const btnSaveRules = document.getElementById(
        "btn-save-point-rules",
      ) as HTMLButtonElement | null;
      if (btnSaveRules) {
        btnSaveRules.disabled = !canReset;
      }
    }

    document
      .getElementById("btn-save-point-rules")
      ?.addEventListener("click", async () => {
        if (!requireResetPointsAccess("mengubah aturan potongan poin")) {
          return;
        }
        const btn = document.getElementById(
          "btn-save-point-rules",
        ) as HTMLButtonElement | null;
        const val = (id: string, def: string) => {
          const v = (document.getElementById(id) as HTMLInputElement | null)
            ?.value;
          const n = Number(v);
          return Number.isFinite(n) && n >= 0 ? String(Math.floor(n)) : def;
        };
        const payload = {
          poinAlpa: val("rule-poin-alpa", "10"),
          poinBolos: val("rule-poin-bolos", "10"),
          poinTelat1: val("rule-poin-telat-1", "2"),
          poinTelat2: val("rule-poin-telat-2", "3"),
          poinTelat3: val("rule-poin-telat-3", "5"),
          poinTelat4: val("rule-poin-telat-4", "30"),
          poinTelat5: val("rule-poin-telat-5", "40"),
        };

        if (btn) {
          btn.disabled = true;
          btn.textContent = "Menyimpan...";
        }
        try {
          const res = await fetch("/api/settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const result = await parseMutationJson(
            res,
            "Gagal menyimpan aturan poin",
          );
          cachedSettings = result.data || { ...cachedSettings, ...payload };
          renderPointManagementLists();
          if (typeof (window as any).showToast === "function") {
            (window as any).showToast(
              "Aturan potongan poin berhasil disimpan!",
              "success",
            );
          }
        } catch (err: any) {
          alert("Gagal menyimpan aturan: " + (err?.message || err));
        } finally {
          if (btn) {
            btn.disabled = !canResetPoints();
            btn.textContent = "Simpan Aturan";
          }
        }
      });

    // Delegasi klik Buka Kunci & Reset per Siswa
    document
      .getElementById("locked-students-list")
      ?.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement | null)?.closest(
          ".btn-unlock-single",
        ) as HTMLButtonElement | null;
        if (!btn || btn.disabled) return;
        resetSingleStudentPoints(
          btn.dataset.studentId || "",
          btn.dataset.rfid || "",
          btn.dataset.name || "Siswa",
          "Buka kunci kartu (0 Poin)",
        );
      });

    document
      .getElementById("reset-points-list")
      ?.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement | null)?.closest(
          ".btn-reset-single",
        ) as HTMLButtonElement | null;
        if (!btn || btn.disabled) return;
        resetSingleStudentPoints(
          btn.dataset.studentId || "",
          btn.dataset.rfid || "",
          btn.dataset.name || "Siswa",
          "Reset poin kedisiplinan",
          btn,
        );
      });

    document
      .getElementById("btn-unlock-all-cards")
      ?.addEventListener("click", async () => {
        if (!requireResetPointsAccess("membuka kunci kartu")) {
          return;
        }
        if (!lockedStudentsCache.length) return;
        if (
          !confirm(
            `Buka kunci semua (${lockedStudentsCache.length}) kartu siswa yang dibekukan (0 Poin)? Poin mereka akan dikembalikan ke 100 Poin penuh.`,
          )
        ) {
          return;
        }
        const btn = document.getElementById(
          "btn-unlock-all-cards",
        ) as HTMLButtonElement | null;
        if (btn) btn.disabled = true;
        try {
          const responses = await Promise.all(
            lockedStudentsCache.map((item) => {
              const params = new URLSearchParams();
              if (item.id) params.set("studentId", item.id);
              if (item.rfidUid) params.set("rfid", item.rfidUid);
              return fetch(`/api/points?${params.toString()}`, {
                method: "DELETE",
              });
            }),
          );
          const results = await Promise.allSettled(
            responses.map((res) =>
              parseMutationJson(res, "Gagal membuka kunci kartu"),
            ),
          );
          const failed = results.find(
            (r): r is PromiseRejectedResult => r.status === "rejected",
          );
          const succeededCount = results.filter(
            (r) => r.status === "fulfilled",
          ).length;
          if (succeededCount > 0) {
            await updateRekapStats();
            if (typeof (window as any).showToast === "function") {
              (window as any).showToast(
                `${succeededCount} kartu siswa berhasil dibuka kuncinya.`,
                "success",
              );
            }
          }
          if (failed) {
            throw failed.reason;
          }
        } catch (err: any) {
          alert("Gagal membuka kunci kartu massal: " + (err?.message || err));
        } finally {
          renderPointManagementLists();
        }
      });

    let pointSearchTimer: ReturnType<typeof setTimeout> | null = null;
    ["search-locked-students", "search-reset-points"].forEach((inputId) => {
      document.getElementById(inputId)?.addEventListener("input", () => {
        if (pointSearchTimer) clearTimeout(pointSearchTimer);
        pointSearchTimer = setTimeout(() => {
          renderPointManagementLists();
        }, 150);
      });
    });

    document
      .getElementById("btn-reset-points-action")
      ?.addEventListener("click", async () => {
        if (!requireResetPointsAccess("mereset seluruh poin siswa")) {
          return;
        }

        if (
          !confirm(
            "Apakah Anda yakin ingin mereset seluruh poin kedisiplinan siswa kembali ke 100 Poin penuh (Pemutihan)? Tindakan ini akan menghapus semua riwayat pemotongan poin aktif.",
          )
        ) {
          return;
        }

        const resetAllBtn = document.getElementById("btn-reset-points-action") as HTMLButtonElement | null;
        if (resetAllBtn?.disabled) return;
        const origResetHtml = resetAllBtn?.innerHTML || "";
        if (resetAllBtn) {
          resetAllBtn.disabled = true;
          resetAllBtn.textContent = "Mereset...";
        }
        try {
          const res = await fetch("/api/points", { method: "DELETE" });
          const result = await parseMutationJson(res, "Gagal mereset poin");
          alert(
            result.message ||
              "Seluruh poin siswa berhasil direset ke 100 Poin default.",
          );
          await updateRekapStats();
        } catch (err: any) {
          alert("Gagal mereset poin: " + (err?.message || err));
        } finally {
          if (resetAllBtn) {
            resetAllBtn.disabled = false;
            resetAllBtn.innerHTML = origResetHtml;
          }
        }
      });

    // Inisialisasi Tab Switcher & Load Data (0ms cache first)
    setupRekapSubnav();
    initResetPointsAuth();
    initTrendRangeSelector();
    loadCachedRekap();
    window.addEventListener("attendance-updated", updateRekapStats);
    window.addEventListener("day-mode-changed", updateRekapStats);
    window.addEventListener("holidays-updated", updateRekapStats);
    updateRekapStats();
}
