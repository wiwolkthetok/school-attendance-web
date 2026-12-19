    import {
      STUDENT_CLASS_OPTIONS,
      findCivitasByRef,
      formatBirthDateIndo,
      getStudentProfileCompletionStatus,
      parseBirthDateToIso,
      renderDefaultAvatarHtml,
      resolveDefaultAvatar,
      validateWhatsAppNumber,
    } from "../../utils/studentProfile";
    import {
      initCard3DOrbitController,
      syncCardProfile,
    } from "../../scripts/card3d";
    import { evaluateStudentSP } from "../../utils/attendanceLogic";
    import { renderRectStamp, renderRoundStamp } from "../../utils/statusStamp";

export function initProfilPage() {
    let allCivitas: any[] = [];
    let allLogs: any[] = [];
    let allPermissions: any[] = [];
    let currentCivitas: any = null;
    let cachedProfileSettings: any = null;
    let authRole = "";
    let authCivitas: any = null;
    let lastStudentDeductionsCount = 0;
    let latestStudentLcdCtx: any = null;
    let prevStudentLcdKey = "";
    let suppressNextLcdDiff = false;

    function isSiswaAccountSession(): boolean {
      const role =
        document.body.dataset.sessionRole ||
        authRole ||
        localStorage.getItem("auth_role") ||
        "";
      const isKepsekOrWaka =
        authCivitas?.tag === "kepsek" || authCivitas?.tag === "waka";
      return !isKepsekOrWaka && role === "siswa";
    }

    function formatShortUid(rawUid: string): string {
      const clean = (rawUid || "").trim().toUpperCase();
      if (!clean) return "-";
      return clean.length === 9
        ? clean.match(/.{1,3}/g)?.join(" ") || clean
        : clean.match(/.{1,4}/g)?.join(" ") || clean;
    }

    const heroRobotCtrl = (() => {
      const shell = document.getElementById("hero-robot-shell");
      if (!shell) {
        return {
          sync: (_detail?: any) => {},
          react: (_detail?: any) => {},
          closePopover: () => {},
          nudge: () => {},
          setTabActive: (_active: boolean) => {},
          setMoodDirect: (
            _statusKey?: string,
            _tone?: string,
            _isLocked?: boolean,
          ) => {},
        };
      }
      const trigger = document.getElementById("btn-hero-robot-interact");
      const popover = document.getElementById("hero-robot-popover");
      const badgeEl = document.getElementById("hero-robot-badge");
      const typedEl = document.getElementById("hero-robot-typed");
      const caretEl = document.getElementById("hero-robot-caret");
      const srEl = document.getElementById("hero-robot-sr");

      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      let typeTimer: ReturnType<typeof setTimeout> | null = null;
      let reactTimer: ReturnType<typeof setTimeout> | null = null;
      let calmTimer: ReturnType<typeof setTimeout> | null = null;
      let autoCloseTimer: ReturnType<typeof setTimeout> | null = null;
      let isPopoverOpen = false;
      let syncedState: any = null;
      let baseMood: { mode: string; tone: string } = {
        mode: "idle",
        tone: "normal",
      };
      let lastAlertSig = "";

      const clearAll = () => {
        if (idleTimer) clearTimeout(idleTimer);
        if (typeTimer) clearTimeout(typeTimer);
        if (reactTimer) clearTimeout(reactTimer);
        if (calmTimer) clearTimeout(calmTimer);
        if (autoCloseTimer) clearTimeout(autoCloseTimer);
        idleTimer = typeTimer = reactTimer = calmTimer = autoCloseTimer = null;
      };

      const resolveRestingMood = (
        statusKey: string,
        tone: string,
        isLocked = false,
      ) => {
        if (statusKey === "bolos" || isLocked)
          return { mode: "cross", tone: "bad" };
        if (statusKey === "alpa") return { mode: "block", tone: "bad" };
        if (statusKey === "terlambat" || tone === "warn")
          return { mode: "warn", tone: "warn" };
        if (statusKey === "izin" || tone === "izin")
          return { mode: "calm", tone: "izin" };
        if (
          statusKey === "hadir" ||
          statusKey === "pulang" ||
          statusKey === "libur" ||
          tone === "happy" ||
          tone === "good" ||
          tone === "holiday"
        ) {
          return { mode: "happy", tone: "happy" };
        }
        return { mode: "idle", tone: "normal" };
      };

      type IdlePhase = "look" | "smile" | "peek" | "cheer" | "rest";
      const PHASE_POOLS: Record<
        string,
        Array<{ phase: IdlePhase; minMs: number; maxMs: number }>
      > = {
        idle: [
          { phase: "look", minMs: 3600, maxMs: 5000 },
          { phase: "smile", minMs: 2200, maxMs: 2800 },
          { phase: "peek", minMs: 2200, maxMs: 2900 },
          { phase: "cheer", minMs: 2000, maxMs: 2600 },
          { phase: "rest", minMs: 1800, maxMs: 2300 },
        ],
        happy: [
          { phase: "smile", minMs: 3200, maxMs: 4200 },
          { phase: "cheer", minMs: 2000, maxMs: 2800 },
          { phase: "look", minMs: 2400, maxMs: 3200 },
        ],
        warn: [
          { phase: "look", minMs: 3600, maxMs: 4600 },
          { phase: "peek", minMs: 1800, maxMs: 2400 },
        ],
        calm: [
          { phase: "rest", minMs: 4200, maxMs: 5400 },
          { phase: "look", minMs: 1900, maxMs: 2500 },
        ],
        block: [
          { phase: "rest", minMs: 3600, maxMs: 4600 },
          { phase: "peek", minMs: 1800, maxMs: 2400 },
        ],
        cross: [
          { phase: "look", minMs: 3200, maxMs: 4000 },
          { phase: "peek", minMs: 1600, maxMs: 2200 },
        ],
      };

      let isTabVisible = true;
      let isInViewport = true;
      let robotObserver: IntersectionObserver | null = null;

      const isRobotActive = () =>
        !document.hidden && isTabVisible && isInViewport;

      const scheduleIdleCycle = (forced?: IdlePhase) => {
        if (idleTimer) clearTimeout(idleTimer);
        if (!isRobotActive() || !shell || isPopoverOpen || reactTimer) return;

        const pool = PHASE_POOLS[baseMood.mode] || PHASE_POOLS.idle;
        const currentPhase = shell.getAttribute(
          "data-hero-idle-phase",
        ) as IdlePhase | null;
        let chosen = pool[0];
        if (forced) {
          chosen = pool.find((p) => p.phase === forced) || {
            phase: forced,
            minMs: 2000,
            maxMs: 2400,
          };
        } else {
          const candidates =
            pool.length > 1
              ? pool.filter((p) => p.phase !== currentPhase)
              : pool;
          chosen =
            candidates[Math.floor(Math.random() * candidates.length)] ||
            pool[0];
        }

        shell.setAttribute("data-hero-idle-phase", chosen.phase);
        const span = Math.max(0, chosen.maxMs - chosen.minMs);
        const delay = chosen.minMs + Math.floor(Math.random() * (span + 1));
        idleTimer = setTimeout(() => scheduleIdleCycle(), delay);
      };

      const syncPauseState = () => {
        const active = isRobotActive();
        if (active) {
          shell?.removeAttribute("data-hero-paused");
          if (!isPopoverOpen && !reactTimer) scheduleIdleCycle();
        } else {
          shell?.setAttribute("data-hero-paused", "true");
          if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = null;
          }
        }
      };

      const startRestingMood = () => {
        if (idleTimer) clearTimeout(idleTimer);
        shell?.setAttribute("data-hero-robot-tone", baseMood.tone);
        shell?.setAttribute("data-hero-robot-mode", baseMood.mode);
        shell?.setAttribute("data-hero-bad-shape", baseMood.mode);
        if (isRobotActive() && !isPopoverOpen) {
          const defaultPhase: IdlePhase =
            baseMood.mode === "happy"
              ? "smile"
              : baseMood.mode === "calm" || baseMood.mode === "block"
                ? "rest"
                : "look";
          scheduleIdleCycle(defaultPhase);
        }
      };

      const typeSpeech = (text: string, onDone?: () => void) => {
        if (typeTimer) clearTimeout(typeTimer);
        if (srEl) srEl.textContent = text;
        if (!typedEl) {
          onDone?.();
          return;
        }
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        if (reduceMotion) {
          typedEl.textContent = text;
          caretEl?.classList.add("hidden");
          onDone?.();
          return;
        }
        let idx = 0;
        typedEl.textContent = "";
        caretEl?.classList.remove("hidden");
        const step = () => {
          idx += 1;
          typedEl.textContent = text.slice(0, idx);
          if (idx >= text.length) {
            caretEl?.classList.add("hidden");
            typeTimer = null;
            onDone?.();
            return;
          }
          typeTimer = setTimeout(step, 26);
        };
        typeTimer = setTimeout(step, 26);
      };

      const applyBadge = (label: string, tone: string = "normal") => {
        if (!badgeEl) return;
        badgeEl.textContent = label || "Ringkasan Siswa";
        const cls =
          tone === "bad"
            ? "text-rose-300"
            : tone === "warn"
              ? "text-amber-300"
              : tone === "happy"
                ? "text-emerald-300"
                : "text-sky-200";
        badgeEl.className = `inline-block text-[10px] font-mono font-bold uppercase tracking-wider ${cls}`;
      };

      const setPopoverOpen = (open: boolean, custom?: any) => {
        isPopoverOpen = open;
        popover?.classList.toggle("hidden", !open);
        trigger?.setAttribute("aria-expanded", open ? "true" : "false");
        if (autoCloseTimer) clearTimeout(autoCloseTimer);
        if (calmTimer) clearTimeout(calmTimer);

        if (open) {
          if (idleTimer) clearTimeout(idleTimer);
          if (reactTimer) clearTimeout(reactTimer);
          const first = currentCivitas?.name
            ? String(currentCivitas.name).split(" ")[0]
            : "Siswa";
          const fallbackMsg =
            document.getElementById("bio-presensi-detail")?.textContent ||
            `Halo, ${first}! Ketuk wajahku lagi untuk menutup.`;
          const msg = custom?.text || syncedState?.summaryText || fallbackMsg;
          const tone =
            custom?.tone || syncedState?.tone || baseMood.tone || "normal";
          const badge =
            custom?.badgeLabel ||
            syncedState?.badgeLabel ||
            document.getElementById("bio-presensi-pill")?.textContent ||
            "Info Profil";

          applyBadge(badge, tone);
          shell?.setAttribute("data-hero-robot-tone", tone);
          shell?.setAttribute("data-hero-robot-mode", "talk");

          typeSpeech(msg, () => {
            if (!isPopoverOpen) return;
            const settleMode =
              baseMood.mode === "block" || baseMood.mode === "cross"
                ? baseMood.mode
                : tone === "warn"
                  ? "warn"
                  : tone === "happy"
                    ? "happy"
                    : "idle";
            shell?.setAttribute("data-hero-robot-mode", settleMode);
            calmTimer = setTimeout(() => startRestingMood(), 1100);
          });

          if (custom?.autoCloseMs && custom.autoCloseMs > 0) {
            autoCloseTimer = setTimeout(() => {
              if (isPopoverOpen) setPopoverOpen(false);
            }, custom.autoCloseMs);
          }
        } else {
          if (typeTimer) clearTimeout(typeTimer);
          caretEl?.classList.add("hidden");
          startRestingMood();
        }
      };

      const react = (detail: any) => {
        if (!detail || !detail.text) return;
        if (detail.openPopover) {
          setPopoverOpen(true, detail);
          return;
        }
        if (idleTimer) clearTimeout(idleTimer);
        if (reactTimer) clearTimeout(reactTimer);
        if (calmTimer) clearTimeout(calmTimer);
        if (srEl) srEl.textContent = detail.text;
        if (isPopoverOpen) {
          setPopoverOpen(true, detail);
          return;
        }
        const tone =
          detail.tone || (baseMood.tone === "bad" ? "bad" : "normal");
        const mode =
          baseMood.mode === "block" || baseMood.mode === "cross"
            ? baseMood.mode
            : tone === "warn"
              ? "warn"
              : tone === "happy"
                ? "happy"
                : "talk";
        shell?.setAttribute("data-hero-robot-tone", tone);
        shell?.setAttribute("data-hero-robot-mode", mode);
        reactTimer = setTimeout(() => {
          reactTimer = null;
          startRestingMood();
        }, detail.durationMs || 2400);
      };

      const sync = (detail: any) => {
        if (!detail || typeof detail !== "object") return;
        syncedState = { ...(syncedState || {}), ...detail };
        baseMood = resolveRestingMood(
          syncedState.statusKey || "belum",
          syncedState.tone || "normal",
          Boolean(syncedState.isLocked),
        );
        if (!isPopoverOpen && !reactTimer) startRestingMood();

        const isUrgent = Boolean(
          syncedState.isLocked ||
          syncedState.spBadge ||
          syncedState.statusKey === "bolos" ||
          syncedState.statusKey === "alpa",
        );
        const alertSig = `${syncedState.studentId || ""}:${syncedState.statusKey || ""}:${syncedState.points ?? ""}:${syncedState.spBadge || ""}`;
        if (isUrgent && alertSig !== lastAlertSig && !isPopoverOpen) {
          lastAlertSig = alertSig;
          react({
            text:
              syncedState.summaryText || "Periksa status poin dan kehadiranmu.",
            badgeLabel: syncedState.badgeLabel,
            tone: baseMood.tone === "bad" ? "bad" : "warn",
            durationMs: 2600,
          });
        }
      };

      const setMoodDirect = (
        statusKey: string,
        tone: string,
        isLocked = false,
      ) => {
        baseMood = resolveRestingMood(statusKey, tone, isLocked);
        if (!isPopoverOpen && !reactTimer) startRestingMood();
      };

      let nudgeRaf = 0;
      const triggerRobotNudge = () => {
        const svg = document.getElementById("hero-robot-svg");
        if (!svg) return;
        svg.classList.remove("hero-robot-nudging");
        if (nudgeRaf) cancelAnimationFrame(nudgeRaf);
        nudgeRaf = requestAnimationFrame(() => {
          svg.classList.add("hero-robot-nudging");
          nudgeRaf = 0;
        });
      };

      trigger?.addEventListener("pointerenter", (e) => {
        if ((e as PointerEvent).pointerType === "touch") return;
        if (!isRobotActive() || isPopoverOpen || reactTimer) return;
        const hoverPhase: IdlePhase =
          baseMood.mode === "idle" || baseMood.mode === "happy"
            ? "cheer"
            : "peek";
        shell?.setAttribute("data-hero-idle-phase", hoverPhase);
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => scheduleIdleCycle(), 1500);
      });

      trigger?.addEventListener("click", (e) => {
        e.stopPropagation();
        triggerRobotNudge();
        setPopoverOpen(!isPopoverOpen);
      });

      document.addEventListener("click", (e) => {
        if (!isPopoverOpen) return;
        const target = e.target as Node | null;
        if (target && !shell?.contains(target)) setPopoverOpen(false);
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && isPopoverOpen) {
          setPopoverOpen(false);
          trigger?.focus();
        }
      });

      if (shell && "IntersectionObserver" in window) {
        robotObserver = new IntersectionObserver(
          (entries) => {
            isInViewport = entries[0]?.isIntersecting ?? true;
            syncPauseState();
          },
          { threshold: 0.05 },
        );
        robotObserver.observe(shell);
      }

      document.addEventListener("visibilitychange", syncPauseState);

      window.addEventListener("beforeunload", () => {
        clearAll();
        robotObserver?.disconnect();
      });
      startRestingMood();

      return {
        sync,
        react,
        setMoodDirect,
        nudge: triggerRobotNudge,
        setTabActive: (active: boolean) => {
          isTabVisible = active;
          syncPauseState();
        },
        togglePopover: () => setPopoverOpen(!isPopoverOpen),
      };
    })();
    (window as any).__heroRobotCtrl = heroRobotCtrl;

    function emitStudentLcdSync(payload: any) {
      if (!isSiswaAccountSession()) return;
      heroRobotCtrl.sync(payload);
    }

    function emitStudentLcdReact(detail: any) {
      if (!isSiswaAccountSession()) return;
      heroRobotCtrl.react(detail);
    }

    function updateHeroRobotMascot(opts: {
      tone: "neutral" | "good" | "warn" | "bad" | "izin" | "holiday";
      statusKey?: string;
    }) {
      heroRobotCtrl.setMoodDirect(opts.statusKey || "belum", opts.tone, false);
    }

    function syncStudentLcdSnapshot(
      points: number,
      ctx: {
        civitas: any;
        civitasLogs: any[];
        todayCivitasLogs: any[];
        civitasPerms: any[];
        activeApprovedPerm: any;
        isHol: boolean;
        holLabel: string | null;
        isAlumni: boolean;
        fromLiveLoad: boolean;
      },
    ) {
      if (!isSiswaAccountSession() || !ctx.civitas) return;
      if (
        authCivitas?.id &&
        ctx.civitas.id &&
        authCivitas.id !== ctx.civitas.id
      )
        return;

      const spInfo = evaluateStudentSP(ctx.civitasLogs, cachedProfileSettings);
      const spBadge = spInfo.spBadge;
      const spSuffix = spBadge ? ` • ${spBadge}` : "";
      const todayPendingPerm = ctx.civitasPerms.find(
        (p: any) => p.status === "Menunggu",
      );
      const latest =
        ctx.todayCivitasLogs.length > 0
          ? ctx.todayCivitasLogs[ctx.todayCivitasLogs.length - 1]
          : null;

      let statusKey = "belum";
      let badgeLabel = "Belum Hadir";
      let statusSentence = "Belum ada tap kartu di gerbang hari ini.";
      let inlineShort = "Belum hadir";
      let tone: "normal" | "happy" | "warn" | "bad" | "izin" = "normal";

      if (ctx.activeApprovedPerm) {
        const cat = ctx.activeApprovedPerm.categoryLabel || "Izin";
        statusKey = "izin";
        badgeLabel = `Izin (${cat})`;
        statusSentence = `Hari ini berstatus Izin (${cat}).`;
        inlineShort = `Izin ${cat}`;
        tone = "izin";
      } else if (latest) {
        if (latest.status === "Bolos") {
          statusKey = "bolos";
          badgeLabel = "Bolos";
          statusSentence = "Tercatat masuk pagi tanpa tap pulang (Bolos).";
          inlineShort = "Bolos";
          tone = "bad";
        } else if (latest.status === "Alpa") {
          statusKey = "alpa";
          badgeLabel = "Alpa";
          statusSentence = "Hari ini tercatat Alpa tanpa keterangan sah.";
          inlineShort = "Alpa";
          tone = "bad";
        } else if (latest.type === "pulang" || latest.status === "Pulang") {
          const wasLate =
            latest.status === "Terlambat" ||
            ctx.todayCivitasLogs.some((l: any) => l.status === "Terlambat");
          statusKey = "pulang";
          badgeLabel = wasLate ? "Pulang (Telat Pagi)" : "Sudah Pulang";
          statusSentence = `Presensi pulang pukul ${latest.time} WIB${wasLate ? " (tadi terlambat masuk)" : ""}.`;
          inlineShort = `Pulang ${String(latest.time || "").slice(0, 5)}`;
          tone = wasLate ? "warn" : "happy";
        } else if (latest.status === "Terlambat") {
          statusKey = "terlambat";
          badgeLabel = "Terlambat";
          statusSentence = `Presensi masuk terlambat pukul ${latest.time} WIB. Jangan lupa tap pulang.`;
          inlineShort = `Telat ${String(latest.time || "").slice(0, 5)}`;
          tone = "warn";
        } else {
          statusKey = "hadir";
          badgeLabel = "Hadir";
          statusSentence = `Hadir tepat waktu pukul ${latest.time} WIB.`;
          inlineShort = `Hadir ${String(latest.time || "").slice(0, 5)}`;
          tone = "happy";
        }
      } else if (ctx.isHol) {
        statusKey = "libur";
        badgeLabel = ctx.holLabel ? `Libur: ${ctx.holLabel}` : "Libur Sekolah";
        statusSentence = `Hari ini ${ctx.holLabel || "libur sekolah"}, tidak ada KBM.`;
        inlineShort = "Libur";
        tone = "happy";
      } else if (ctx.isAlumni) {
        statusKey = "alumni";
        badgeLabel = "Alumni";
        statusSentence = "Status akun terdaftar sebagai alumni.";
        inlineShort = "Alumni";
        tone = "normal";
      } else if (todayPendingPerm) {
        statusSentence = `Belum tap gerbang. Izin ${todayPendingPerm.categoryLabel || "siswa"} menunggu persetujuan.`;
      }

      const isLocked = points <= 0;
      let inlineText = `${inlineShort} • ${points} Poin`;
      let summaryText = `${statusSentence} Sisa ${points} poin disiplin.`;

      if (isLocked) {
        tone = "bad";
        badgeLabel = `${badgeLabel} • Kartu Terkunci`;
        inlineText = "0 Poin • Kartu Terkunci";
        summaryText = `${statusSentence} Kartu RFID terkunci (0 poin). Segera temui guru piket atau wakasis untuk reset.`;
      } else if (spInfo.spBk) {
        tone = "warn";
        badgeLabel = `${badgeLabel}${spSuffix}`;
        inlineText = `${inlineShort} • ${points} P (${spBadge})`;
        summaryText = `${statusSentence} Sisa ${points} poin dengan status ${spBadge}. Segera temui Guru BK.`;
      } else if (spInfo.spWali) {
        tone = "warn";
        badgeLabel = `${badgeLabel}${spSuffix}`;
        inlineText = `${inlineShort} • ${points} P (${spBadge})`;
        summaryText = `${statusSentence} Sisa ${points} poin dengan status ${spBadge}. Segera temui Wali Kelas.`;
      } else if (points < 10) {
        tone = "warn";
        inlineText = `${inlineShort} • Kritis ${points} P`;
        summaryText = `${statusSentence} Poin kritis sisa ${points}, segera temui guru piket.`;
      } else if (points < 50) {
        if (tone === "happy") tone = "warn";
        summaryText = `${statusSentence} Perhatian: sisa ${points} poin disiplin.`;
      } else if (points === 100) {
        summaryText = `${statusSentence} 100 poin disiplin utuh.`;
      }

      const payload = {
        studentId: ctx.civitas.id,
        name: ctx.civitas.name,
        statusKey,
        badgeLabel,
        summaryText,
        inlineText,
        tone,
        points,
        spBadge,
        isLocked,
      };

      const pendingPerms = ctx.civitasPerms.filter(
        (p: any) => p.status === "Menunggu",
      ).length;
      const approvedPerms = ctx.civitasPerms.filter(
        (p: any) => p.status === "Disetujui",
      ).length;

      latestStudentLcdCtx = {
        ...payload,
        className: ctx.civitas.className || "Belum Diisi",
        formattedUid: formatShortUid(ctx.civitas.rfidUid || ""),
        logsCount: ctx.civitasLogs.length,
        deductionsCount: lastStudentDeductionsCount,
        pendingPerms,
        approvedPerms,
      };

      const diffKey = `${statusKey}|${points}|${spBadge || ""}|${ctx.civitas.name}|${ctx.civitas.className || ""}`;
      if (ctx.fromLiveLoad) {
        if (prevStudentLcdKey && prevStudentLcdKey !== diffKey) {
          if (suppressNextLcdDiff) {
            suppressNextLcdDiff = false;
          } else {
            emitStudentLcdReact({
              badgeLabel,
              text: `Status terbaru: ${summaryText}`,
              inlineText,
              tone,
              openPopover: true,
              autoCloseMs: 4500,
            });
          }
        } else {
          suppressNextLcdDiff = false;
        }
        prevStudentLcdKey = diffKey;
      }

      emitStudentLcdSync(payload);
    }

    function reactToTabSwitch(targetId: string) {
      if (!isSiswaAccountSession() || !currentCivitas) return;
      const snap = latestStudentLcdCtx;
      const firstName = (currentCivitas.name || "Siswa").trim().split(/\s+/)[0];
      const pts = snap?.points ?? 100;
      const uidLabel =
        snap?.formattedUid || formatShortUid(currentCivitas.rfidUid || "");

      if (targetId === "sec-biodata") {
        emitStudentLcdReact({
          badgeLabel: "Tab Biodata",
          text: `Biodata ${firstName} (${currentCivitas.className || "Belum Diisi"}). Status hari ini: ${snap?.badgeLabel || "Memuat"}.`,
          inlineText: `Biodata • ${snap?.badgeLabel || "Portal"}`,
          tone: snap?.tone || "normal",
        });
      } else if (targetId === "sec-card") {
        emitStudentLcdReact({
          badgeLabel: "Tab Kartu RFID",
          text: snap?.isLocked
            ? `Kartu RFID ${uidLabel} terkunci karena 0 poin. Temui piket untuk buka kunci.`
            : `Kartu RFID ${uidLabel} siap dipakai, tempelkan 1-3 cm ke scanner gerbang.`,
          inlineText: snap?.isLocked ? "Kartu Terkunci" : `Kartu ${uidLabel}`,
          tone: snap?.isLocked ? "warn" : "happy",
        });
      } else if (targetId === "sec-timeline") {
        emitStudentLcdReact({
          badgeLabel: "Tab Riwayat",
          text: `Riwayat presensi mencatat ${snap?.logsCount ?? 0} log gerbang. Hari ini: ${snap?.badgeLabel || "Belum Hadir"}.`,
          inlineText: `Riwayat (${snap?.logsCount ?? 0} log)`,
          tone: snap?.tone || "normal",
        });
      } else if (targetId === "sec-poin") {
        const msg = snap?.isLocked
          ? "0 poin disiplin, akses gerbang terkunci sampai direset sekolah."
          : snap?.spBadge
            ? `Sisa ${pts} poin dengan status ${snap.spBadge}.`
            : pts === 100
              ? "100 poin disiplin utuh tanpa pengurangan."
              : `Sisa ${pts} poin disiplin (${snap?.deductionsCount ?? 0} catatan).`;
        emitStudentLcdReact({
          badgeLabel: "Tab Poin",
          text: msg,
          inlineText: snap?.spBadge
            ? `${pts} P (${snap.spBadge})`
            : `Poin ${pts}/100`,
          tone: snap?.isLocked || snap?.spBadge || pts < 50 ? "warn" : "happy",
        });
      } else if (targetId === "sec-izin") {
        const pend = snap?.pendingPerms ?? 0;
        const appr = snap?.approvedPerms ?? 0;
        emitStudentLcdReact({
          badgeLabel: "Tab Perizinan",
          text: `Izin siswa: ${pend} menunggu, ${appr} disetujui. Lampirkan foto surat bila mengajukan.`,
          inlineText: `Izin (${pend} menunggu)`,
          tone: "normal",
        });
      }
    }

    function escapeHtml(str: any): string {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

    let isLoadingData = false;
    let loadDataQueued = false;

    async function loadData() {
      if (isLoadingData) {
        loadDataQueued = true;
        return;
      }
      isLoadingData = true;
      try {
        const ts = Date.now();
        const [civRes, logsRes, permRes, schRes, holRes, setRes] =
          await Promise.all([
            fetch(
              "/api/students?" +
                (window.location.search.includes("onboarding=1") ||
                isSiswaAccountSession()
                  ? "fresh=1&"
                  : "") +
                "t=" +
                ts,
            ),
            fetch("/api/attendance/archive?filter=all&t=" + ts),
            fetch("/api/permissions?t=" + ts),
            fetch("/api/schedules?t=" + ts),
            fetch("/api/holidays?active=1&t=" + ts),
            fetch("/api/settings?t=" + ts),
          ]);

        if (civRes.ok) allCivitas = await civRes.json();
        if (logsRes.ok) allLogs = await logsRes.json();
        if (permRes.ok) allPermissions = await permRes.json();
        if (setRes.ok)
          cachedProfileSettings = await setRes
            .json()
            .catch(() => cachedProfileSettings);
        let allSchedules: any[] = [];
        if (schRes.ok) allSchedules = await schRes.json();
        let allHolidays: any[] = [];
        if (holRes.ok) {
          const holJson = await holRes.json();
          if (Array.isArray(holJson?.holidays)) allHolidays = holJson.holidays;
        }

        // Target ID dari URL (?id=GUR-001 atau ?id=STD-001)
        const urlParams = new URLSearchParams(window.location.search);
        let targetId = urlParams.get("id");

        authRole =
          document.body.dataset.sessionRole ||
          localStorage.getItem("auth_role") ||
          "";
        const authCivitasRaw = localStorage.getItem("auth_civitas");
        authCivitas = null;
        try {
          if (authCivitasRaw) authCivitas = JSON.parse(authCivitasRaw);
        } catch {}
        const sessionId = document.body.dataset.sessionId || "";
        if (!authCivitas && sessionId) {
          authCivitas = allCivitas.find((c: any) => c.id === sessionId) || null;
        }

        const isKepsekOrWaka =
          authCivitas &&
          (authCivitas.tag === "kepsek" || authCivitas.tag === "waka");
        const canAccessDashboard =
          document.body.dataset.sessionIsAdmin === "true" ||
          authRole === "admin" ||
          isKepsekOrWaka;

        if (!canAccessDashboard && authCivitas?.id) {
          targetId = authCivitas.id;
        }
        syncStaffBackNav(
          canAccessDashboard,
          authRole === "guru" && !canAccessDashboard,
        );

        if (targetId) {
          currentCivitas = allCivitas.find(
            (c: any) => c.id === targetId || c.rfidUid === targetId,
          );
        }
        if (!currentCivitas && authCivitas) {
          currentCivitas = authCivitas;
        }
        if (!currentCivitas && allCivitas.length > 0) {
          currentCivitas = allCivitas[0];
        }

        renderProfile(true);
        renderAgendas(allSchedules, allHolidays);
      } catch (err) {
        console.error("Gagal memuat profil civitas:", err);
      } finally {
        isLoadingData = false;
        if (loadDataQueued) {
          loadDataQueued = false;
          loadData();
        }
      }
    }

    function renderAgendas(allSchedules: any[], allHolidays: any[] = []) {
      const container = document.getElementById("profil-agenda-list");
      const badge = document.getElementById("profil-agenda-count-badge");
      if (!container) return;

      // Hak Akses: HANYA Guru, Wakasis, Kepala Sekolah, dan Admin yang boleh mengelola agenda. Siswa hanya melihat.
      const isWakaOrKepsek =
        authCivitas?.tag === "waka" ||
        authCivitas?.tag === "kepsek" ||
        (authCivitas?.className &&
          (authCivitas.className.toLowerCase().includes("waka") ||
            authCivitas.className.toLowerCase().includes("kepala sekolah")));

      const isGuruOrAdmin =
        authRole === "guru" ||
        authRole === "admin" ||
        authCivitas?.role === "guru" ||
        authCivitas?.role === "admin";

      const isSiswaViewer =
        authRole === "siswa" ||
        authCivitas?.role === "siswa" ||
        (!isGuruOrAdmin && !isWakaOrKepsek);

      const canManageAgenda =
        !isSiswaViewer && (isGuruOrAdmin || isWakaOrKepsek);

      const manageBtn = document.getElementById("btn-manage-agenda-link");
      if (manageBtn) {
        if (canManageAgenda) {
          manageBtn.classList.remove("hidden");
          manageBtn.classList.add("inline-flex");
        } else {
          manageBtn.classList.add("hidden");
          manageBtn.classList.remove("inline-flex");
        }
      }

      const now = new Date();
      const todayStr = now.toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta",
      });
      const todayDate = new Date(todayStr + "T00:00:00");

      const matchesStudentTarget = (
        rawTarget: string,
        rawStudentClass: string,
      ): boolean => {
        const target = (rawTarget || "").trim().toLowerCase();
        if (
          !target ||
          target === "semua" ||
          target === "semua kelas" ||
          target === "semua siswa" ||
          target === "seluruh siswa" ||
          target === "seluruh sekolah" ||
          target === "all"
        ) {
          return true;
        }
        if (
          /^(dewan guru|guru|guru\s*&\s*staf|staf|admin|tata usaha)$/.test(
            target,
          )
        ) {
          return false;
        }
        const studentClean = (rawStudentClass || "")
          .trim()
          .toLowerCase()
          .replace(/^kelas\s+/, "")
          .trim();
        if (!studentClean) return true;

        const studentTokens = studentClean.split(/\s+/).filter(Boolean);
        const studentGrade =
          studentTokens.find((t) => t === "x" || t === "xi" || t === "xii") ||
          "";

        const parts = target
          .split(/[,;/]+/)
          .map((p) => p.trim())
          .filter(Boolean);
        return parts.some((part) => {
          if (
            part === "semua siswa" ||
            part === "semua kelas" ||
            part === "seluruh sekolah" ||
            part === "semua"
          ) {
            return true;
          }
          const cleanPart = part.replace(/^kelas\s+/, "").trim();
          if (!cleanPart) return false;
          if (cleanPart === studentClean) return true;
          if (/^(xii|xi|x)$/.test(cleanPart)) return cleanPart === studentGrade;
          if (studentTokens.includes(cleanPart)) return true;
          if (cleanPart.includes("akuntansi") && studentTokens.includes("akl"))
            return true;
          if (cleanPart.includes("rekayasa") && studentTokens.includes("rpl"))
            return true;
          const escapedPart = cleanPart.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`(?:^|\\s)${escapedPart}(?:$|\\s)`).test(
            studentClean,
          );
        });
      };

      // Siswa hanya boleh melihat agenda publik yang sudah masuk rentang notifikasi (H-x) dan target kelas yang relevan
      const visibleList = allSchedules.filter((s: any) => {
        if (isSiswaViewer) {
          if (s.visibility === "guru") return false;
          if (
            !matchesStudentTarget(
              s.classTarget || "",
              currentCivitas?.className || "",
            )
          ) {
            return false;
          }

          const leadDays = Number(s.notifyLeadDays ?? 0);
          if (leadDays > 0) {
            const startStr = s.startDate || s.date || "";
            if (startStr) {
              const startDate = new Date(startStr + "T00:00:00");
              const diffDays = Math.ceil(
                (startDate.getTime() - todayDate.getTime()) /
                  (1000 * 60 * 60 * 24),
              );
              if (diffDays > leadDays) return false;
            }
          }
        }
        return true;
      });

      // Pisahkan agenda aktif dan agenda yang sudah selesai di bulan ini
      const activeList: any[] = [];
      const pastList: any[] = [];

      visibleList.forEach((s: any) => {
        const end = s.endDate || s.startDate || s.date || "";
        if (end && end < todayStr) {
          pastList.push(s);
        } else {
          activeList.push(s);
        }
      });

      // Urutkan agenda aktif dari tanggal terdekat, lalu jam mulai
      activeList.sort((a: any, b: any) => {
        const dateA = a.startDate || a.date || "";
        const dateB = b.startDate || b.date || "";
        const comp = dateA.localeCompare(dateB);
        if (comp !== 0) return comp;
        return (a.timeStart || "").localeCompare(b.timeStart || "");
      });

      // Urutkan agenda selesai dari yang paling baru selesai
      pastList.sort((a: any, b: any) => {
        const dateA = a.endDate || a.startDate || a.date || "";
        const dateB = b.endDate || b.startDate || b.date || "";
        const comp = dateB.localeCompare(dateA);
        if (comp !== 0) return comp;
        return (b.timeStart || "").localeCompare(a.timeStart || "");
      });

      const next7Date = new Date(todayDate);
      next7Date.setDate(next7Date.getDate() + 7);
      const next7Str = next7Date.toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta",
      });

      const activeHoliday = allHolidays.find(
        (h: any) =>
          h.isActive !== false &&
          todayStr >= h.startDate &&
          todayStr <= h.endDate,
      );
      const isSundayToday =
        new Date(todayStr + "T12:00:00+07:00").getDay() === 0;
      const isTodayHoliday =
        Boolean(activeHoliday) ||
        isSundayToday ||
        (typeof (window as any).isSchoolHoliday === "function" &&
          (window as any).isSchoolHoliday(todayStr));
      const todayHolidayLabel =
        activeHoliday?.label ||
        (isSundayToday ? "Hari Minggu (Akhir Pekan)" : "Hari Libur Sekolah");

      const upcomingHolidays = allHolidays.filter(
        (h: any) =>
          h.isActive !== false &&
          h.startDate > todayStr &&
          h.startDate <= next7Str,
      );

      const fmtShortDate = (dStr: string) => {
        try {
          return new Date(dStr + "T12:00:00+07:00").toLocaleDateString(
            "id-ID",
            {
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "Asia/Jakarta",
            },
          );
        } catch {
          return dStr;
        }
      };

      let holidayNoticeHtml = "";
      if (isTodayHoliday) {
        holidayNoticeHtml += `
          <div class="p-3.5 rounded-xl bg-rose-50/90 border border-rose-200/80 space-y-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold uppercase text-rose-700">Hari Ini Libur</span>
              <span class="text-[11px] font-mono font-semibold text-rose-700">Tidak Ada KBM</span>
            </div>
            <h4 class="text-xs sm:text-sm font-bold text-rose-950">${escapeHtml(todayHolidayLabel)}</h4>
            <p class="text-[11px] text-rose-700">Presensi siswa diliburkan dan otomatis bebas Alpa.</p>
          </div>
        `;
      }
      if (upcomingHolidays.length > 0) {
        holidayNoticeHtml += upcomingHolidays
          .map((h: any) => {
            const rangeTxt =
              h.startDate === h.endDate
                ? fmtShortDate(h.startDate)
                : `${fmtShortDate(h.startDate)} s/d ${fmtShortDate(h.endDate)}`;
            return `
              <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70 flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="text-[10px] font-bold uppercase text-amber-700">Libur Terdekat</span>
                    <span class="text-[11px] font-mono text-amber-800">${escapeHtml(rangeTxt)}</span>
                  </div>
                  <div class="text-xs font-semibold text-slate-900 truncate mt-0.5">${escapeHtml(h.label)}</div>
                </div>
              </div>
            `;
          })
          .join("");
      }

      const totalCount = activeList.length + pastList.length;
      if (badge) {
        badge.textContent =
          activeList.length > 0
            ? `${activeList.length} Aktif`
            : isTodayHoliday
              ? "Libur"
              : `${totalCount} Agenda`;
      }

      if (totalCount === 0 && !holidayNoticeHtml) {
        container.innerHTML = `
          <div class="py-4 px-4 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3 text-left">
            <span class="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-lg" aria-hidden="true">event_available</span>
            </span>
            <div>
              <p class="text-xs font-bold text-slate-700">Tidak ada agenda kegiatan terdekat</p>
              <p class="text-[11px] text-slate-600 mt-0.5">Jadwal ujian, rapat, atau pengumuman libur sekolah akan tampil di sini.</p>
            </div>
          </div>
        `;
        return;
      }

      const renderCard = (item: any, isPast: boolean) => {
        let catBg = "text-teal-700";
        let catName = "KBM";
        if (item.category === "rapat") {
          catBg = "text-rose-700";
          catName = "Rapat";
        } else if (item.category === "lsp") {
          catBg = "text-purple-700";
          catName = "UKK";
        } else if (item.category === "khusus") {
          catBg = "text-amber-700";
          catName = "Khusus";
        }

        const isMultiDay =
          item.startDate && item.endDate && item.startDate !== item.endDate;
        const dateDisplay = isMultiDay
          ? `${item.startDate} s/d ${item.endDate}`
          : item.date || item.startDate || item.day;
        const isGuruVis = item.visibility === "guru";

        let countdownBadge = "";
        if (isPast) {
          countdownBadge =
            '<span class="text-[10px] font-bold text-slate-500">Selesai</span>';
        } else {
          const startStr = item.startDate || item.date || "";
          const endStr = item.endDate || startStr;
          if (startStr) {
            const startDate = new Date(startStr + "T00:00:00");
            const endDate = new Date((endStr || startStr) + "T00:00:00");
            const diffStart = Math.ceil(
              (startDate.getTime() - todayDate.getTime()) /
                (1000 * 60 * 60 * 24),
            );
            const diffEnd = Math.ceil(
              (endDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24),
            );

            if (diffStart <= 0 && diffEnd >= 0) {
              const label = isMultiDay ? "Berlangsung" : "Hari Ini";
              countdownBadge = `<span class="text-[10px] font-bold text-emerald-700">${label}</span>`;
            } else if (diffStart === 1) {
              countdownBadge =
                '<span class="text-[10px] font-bold text-blue-700">Besok</span>';
            } else if (diffStart > 1) {
              countdownBadge = `<span class="text-[10px] font-bold text-indigo-700">H-${diffStart}</span>`;
            }
          }
        }

        const leadDays = Number(item.notifyLeadDays ?? 0);
        const leadNotice =
          !isSiswaViewer && !isGuruVis && leadDays > 0
            ? `<span class="text-[10px] font-semibold text-slate-600">H-${leadDays} Siswa</span>`
            : "";

        const cardClass = isPast
          ? "p-3.5 rounded-2xl bg-slate-50/50 border border-slate-200/60 opacity-75 hover:opacity-100 hover:bg-white hover:border-slate-300 transition-all space-y-1.5"
          : "p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/70 hover:bg-white hover:border-slate-300 hover:shadow-xs transition-all space-y-1.5";

        const titleClass = isPast
          ? "text-xs font-semibold text-slate-600 leading-snug"
          : "text-xs font-bold text-slate-900 leading-snug";

        return `
          <div class="${cardClass}">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2 flex-wrap text-[10px]">
                <span class="font-bold uppercase ${catBg}">
                  ${catName}
                </span>
                ${countdownBadge ? `<span class="text-slate-300">•</span>${countdownBadge}` : ""}
                ${
                  !isSiswaViewer
                    ? isGuruVis
                      ? '<span class="text-slate-300">•</span><span class="font-bold text-amber-800 flex items-center gap-0.5"><span class="material-symbols-outlined text-[11px]">lock</span>Khusus Guru</span>'
                      : '<span class="text-slate-300">•</span><span class="font-bold text-blue-700">Publik</span>'
                    : ""
                }
                ${leadNotice ? `<span class="text-slate-300">•</span>${leadNotice}` : ""}
                ${isMultiDay ? '<span class="text-slate-300">•</span><span class="font-bold text-purple-700">Multi Hari</span>' : ""}
              </div>
              <span class="text-[11px] font-mono font-bold text-slate-500">
                ${escapeHtml(item.timeStart)} - ${escapeHtml(item.timeEnd)} WIB
              </span>
            </div>
            <h4 class="${titleClass}">
              ${escapeHtml(item.title)}
            </h4>
            <div class="text-[11px] text-slate-500 flex items-center gap-2 pt-0.5">
              <span class="font-medium">📅 ${escapeHtml(dateDisplay)}</span>
              <span class="text-slate-300">•</span>
              <span class="truncate">📍 ${escapeHtml(item.room || "SMK")}</span>
              <span class="text-slate-300">•</span>
              <span class="font-bold text-slate-700 truncate">${escapeHtml(item.classTarget || "Semua")}</span>
            </div>
          </div>
        `;
      };

      let html = activeList.map((item) => renderCard(item, false)).join("");

      if (pastList.length > 0) {
        if (activeList.length > 0) {
          html += `
            <div class="pt-2 pb-1 flex items-center gap-2 text-[10px] font-bold text-slate-400">
              <div class="h-px bg-slate-200/70 flex-1"></div>
              <span>Agenda Selesai</span>
              <div class="h-px bg-slate-200/70 flex-1"></div>
            </div>
          `;
        }
        html += pastList.map((item) => renderCard(item, true)).join("");
      }

      container.innerHTML = holidayNoticeHtml + html;
    }

    function renderProfile(fromLiveLoad = false) {
      if (!currentCivitas) return;

      const isGuru = currentCivitas.role === "guru";
      const isAdmin = currentCivitas.role === "admin";
      const isStaff = isGuru || isAdmin;
      const isAlumni =
        (currentCivitas.className &&
          (currentCivitas.className.toLowerCase().includes("alumni") ||
            currentCivitas.className.toLowerCase().includes("lulus"))) ||
        currentCivitas.category === "alumni";
      const effectiveRole =
        document.body.dataset.sessionRole ||
        authRole ||
        localStorage.getItem("auth_role") ||
        "";
      const isSiswaLoggedIn = effectiveRole === "siswa";
      const isStaffLoggedIn =
        document.body.dataset.sessionIsStaff === "true" ||
        effectiveRole === "guru" ||
        effectiveRole === "admin";

      const sbQuickActions = document.getElementById("sidebar-quick-actions");
      if (sbQuickActions) {
        sbQuickActions.classList.toggle("hidden", isSiswaLoggedIn);
      }
      const bioStaffActions = document.getElementById("bio-staff-actions");
      if (bioStaffActions) {
        bioStaffActions.classList.toggle("hidden", isSiswaLoggedIn);
        bioStaffActions.classList.toggle("flex", !isSiswaLoggedIn);
      }
      const bioStudentFooter = document.getElementById("bio-student-footer");
      if (bioStudentFooter) {
        bioStudentFooter.classList.remove("hidden");
      }
      const btnQuickIzin = document.getElementById("btn-quick-izin");
      if (btnQuickIzin) {
        const hideQuickIzin = !isSiswaLoggedIn || isAlumni;
        btnQuickIzin.classList.toggle("hidden", hideQuickIzin);
        btnQuickIzin.classList.toggle("inline-flex", !hideQuickIzin);
      }
      const topNavIzinBtn = document.getElementById("top-nav-izin-btn");
      if (topNavIzinBtn) {
        const hideTopIzin = !isSiswaLoggedIn || isAlumni;
        topNavIzinBtn.classList.toggle("hidden", hideTopIzin);
      }
      const headerWaBtn = document.getElementById("btn-wa-action");
      if (headerWaBtn) {
        headerWaBtn.classList.toggle("hidden", isSiswaLoggedIn);
        headerWaBtn.classList.toggle("inline-flex", !isSiswaLoggedIn);
      }
      const isWakaOrKepsek =
        authCivitas?.tag === "waka" ||
        authCivitas?.tag === "kepsek" ||
        (authCivitas?.className &&
          (authCivitas.className.toLowerCase().includes("waka") ||
            authCivitas.className.toLowerCase().includes("kepala sekolah")));
      const canEditMasterProfile = authRole === "admin" || isWakaOrKepsek;
      const btnOpenIzin = document.getElementById("btn-open-modal-izin");
      const btnOpenIzinLabel = document.getElementById(
        "btn-open-modal-izin-label",
      );
      const isTeacherIzinAccess = isGuru || authRole === "guru";
      if (btnOpenIzin) {
        btnOpenIzin.classList.toggle(
          "hidden",
          isAlumni && !isTeacherIzinAccess,
        );
      }
      if (btnOpenIzinLabel) {
        btnOpenIzinLabel.textContent = isTeacherIzinAccess
          ? "Konfirmasi Izin"
          : "Ajukan Izin";
      }
      const btnShowcaseIzin = document.getElementById("btn-showcase-izin");
      const bioHeroPointsBtnEl = document.getElementById("bio-hero-points-btn");
      const hideShowcaseIzin = Boolean(isAlumni && !isTeacherIzinAccess);
      if (btnShowcaseIzin) {
        btnShowcaseIzin.classList.toggle("hidden", hideShowcaseIzin);
        btnShowcaseIzin.classList.toggle("flex", !hideShowcaseIzin);
      }
      if (bioHeroPointsBtnEl) {
        bioHeroPointsBtnEl.classList.toggle("col-span-full", hideShowcaseIzin);
      }
      const editProfileBtn = document.getElementById(
        "btn-edit-current-profile",
      );
      if (editProfileBtn) {
        editProfileBtn.classList.toggle("hidden", !canEditMasterProfile);
        editProfileBtn.classList.toggle("inline-flex", canEditMasterProfile);
        editProfileBtn.onclick = canEditMasterProfile
          ? () => {
              window.location.href = "/siswa-guru";
            }
          : null;
      }

      const isGuruOrAdmin =
        authRole === "guru" ||
        authRole === "admin" ||
        authCivitas?.role === "guru" ||
        authCivitas?.role === "admin";
      const isSiswa =
        authRole === "siswa" ||
        authCivitas?.role === "siswa" ||
        (!isGuruOrAdmin && !isWakaOrKepsek);
      const canManageAgenda = !isSiswa && (isGuruOrAdmin || isWakaOrKepsek);

      const manageAgendaBtn = document.getElementById("btn-manage-agenda-link");
      if (manageAgendaBtn) {
        if (canManageAgenda) {
          manageAgendaBtn.classList.remove("hidden");
          manageAgendaBtn.classList.add("inline-flex");
        } else {
          manageAgendaBtn.classList.add("hidden");
          manageAgendaBtn.classList.remove("inline-flex");
        }
      }

      // 1. Data Sidebar Utama Khusus Siswa / Guru / Admin
      const sbAvatar = document.getElementById(
        "sidebar-avatar",
      ) as HTMLImageElement | null;
      const sbName = document.getElementById("sidebar-name");
      const sbRole = document.getElementById("sidebar-role");
      const sbWaBtn = document.getElementById(
        "sidebar-wa-btn",
      ) as HTMLAnchorElement | null;
      const sbWaText = document.getElementById("sidebar-wa-text");
      const sbPointBox = document.getElementById("sidebar-point-box");
      const sbPointBadge = document.getElementById("sidebar-point-badge");

      const isFemale =
        currentCivitas.gender === "P" || currentCivitas.gender === "Perempuan";
      const avatarSrc = resolveDefaultAvatar(currentCivitas.gender);

      if (sbAvatar) sbAvatar.src = avatarSrc;
      if (sbName) sbName.textContent = currentCivitas.name;
      if (sbRole)
        sbRole.textContent = isAdmin
          ? "Administrator"
          : isGuru
            ? "Dewan Guru"
            : currentCivitas.className || "Belum Diisi";

      // Tampilkan atau sesuaikan poin disiplin di sidebar (hanya siswa)
      if (sbPointBox && sbPointBadge) {
        if (isStaff) {
          sbPointBox.classList.add("hidden");
        } else {
          sbPointBox.classList.remove("hidden");
          sbPointBadge.textContent = "100 Poin";
        }
      }

      if (sbWaBtn && sbWaText) {
        if (isAdmin) {
          sbWaBtn.classList.remove("hidden");
          sbWaBtn.classList.add("flex");
          sbWaText.textContent = "Hubungi Admin via WA";
          sbWaBtn.href = `https://wa.me/6281234567890?text=Halo%20Admin%20${encodeURIComponent(currentCivitas.name)}`;
        } else if (isGuru) {
          sbWaBtn.classList.remove("hidden");
          sbWaBtn.classList.add("flex");
          sbWaText.textContent = "Hubungi Guru via WA";
          sbWaBtn.href = `https://wa.me/6281369014432?text=Halo%20Bapak%2FIbu%20${encodeURIComponent(currentCivitas.name)}`;
        } else {
          sbWaText.textContent = "Hubungi Siswa via WA";
          const sbDigits = (currentCivitas.phone || "").replace(/[^0-9]/g, "");
          const sbTargetPhone = sbDigits.startsWith("0")
            ? `62${sbDigits.slice(1)}`
            : sbDigits;
          if (sbTargetPhone) {
            sbWaBtn.classList.remove("hidden");
            sbWaBtn.classList.add("flex");
            sbWaBtn.href = `https://wa.me/${sbTargetPhone}?text=Halo%20${encodeURIComponent(currentCivitas.name)}`;
          } else {
            sbWaBtn.classList.add("hidden");
            sbWaBtn.classList.remove("flex");
          }
        }
      }

      // 3. Section 1 (Biodata)
      const avatarEl = document.getElementById(
        "profile-avatar",
      ) as HTMLImageElement | null;
      const nameEl = document.getElementById("profile-name");
      const headlineEl = document.getElementById("profile-headline");
      const idLabelEl = document.getElementById("profile-id-label");
      const nisnEl = document.getElementById("profile-nisn");
      const regLabelEl = document.getElementById("profile-reg-label");
      const regDateEl = document.getElementById("profile-regdate");
      const btnWaAction = document.getElementById(
        "btn-wa-action",
      ) as HTMLAnchorElement | null;
      const btnWaText = document.getElementById("btn-wa-text");
      const badgeRoleTag = document.getElementById("badge-role-tag");
      const badgeRoleText = document.getElementById("badge-role-text");
      const badgeVerifTag = document.getElementById("badge-verif-tag");
      const badgeVerifText = document.getElementById("badge-verif-text");

      if (avatarEl) avatarEl.src = avatarSrc;
      const topNavAvatar = document.getElementById(
        "top-nav-avatar",
      ) as HTMLImageElement | null;
      if (topNavAvatar) topNavAvatar.src = avatarSrc;
      if (nameEl) nameEl.textContent = currentCivitas.name;
      if (headlineEl) {
        const tag = (currentCivitas.tag || "").toLowerCase();
        const clsLower = (currentCivitas.className || "").toLowerCase();
        headlineEl.textContent =
          tag === "kepsek" || clsLower.includes("kepala sekolah")
            ? "Kepala Sekolah"
            : tag === "waka" ||
                clsLower.includes("waka") ||
                clsLower.includes("wakil")
              ? "Waka Kesiswaan"
              : isAdmin
                ? "Administrator"
                : isGuru
                  ? "Guru"
                  : "Siswa";
      }

      const customIdEl = document.getElementById("profile-custom-id");
      const nisnLabelEl = document.getElementById("profile-nisn-label");
      const cityLabelEl = document.getElementById("profile-city-label");
      const cityEl = document.getElementById("profile-city");

      // Ambil data asli RFID UID dari database (Siswa tetap melihat UID miliknya; Admin terkunci hanya di database)
      const rawUid = (currentCivitas.rfidUid || "").trim().toUpperCase();
      const formattedUid = isAdmin
        ? "Tersimpan di Database"
        : rawUid.length === 9
          ? rawUid.match(/.{1,3}/g)?.join(" ")
          : rawUid.match(/.{1,4}/g)?.join(" ") || rawUid || "-";

      if (idLabelEl) idLabelEl.textContent = "ID RFID";
      if (customIdEl) customIdEl.textContent = formattedUid;
      const showcaseMiniUid = document.getElementById("showcase-mini-uid");
      if (showcaseMiniUid) showcaseMiniUid.textContent = formattedUid;

      if (nisnLabelEl)
        nisnLabelEl.textContent = isAdmin
          ? "NIP Admin"
          : isGuru
            ? "NIP/NUPTK"
            : "NISN";
      if (nisnEl)
        nisnEl.textContent =
          currentCivitas.identifier ||
          (isAdmin
            ? "199001012023011001"
            : isGuru
              ? "198403152009021003"
              : "-");

      if (cityLabelEl) cityLabelEl.textContent = "Alamat";
      if (cityEl)
        cityEl.textContent =
          currentCivitas.address || (isStaff ? "Padang Ratu, Lampung" : "-");

      const bioDetailGrid = document.getElementById("bio-detail-grid");
      const rowRegDate = document.getElementById("row-profile-regdate");
      if (rowRegDate) rowRegDate.classList.toggle("hidden", !isStaffLoggedIn);
      if (bioDetailGrid) {
        bioDetailGrid.classList.toggle("lg:grid-cols-5", isStaffLoggedIn);
        bioDetailGrid.classList.toggle("lg:grid-cols-4", !isStaffLoggedIn);
      }

      const bioClassValEl = document.getElementById("bio-class-value");
      const bioMajorValEl = document.getElementById("bio-major-value");
      const clsStr =
        currentCivitas.className ||
        (isAdmin ? "Administrator" : isGuru ? "Dewan Guru" : "-");
      const clsLower = clsStr.toLowerCase();
      if (bioClassValEl) bioClassValEl.textContent = clsStr;
      if (bioMajorValEl) {
        bioMajorValEl.textContent = isAlumni
          ? "Lulusan / Alumni"
          : isAdmin
            ? "Manajemen Sekolah"
            : isGuru
              ? "Tenaga Pendidik"
              : clsLower.includes("rpl") || currentCivitas.category === "rpl"
                ? "Rekayasa Perangkat Lunak"
                : clsLower.includes("akl") || currentCivitas.category === "akl"
                  ? "Akuntansi & Keuangan"
                  : "Belum Pilih Jurusan";
      }

      if (regLabelEl)
        regLabelEl.textContent = isAdmin
          ? "TMT Admin"
          : isGuru
            ? "TMT Tugas"
            : "Tgl Daftar";
      if (regDateEl)
        regDateEl.textContent = isAdmin
          ? "1 Januari 2020"
          : isGuru
            ? "1 September 2018"
            : "15 Juli 2024";

      const resolvedBirth =
        currentCivitas.birthDate ||
        (isAdmin ? "10 Januari 1990" : isGuru ? "15 Maret 1984" : "-");

      const resolvedEmail =
        currentCivitas.email ||
        (isStaff
          ? `${currentCivitas.name.toLowerCase().replace(/[^a-z0-9]/g, ".")}@smkmaarif.sch.id`
          : "-");

      const resolvedPhone =
        currentCivitas.phone ||
        (isAdmin ? "+62 812-3456-7890" : isGuru ? "+62 813-6901-4432" : "-");

      const bioDetailGender = document.getElementById("bio-detail-gender");
      const bioDetailBirth = document.getElementById("bio-detail-birth");
      const bioDetailEmail = document.getElementById("bio-detail-email");
      const bioDetailPhone = document.getElementById("bio-detail-phone");
      if (bioDetailGender)
        bioDetailGender.textContent =
          currentCivitas.gender === "P"
            ? "Perempuan"
            : currentCivitas.gender === "L"
              ? "Laki-laki"
              : isStaff
                ? isFemale
                  ? "Perempuan"
                  : "Laki-laki"
                : "-";
      if (bioDetailBirth) bioDetailBirth.textContent = resolvedBirth;
      if (bioDetailEmail) bioDetailEmail.textContent = resolvedEmail;
      if (bioDetailPhone) bioDetailPhone.textContent = resolvedPhone;

      if (btnWaAction && btnWaText) {
        if (isStaffLoggedIn) {
          btnWaAction.classList.remove("hidden");
          btnWaAction.classList.add("inline-flex");
          const rawTargetDigits = (
            currentCivitas.phone ||
            (isAdmin
              ? "6281234567890"
              : isGuru
                ? "6281369014432"
                : isStaff
                  ? "6282177889900"
                  : "")
          ).replace(/[^0-9]/g, "");
          const targetPhone = rawTargetDigits.startsWith("0")
            ? `62${rawTargetDigits.slice(1)}`
            : rawTargetDigits;
          if (isAdmin) {
            btnWaText.textContent = "WhatsApp";
            btnWaAction.href = `https://wa.me/${targetPhone}?text=Halo%20Admin%20${encodeURIComponent(currentCivitas.name)}`;
          } else if (isGuru) {
            btnWaText.textContent = "WhatsApp";
            btnWaAction.href = `https://wa.me/${targetPhone}?text=Halo%20Bapak%2FIbu%20${encodeURIComponent(currentCivitas.name)}`;
          } else {
            btnWaText.textContent = "WhatsApp Siswa";
            if (targetPhone) {
              btnWaAction.href = `https://wa.me/${targetPhone}?text=Halo%20${encodeURIComponent(currentCivitas.name)}`;
            } else {
              btnWaAction.classList.add("hidden");
              btnWaAction.classList.remove("inline-flex");
            }
          }
        } else {
          btnWaAction.classList.add("hidden");
          btnWaAction.classList.remove("inline-flex");
        }
      }

      if (badgeRoleTag && badgeRoleText) {
        if (isAdmin) {
          badgeRoleTag.className =
            "inline-flex items-center gap-1.5 text-purple-200 font-bold text-[11px] whitespace-nowrap";
          badgeRoleText.textContent = "Administrator";
        } else if (isGuru) {
          badgeRoleTag.className =
            "inline-flex items-center gap-1.5 text-amber-200 font-bold text-[11px] whitespace-nowrap";
          badgeRoleText.textContent = "Guru Kejuruan";
        } else {
          badgeRoleTag.className = isAlumni
            ? "inline-flex items-center gap-1.5 text-slate-200 font-bold text-[11px] whitespace-nowrap"
            : "inline-flex items-center gap-1.5 text-sky-200 font-bold text-[11px] whitespace-nowrap";
          badgeRoleText.textContent = isAlumni
            ? "Alumni Sekolah"
            : "Siswa Reguler";
        }
      }

      if (badgeVerifTag && badgeVerifText) {
        if (isAdmin) {
          badgeVerifTag.className =
            "inline-flex items-center gap-1.5 text-emerald-300 font-bold text-[11px] whitespace-nowrap";
          badgeVerifText.textContent = "Admin Terverifikasi";
        } else if (isGuru) {
          badgeVerifTag.className =
            "inline-flex items-center gap-1.5 text-emerald-300 font-bold text-[11px] whitespace-nowrap";
          badgeVerifText.textContent = "NUPTK Terverifikasi";
        } else {
          badgeVerifTag.className = isAlumni
            ? "inline-flex items-center gap-1.5 text-slate-200 font-bold text-[11px] whitespace-nowrap"
            : "inline-flex items-center gap-1.5 text-slate-200 font-bold text-[11px] whitespace-nowrap";
          badgeVerifText.textContent = isAlumni
            ? "Alumni Terverifikasi"
            : "Terverifikasi Rombel";
        }
      }

      // Snapshot tiles
      const bioCardStatus = document.getElementById("bio-card-status");
      const bioClassStatus = document.getElementById("bio-class-status");
      const bioPresensiStatus = document.getElementById("bio-presensi-status");
      if (bioCardStatus) bioCardStatus.textContent = formattedUid;
      if (bioClassStatus)
        bioClassStatus.textContent =
          currentCivitas.className ||
          (isAdmin ? "Administrator" : isGuru ? "Dewan Guru" : "Siswa");

      // 4. Section 2 (Kartu RFID Asli) - Sinkronisasi Data 3D Card & Tema Jurusan
      syncCardProfile(currentCivitas, formattedUid, rawUid, isAdmin, isGuru);

      // 5. Section 3 (Linimasa) & Status Presensi Harian
      const civitasLogs = allLogs.filter(
        (l: any) =>
          (l.rfidUid &&
            currentCivitas.rfidUid &&
            l.rfidUid.trim().toUpperCase() ===
              currentCivitas.rfidUid.trim().toUpperCase()) ||
          (l.name &&
            currentCivitas.name &&
            l.name.trim().toLowerCase() ===
              currentCivitas.name.trim().toLowerCase()),
      );
      // Urutkan kronologis ascending agar log paling akhir (terbaru) berada di ujung
      civitasLogs.sort(
        (a: any, b: any) =>
          (a.date || "").localeCompare(b.date || "") ||
          (a.time || "").localeCompare(b.time || ""),
      );
      const civitasPerms = allPermissions.filter(
        (p: any) =>
          p.studentId === currentCivitas.id ||
          (p.name &&
            currentCivitas.name &&
            p.name.trim().toLowerCase() ===
              currentCivitas.name.trim().toLowerCase()) ||
          (p.rfidUid &&
            currentCivitas.rfidUid &&
            p.rfidUid.trim().toUpperCase() ===
              currentCivitas.rfidUid.trim().toUpperCase()),
      );

      const todayStr = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta",
      });
      const todayCivitasLogs = civitasLogs.filter(
        (l: any) => l.date === todayStr,
      );
      const activeApprovedPerm = civitasPerms.find(
        (p: any) =>
          p.status === "Disetujui" &&
          todayStr >= p.startDate &&
          todayStr <= (p.endDate || p.startDate),
      );

      const todayIsHol =
        typeof (window as any).isSchoolHoliday === "function"
          ? (window as any).isSchoolHoliday()
          : new Date().getDay() === 0;
      const todayHolLabel =
        todayIsHol &&
        typeof (window as any).getSchoolHolidayLabel === "function"
          ? (window as any).getSchoolHolidayLabel()
          : null;

      // Status Presensi Snapshot & Panel Hardware Fokus Utama
      const bioPresensiPill = document.getElementById("bio-presensi-pill");
      const bioPresensiIconWrap = document.getElementById(
        "bio-presensi-icon-wrap",
      );
      const bioPresensiIcon = document.getElementById("bio-presensi-icon");
      const bioPresensiDetail = document.getElementById("bio-presensi-detail");
      const showcasePillStatusVal = document.getElementById(
        "showcase-pill-status-val",
      );

      const applyHeroPresensiUI = (opts: {
        title: string;
        pill: string;
        detail: string;
        icon: string;
        tone: "neutral" | "good" | "warn" | "bad" | "izin" | "holiday";
        statusKey?: string;
      }) => {
        const titleClsMap: Record<string, string> = {
          neutral:
            "text-sm sm:text-base font-black text-slate-50 leading-tight",
          good: "text-sm sm:text-base font-black text-emerald-300 leading-tight",
          warn: "text-sm sm:text-base font-black text-amber-300 leading-tight",
          bad: "text-sm sm:text-base font-black text-rose-300 leading-tight",
          izin: "text-sm sm:text-base font-black text-sky-200 leading-tight",
          holiday: "text-sm sm:text-base font-black text-sky-200 leading-tight",
        };
        const pillClsMap: Record<string, string> = {
          neutral:
            "inline-block mt-0.5 text-[10px] font-mono font-bold text-sky-200 shrink-0",
          good: "inline-block mt-0.5 text-[10px] font-mono font-bold text-emerald-300 shrink-0",
          warn: "inline-block mt-0.5 text-[10px] font-mono font-bold text-amber-300 shrink-0",
          bad: "inline-block mt-0.5 text-[10px] font-mono font-bold text-rose-300 shrink-0",
          izin: "inline-block mt-0.5 text-[10px] font-mono font-bold text-sky-200 shrink-0",
          holiday:
            "inline-block mt-0.5 text-[10px] font-mono font-bold text-sky-200 shrink-0",
        };
        const iconWrapMap: Record<string, string> = {
          neutral:
            "w-10 h-10 rounded-xl bg-sky-950/90 text-sky-300 border border-sky-300/30 flex items-center justify-center shrink-0",
          good: "w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-300/40 flex items-center justify-center shrink-0",
          warn: "w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-300/40 flex items-center justify-center shrink-0",
          bad: "w-10 h-10 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-300/40 flex items-center justify-center shrink-0",
          izin: "w-10 h-10 rounded-xl bg-sky-500/20 text-sky-200 border border-sky-300/40 flex items-center justify-center shrink-0",
          holiday:
            "w-10 h-10 rounded-xl bg-sky-500/20 text-sky-200 border border-sky-300/40 flex items-center justify-center shrink-0",
        };

        if (bioPresensiStatus) {
          bioPresensiStatus.textContent = opts.title;
          bioPresensiStatus.className =
            titleClsMap[opts.tone] || titleClsMap.neutral;
        }
        if (bioPresensiPill) {
          bioPresensiPill.textContent = opts.pill;
          bioPresensiPill.className =
            pillClsMap[opts.tone] || pillClsMap.neutral;
        }
        if (bioPresensiIconWrap) {
          bioPresensiIconWrap.className =
            iconWrapMap[opts.tone] || iconWrapMap.neutral;
        }
        if (bioPresensiIcon) bioPresensiIcon.textContent = opts.icon;
        if (bioPresensiDetail) bioPresensiDetail.textContent = opts.detail;
        if (showcasePillStatusVal)
          showcasePillStatusVal.textContent = opts.pill;
        const stampEl = document.getElementById("showcase-attendance-stamp");
        const attendanceCardEl = document.getElementById(
          "showcase-attendance-card",
        );
        if (attendanceCardEl) {
          const cardBgMap: Record<string, string> = {
            neutral: "bg-slate-100/90 border-slate-200/90 text-slate-900",
            good: "bg-emerald-50/90 border-emerald-200 text-emerald-950",
            warn: "bg-amber-50/90 border-amber-200 text-amber-950",
            bad: "bg-rose-50/90 border-rose-200 text-rose-950",
            izin: "bg-violet-50/90 border-violet-200 text-violet-950",
            holiday: "bg-sky-50/90 border-sky-200 text-sky-950",
          };
          const toneStyle = cardBgMap[opts.tone] || cardBgMap.neutral;
          attendanceCardEl.className = `rounded-2xl p-3.5 flex flex-col justify-between min-h-[168px] border shadow-xs select-none transition-colors duration-200 ${toneStyle}`;
        }
        if (stampEl) {
          const sKey =
            opts.statusKey ||
            (opts.tone === "good"
              ? "hadir"
              : opts.tone === "warn"
                ? "terlambat"
                : opts.tone === "bad"
                  ? "bolos"
                  : opts.tone === "izin"
                    ? "izin"
                    : opts.tone === "holiday"
                      ? "libur"
                      : "belum");
          const sLabel =
            sKey === "hadir"
              ? "HADIR"
              : sKey === "terlambat"
                ? "TERLAMBAT"
                : sKey === "bolos"
                  ? "BOLOS"
                  : sKey === "alpa"
                    ? "ALPA"
                    : sKey === "izin"
                      ? "IZIN"
                      : sKey === "sakit"
                        ? "SAKIT"
                        : sKey === "dispensasi"
                          ? "DISPENSASI"
                          : sKey === "libur"
                            ? "LIBUR"
                            : "BELUM";
          stampEl.innerHTML = renderRoundStamp(sLabel, sKey, "w-24 h-24");
        }
        updateHeroRobotMascot({ tone: opts.tone, statusKey: opts.statusKey });
      };

      const showcaseIzinTitle = document.getElementById(
        "showcase-tile-izin-title",
      );
      const showcaseIzinBadge = document.getElementById(
        "showcase-tile-izin-badge",
      );
      const showcaseIzinSub = document.getElementById("showcase-tile-izin-sub");
      const isTeacherIzinMode = isGuru || authRole === "guru";
      const pendingPermsCount = civitasPerms.filter(
        (p: any) => p.status === "Menunggu",
      ).length;
      if (showcaseIzinTitle) {
        showcaseIzinTitle.textContent = isTeacherIzinMode
          ? "Konfirmasi Izin"
          : "Pengajuan Izin";
      }
      if (showcaseIzinBadge) {
        showcaseIzinBadge.textContent = isTeacherIzinMode
          ? "Guru"
          : isAdmin
            ? "Admin"
            : pendingPermsCount > 0
              ? `${pendingPermsCount} Proses`
              : "Ajukan";
      }
      if (showcaseIzinSub) {
        showcaseIzinSub.textContent = isTeacherIzinMode
          ? "Tinjau permohonan"
          : pendingPermsCount > 0
            ? `${pendingPermsCount} menunggu`
            : "Ketuk untuk buka";
      }

      if (activeApprovedPerm) {
        const catLbl = activeApprovedPerm.categoryLabel || "Izin";
        applyHeroPresensiUI({
          title: `Izin (${catLbl})`,
          pill: "Izin Sah",
          detail: `Terkunci izin resmi (${activeApprovedPerm.title || catLbl}).`,
          icon: "description",
          tone: "izin",
          statusKey: "izin",
        });
      } else if (todayCivitasLogs.length > 0) {
        const latest = todayCivitasLogs[todayCivitasLogs.length - 1];
        if (latest.status === "Bolos") {
          applyHeroPresensiUI({
            title: "Bolos",
            pill: "Peringatan",
            detail: "Tercatat hadir pagi tanpa presensi kepulangan.",
            icon: "warning",
            tone: "bad",
            statusKey: "bolos",
          });
        } else if (latest.status === "Alpa") {
          applyHeroPresensiUI({
            title: "Alpa (Tanpa Keterangan)",
            pill: "Alpa",
            detail: "Tidak tercatat hadir tanpa surat izin hingga batas akhir.",
            icon: "block",
            tone: "bad",
            statusKey: "alpa",
          });
        } else if (latest.status === "Hadir" || latest.status === "Pulang") {
          const isOut = latest.type === "pulang" || latest.status === "Pulang";
          applyHeroPresensiUI({
            title: isOut ? "Sudah Pulang" : "Hadir Tepat Waktu",
            pill: isOut ? "Pulang" : "Hadir",
            detail: `Tap ${isOut ? "kepulangan" : "masuk"} tercatat pukul ${latest.time} WIB.`,
            icon: "verified",
            tone: "good",
            statusKey: isOut ? "pulang" : "hadir",
          });
        } else {
          applyHeroPresensiUI({
            title: latest.status,
            pill: "Terlambat",
            detail: `Tercatat tap ${latest.type || "masuk"} pukul ${latest.time} WIB.`,
            icon: "running_with_errors",
            tone: "warn",
            statusKey: "terlambat",
          });
        }
      } else if (todayIsHol) {
        applyHeroPresensiUI({
          title: todayHolLabel ? `Libur (${todayHolLabel})` : "Libur Sekolah",
          pill: "Libur",
          detail: "Hari libur sekolah, tidak ada kegiatan presensi KBM.",
          icon: "beach_access",
          tone: "holiday",
          statusKey: "libur",
        });
      } else if (isAlumni) {
        applyHeroPresensiUI({
          title: "Alumni (Lulus)",
          pill: "Arsip",
          detail: "Akun terdaftar sebagai alumni sekolah.",
          icon: "school",
          tone: "neutral",
          statusKey: "belum",
        });
      } else {
        applyHeroPresensiUI({
          title: "Belum Hadir",
          pill: "Menunggu Tap",
          detail: isGuru
            ? "Belum ada tap kartu pendidik pada hari ini."
            : "Belum ada tap kartu di mesin gerbang sekolah.",
          icon: "schedule",
          tone: "neutral",
          statusKey: "belum",
        });
      }

      // Render Aktivitas Gerbang Terbaru (Maksimal 3 Log) di Tab Utama
      const bioRecentLogsList = document.getElementById("bio-recent-logs-list");
      if (bioRecentLogsList) {
        const recentThree = [...civitasLogs].reverse().slice(0, 3);
        if (recentThree.length === 0) {
          bioRecentLogsList.innerHTML = `
            <p class="text-center text-sm font-semibold text-slate-400 py-6">Belum ada aktifitas</p>
          `;
        } else {
          bioRecentLogsList.innerHTML = recentThree
            .map((log: any) => {
              const sessionTxt = log.type === "pulang" ? "Pulang" : "Masuk";
              return `
                <div class="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 flex items-center justify-between gap-2.5">
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-slate-900 truncate">Presensi ${escapeHtml(sessionTxt)} • ${escapeHtml(log.time || "-")} WIB</p>
                    <p class="text-[11px] text-slate-600 font-mono truncate mt-0.5">${escapeHtml(log.date || "-")}</p>
                  </div>
                  ${renderRectStamp(log.status || "Hadir", log.status || "hadir")}
                </div>
              `;
            })
            .join("");
        }
      }

      const timelineTitleText = document.getElementById("timeline-title-text");
      const timelineCardDesc = document.getElementById("timeline-card-desc");
      const timelineItem1Title = document.getElementById(
        "timeline-item1-title",
      );
      const timelinePresensiBadge = document.getElementById(
        "timeline-presensi-badge",
      );
      const timelinePresensiDesc = document.getElementById(
        "timeline-presensi-desc",
      );
      const timelinePresensiId = document.getElementById(
        "timeline-presensi-id",
      );

      const timelineItem2Title = document.getElementById(
        "timeline-item2-title",
      );
      const timelineIzinBadge = document.getElementById("timeline-izin-badge");
      const timelineIzinDesc = document.getElementById("timeline-izin-desc");
      const timelineItem2Sub = document.getElementById("timeline-item2-sub");

      if (timelineTitleText)
        timelineTitleText.textContent = isGuru
          ? "History Aktivitas & Catatan Pendidik"
          : "History";
      if (timelineCardDesc)
        timelineCardDesc.textContent = isGuru
          ? "Jejak presensi gerbang, verifikasi perizinan, dan riwayat kedatangan."
          : "Jejak presensi gerbang, verifikasi perizinan, dan riwayat presensi kartu.";
      if (timelineItem1Title)
        timelineItem1Title.textContent = isGuru
          ? "Presensi Pendidik Hari Ini"
          : "Presensi Gerbang Hari Ini";

      if (activeApprovedPerm) {
        if (timelinePresensiBadge) {
          timelinePresensiBadge.className = "shrink-0";
          timelinePresensiBadge.innerHTML = renderRoundStamp(
            "IZIN",
            activeApprovedPerm.category || "izin",
            "w-14 h-14 sm:w-16 sm:h-16",
          );
        }
        if (timelinePresensiDesc) {
          timelinePresensiDesc.textContent = `Status Presensi Hari Ini: Izin Resmi (${activeApprovedPerm.categoryLabel || "Izin"}) • Alasan: "${activeApprovedPerm.title}". Terkunci seharian sebagai izin sah.`;
        }
        if (timelinePresensiId)
          timelinePresensiId.textContent = activeApprovedPerm.id;
      } else if (todayCivitasLogs.length > 0) {
        const latest = todayCivitasLogs[todayCivitasLogs.length - 1];
        if (timelinePresensiBadge) {
          const stText = String(latest.status || "Hadir").toUpperCase();
          timelinePresensiBadge.className = "shrink-0";
          timelinePresensiBadge.innerHTML = renderRoundStamp(
            stText,
            latest.status || "hadir",
            "w-14 h-14 sm:w-16 sm:h-16",
          );
        }
        if (timelinePresensiDesc) {
          if (latest.status === "Bolos") {
            timelinePresensiDesc.textContent = `Tercatat presensi masuk pagi namun tidak melakukan presensi kepulangan (Bolos). Detail potongan poin tercatat pada tab Poin Disiplin.`;
          } else if (latest.status === "Alpa") {
            timelinePresensiDesc.textContent = `Tidak hadir di sekolah tanpa keterangan sah hingga batas kepulangan (Alpa).`;
          } else {
            timelinePresensiDesc.textContent = `Tap ${latest.type || "masuk"} pada pukul ${latest.time} WIB • Status: ${latest.status} (Gerbang Utama)`;
          }
        }
        if (timelinePresensiId) timelinePresensiId.textContent = latest.id;
      } else {
        const isHol =
          typeof (window as any).isSchoolHoliday === "function"
            ? (window as any).isSchoolHoliday()
            : new Date().getDay() === 0;
        const holLabel =
          isHol && typeof (window as any).getSchoolHolidayLabel === "function"
            ? (window as any).getSchoolHolidayLabel()
            : null;
        if (timelinePresensiBadge) {
          timelinePresensiBadge.className = "shrink-0";
          timelinePresensiBadge.innerHTML = renderRoundStamp(
            isHol ? "LIBUR" : "BELUM",
            isHol ? "libur" : "belum",
            "w-14 h-14 sm:w-16 sm:h-16",
          );
        }
        if (timelinePresensiDesc) {
          timelinePresensiDesc.textContent = isHol
            ? `Hari ini libur: ${holLabel || "Hari Libur Sekolah"}. Siswa dan guru tidak ada jadwal KBM.`
            : isGuru
              ? "Belum ada pemindaian kartu RFID guru pada hari ini."
              : "Belum ada pemindaian kartu RFID siswa pada hari ini.";
        }
        if (timelinePresensiId)
          timelinePresensiId.textContent = isHol
            ? "LIBUR-SEKOLAH"
            : "MENUNGGU-SCAN";
      }

      if (isGuru) {
        if (timelineItem2Title)
          timelineItem2Title.textContent = "Status Kehadiran & Tugas Pendidik";
        if (timelineIzinBadge) {
          timelineIzinBadge.className = "inline-flex";
          timelineIzinBadge.innerHTML = renderRectStamp("AKTIF", "aktif");
        }
        if (timelineIzinDesc)
          timelineIzinDesc.textContent =
            "Guru aktif bertugas mengajar KBM dan bimbingan kejuruan di sekolah.";
        if (timelineItem2Sub)
          timelineItem2Sub.textContent =
            "Status kedisiplinan guru dipantau melalui Rapor Kinerja Pendidik.";
        const timelineIzinActionsBox = document.getElementById(
          "timeline-izin-actions-box",
        );
        if (timelineIzinActionsBox) {
          timelineIzinActionsBox.innerHTML =
            '<span class="text-[11px] text-slate-500">Presensi pendidik berlaku 1 kali per hari kerja.</span>';
        }
      } else {
        if (timelineItem2Title)
          timelineItem2Title.textContent = "Status Perizinan & Pengajuan Izin";
        const timelineIzinActionsBox = document.getElementById(
          "timeline-izin-actions-box",
        );

        if (civitasPerms.length > 0) {
          const p = civitasPerms[0];
          const status = p.status || "Menunggu";

          if (timelineIzinBadge) {
            timelineIzinBadge.className = "inline-flex";
            const stMap: Record<string, { label: string; key: string }> = {
              Disetujui: { label: "DISETUJUI", key: "disetujui" },
              Selesai: { label: "SELESAI", key: "selesai" },
              Ditolak: { label: "DITOLAK", key: "ditolak" },
            };
            const stItem = stMap[status] || {
              label: "MENUNGGU",
              key: "menunggu",
            };
            timelineIzinBadge.innerHTML = renderRectStamp(
              stItem.label,
              stItem.key,
            );
          }

          if (timelineIzinDesc) {
            timelineIzinDesc.textContent = `${p.title || "Izin"} • ${p.categoryLabel || "Keterangan"} (${p.daysCount || 1} Hari: ${p.startDate} s/d ${p.endDate})`;
          }

          if (timelineItem2Sub) {
            timelineItem2Sub.textContent = `Lampiran: ${p.attachmentNote || "Surat Resmi Sekolah"}`;
          }

          if (timelineIzinActionsBox) {
            const canVerifyTimeline = Boolean(
              authRole === "admin" ||
              authCivitas?.tag === "kepsek" ||
              authCivitas?.tag === "waka",
            );
            timelineIzinActionsBox.innerHTML = `
              <div class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                <span>Status Verifikasi Sekolah:</span>
                <span class="font-bold ${
                  status === "Disetujui"
                    ? "text-emerald-700"
                    : status === "Selesai"
                      ? "text-slate-700"
                      : status === "Ditolak"
                        ? "text-rose-700"
                        : "text-amber-700"
                }">
                  ${status === "Disetujui" ? "✓ Diterima (Disetujui)" : status === "Selesai" ? "✓ Izin Telah Selesai & Diarsipkan" : status === "Ditolak" ? "✗ Tidak Diterima / Ditolak" : "⏳ Menunggu Persetujuan Guru"}
                </span>
              </div>
              ${
                canVerifyTimeline
                  ? `
              <div class="flex items-center gap-1">
                ${
                  status === "Disetujui"
                    ? `
                  <button
                    type="button"
                    class="btn-toggle-perm-status px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[10px] font-bold cursor-pointer transition"
                    data-id="${p.id}"
                    data-status="Selesai"
                    title="Akhiri masa izin dan arsipkan ke riwayat"
                  >
                    ⏹ Selesaikan Izin
                  </button>
                `
                    : `
                  <button
                    type="button"
                    class="btn-toggle-perm-status px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold cursor-pointer transition"
                    data-id="${p.id}"
                    data-status="Disetujui"
                  >
                    ✓ Terima Izin
                  </button>
                `
                }
                <button
                  type="button"
                  class="btn-toggle-perm-status px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold cursor-pointer transition"
                  data-id="${p.id}"
                  data-status="Ditolak"
                >
                  ✗ Tolak Izin
                </button>
              </div>
              `
                  : ""
              }
            `;

            timelineIzinActionsBox
              .querySelectorAll(".btn-toggle-perm-status")
              .forEach((btn) => {
                btn.addEventListener("click", async () => {
                  const pid = (btn as HTMLElement).dataset.id;
                  const newStatus = (btn as HTMLElement).dataset.status;
                  try {
                    const res = await fetch("/api/permissions", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "update_status",
                        id: pid,
                        status: newStatus,
                      }),
                    });
                    if (res.ok) {
                      await loadData();
                    } else {
                      const errData = await res.json().catch(() => ({}));
                      alert(
                        errData.message || "Gagal memperbarui status izin.",
                      );
                    }
                  } catch (err) {
                    console.error("Gagal update status izin:", err);
                    alert(
                      "Terjadi kesalahan koneksi saat memperbarui status izin.",
                    );
                  }
                });
              });
          }
        } else {
          if (timelineIzinBadge) {
            timelineIzinBadge.className = "inline-flex";
            timelineIzinBadge.innerHTML = renderRectStamp("NIHIL", "nihil");
          }
          if (timelineIzinDesc) {
            timelineIzinDesc.textContent =
              "Tidak ada catatan izin aktif. Siswa aktif hadir di kelas.";
          }
          if (timelineItem2Sub) {
            timelineItem2Sub.textContent = "";
            timelineItem2Sub.className = "hidden";
          }
          if (timelineIzinActionsBox) {
            timelineIzinActionsBox.innerHTML = "";
          }
        }
      }

      // Render Riwayat 7 Hari Terakhir (Card Persegi: Hadir, Terlambat, Alpa, Bolos)
      const tlHistoryTitle = document.getElementById("timeline-history-title");
      const tlHistoryBadge = document.getElementById("timeline-history-badge");
      const tlHistoryList = document.getElementById("timeline-history-list");

      const renderTimelineHistoryGrid = (activePts: number) => {
        if (tlHistoryTitle) {
          tlHistoryTitle.textContent = isGuru
            ? "Riwayat Kehadiran 7 Hari Terakhir"
            : `Riwayat 7 Hari Terakhir (${currentCivitas.name.split(" ")[0]})`;
        }

        const wibToday = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date());
        const cutoffMs =
          new Date(`${wibToday}T12:00:00+07:00`).getTime() -
          6 * 24 * 60 * 60 * 1000;
        const wibCutoff = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(cutoffMs));

        const allowedStatusMap: Record<
          string,
          {
            key: string;
            label: string;
            rank: number;
            border: string;
            bg: string;
          }
        > = {
          hadir: {
            key: "hadir",
            label: "HADIR",
            rank: 1,
            border: "border-emerald-200",
            bg: "bg-emerald-50/80",
          },
          terlambat: {
            key: "terlambat",
            label: "TERLAMBAT",
            rank: 2,
            border: "border-amber-200",
            bg: "bg-amber-50/80",
          },
          alpa: {
            key: "alpa",
            label: "ALPA",
            rank: 3,
            border: "border-slate-300",
            bg: "bg-slate-100/90",
          },
          bolos: {
            key: "bolos",
            label: "BOLOS",
            rank: 4,
            border: "border-rose-200",
            bg: "bg-rose-50/80",
          },
        };

        const dailyMap = new Map<
          string,
          {
            date: string;
            key: string;
            label: string;
            rank: number;
            border: string;
            bg: string;
          }
        >();

        for (const log of civitasLogs) {
          const d = String(log?.date || "").trim();
          if (!d || d < wibCutoff || d > wibToday) continue;
          const stKey = String(log?.status || "")
            .trim()
            .toLowerCase();
          const meta = allowedStatusMap[stKey];
          if (!meta) continue;
          const prev = dailyMap.get(d);
          if (!prev || meta.rank >= prev.rank) {
            dailyMap.set(d, { date: d, ...meta });
          }
        }

        const dailyCards = Array.from(dailyMap.values()).sort((a, b) =>
          b.date.localeCompare(a.date),
        );

        if (tlHistoryBadge) {
          tlHistoryBadge.textContent =
            dailyCards.length > 0 ? `${dailyCards.length} Hari` : "0 Hari";
          tlHistoryBadge.className =
            "text-[10px] font-mono font-semibold uppercase text-slate-600 whitespace-nowrap";
        }

        if (!tlHistoryList) return;
        if (dailyCards.length === 0) {
          tlHistoryList.className = "py-10 text-center";
          tlHistoryList.innerHTML =
            '<p class="text-sm sm:text-base font-semibold text-slate-400">Belum ada aktifitas</p>';
          return;
        }

        tlHistoryList.className =
          "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 pt-2.5";
        tlHistoryList.innerHTML = dailyCards
          .map((item) => {
            const dateLabel = (() => {
              try {
                return new Intl.DateTimeFormat("id-ID", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  timeZone: "Asia/Jakarta",
                }).format(new Date(`${item.date}T12:00:00+07:00`));
              } catch {
                return item.date;
              }
            })();
            const footerText = isGuru ? "Aktif" : `Poin ( ${activePts} / 100 )`;
            return `
              <div class="relative aspect-square rounded-2xl border ${item.border} ${item.bg} p-3 pt-4 flex flex-col items-center justify-between text-center select-none">
                <span class="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full border ${item.border} bg-white text-[10px] font-mono font-bold text-slate-700 leading-none whitespace-nowrap">
                  ${escapeHtml(dateLabel)}
                </span>
                <div class="flex-1 flex items-center justify-center">
                  ${renderRoundStamp(item.label, item.key, "w-20 h-20")}
                </div>
                <span class="text-[11px] font-mono font-bold text-slate-700 whitespace-nowrap">
                  ${escapeHtml(footerText)}
                </span>
              </div>
            `;
          })
          .join("");
      };

      renderTimelineHistoryGrid(100);

      // 6. Section 4: Poin Disiplin Siswa
      updatePointsDisplay(civitasLogs, fromLiveLoad).then((points) => {
        const activePts = typeof points === "number" ? points : 100;
        renderTimelineHistoryGrid(activePts);
        if (!isGuru && fromLiveLoad) {
          syncStudentLcdSnapshot(activePts, {
            civitas: currentCivitas,
            civitasLogs,
            todayCivitasLogs,
            civitasPerms,
            activeApprovedPerm,
            isHol: todayIsHol,
            holLabel: todayHolLabel,
            isAlumni,
            fromLiveLoad,
          });
        }
      });

      // 8. Section 6: Pengajuan Permohonan Izin & Riwayat Permohonan Izin Saya
      renderIzinSection(isGuru, civitasPerms);

      if (fromLiveLoad) {
        maybeStartStudentOnboarding();
      }
    }

    async function updatePointsDisplay(
      studentLogs: any[] = [],
      fetchNetwork = true,
    ) {
      if (cachedProfileSettings) {
        const t1 = cachedProfileSettings.poinTelat1 ?? "2";
        const t2 = cachedProfileSettings.poinTelat2 ?? "3";
        const t3 = cachedProfileSettings.poinTelat3 ?? "5";
        const t4 = cachedProfileSettings.poinTelat4 ?? "30";
        const t5 = cachedProfileSettings.poinTelat5 ?? "40";
        const pAlpa = cachedProfileSettings.poinAlpa ?? "10";
        const pBolos = cachedProfileSettings.poinBolos ?? "10";
        const r1 = document.getElementById("rule-radial-1");
        const r2 = document.getElementById("rule-radial-2");
        const r3 = document.getElementById("rule-radial-3");
        const r4 = document.getElementById("rule-radial-4");
        if (r1) r1.textContent = `Potongan -${t1} s/d -${t2} Poin`;
        if (r2) r2.textContent = `Potongan -${t3} s/d -${t4} Poin`;
        if (r3) r3.textContent = `Potongan -${t5} Poin`;
        if (r4) r4.textContent = `Alpa -${pAlpa} Poin • Bolos -${pBolos} Poin`;
      }
      if (!currentCivitas) return;
      const isGuru = currentCivitas.role === "guru";
      const isAdmin = currentCivitas.role === "admin";
      const isStaff = isGuru || isAdmin;

      const studentView = document.getElementById("poin-student-view");
      const guruView = document.getElementById("poin-guru-view");
      const sbPointBox = document.getElementById("sidebar-point-box");
      const sbPointBadge = document.getElementById("sidebar-point-badge");
      const poinDisplayVal = document.getElementById("poin-display-val");
      const circleContainer = document.getElementById("poin-circle-container");
      const poinStatusPill = document.getElementById("poin-status-pill");
      const poinHistoryCount = document.getElementById("poin-history-count");
      const poinHistoryContainer = document.getElementById(
        "poin-history-container",
      );

      const bioMeterLabel = document.getElementById("bio-hero-meter-label");
      const bioPointsBadge = document.getElementById("bio-points-badge");
      const bioPointsTrack = document.getElementById("bio-points-track");
      const bioPointsBar = document.getElementById("bio-points-bar");
      const bioSpChip = document.getElementById("bio-sp-chip");
      const bioClassStatusEl = document.getElementById("bio-class-status");
      const showcasePoinCorner = document.getElementById(
        "showcase-poin-corner",
      );
      const showcaseMiniRapor = document.getElementById(
        "showcase-mini-rapor-grade",
      );
      const topNavPointsChip = document.getElementById("top-nav-points-chip");
      const heroSlidePtsVal = document.getElementById("hero-slide-points-val");
      const heroSlidePtsBar = document.getElementById("hero-slide-points-bar");
      const heroSlideSpChip = document.getElementById("hero-slide-sp-chip");
      const heroSlidePtsDesc = document.getElementById(
        "hero-slide-points-desc",
      );
      const heroSlidePtsLbl = document.getElementById(
        "hero-slide-points-label",
      );
      const btnSlideOpenPoin = document.getElementById("btn-slide-open-poin");
      const bioHeroPointsBtn = document.getElementById(
        "bio-hero-points-btn",
      ) as HTMLButtonElement | null;

      if (btnSlideOpenPoin) {
        btnSlideOpenPoin.classList.toggle("hidden", isStaff);
        btnSlideOpenPoin.classList.toggle("inline-flex", !isStaff);
      }
      if (bioHeroPointsBtn) {
        bioHeroPointsBtn.disabled = isStaff;
        bioHeroPointsBtn.classList.toggle("cursor-pointer", !isStaff);
        bioHeroPointsBtn.classList.toggle("cursor-default", isStaff);
        bioHeroPointsBtn.classList.toggle("hover:bg-[#cfe2fd]", !isStaff);
        bioHeroPointsBtn.classList.toggle("active:scale-[0.98]", !isStaff);
        bioHeroPointsBtn.title = isStaff
          ? "Status civitas terdaftar aktif"
          : "Lihat detail poin disiplin";
      }

      const applyStudentPointsSummary = (
        pts: number,
        spInfo?: {
          spBadge: string | null;
          spWali: boolean;
          spBk: boolean;
        } | null,
      ) => {
        const pct = Math.max(0, Math.min(100, pts));
        const isCritical = pts <= 0 || pts < 10 || Boolean(spInfo?.spBk);
        const isWarn = !isCritical && (Boolean(spInfo?.spWali) || pts < 50);

        if (bioPointsBadge) {
          bioPointsBadge.textContent = `${pts} / 100 Poin`;
          bioPointsBadge.className = isCritical
            ? "text-xs sm:text-sm font-mono font-black text-rose-700"
            : isWarn
              ? "text-xs sm:text-sm font-mono font-black text-amber-800"
              : "text-xs sm:text-sm font-mono font-black text-[#081734]";
        }
        if (bioPointsBar) {
          bioPointsBar.style.width = `${pct}%`;
          bioPointsBar.className = isCritical
            ? "h-full rounded-full bg-rose-500 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
            : isWarn
              ? "h-full rounded-full bg-amber-500 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
              : "h-full rounded-full bg-emerald-500 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]";
        }
        if (showcasePoinCorner) showcasePoinCorner.textContent = `${pts} P`;
        if (showcaseMiniRapor) {
          showcaseMiniRapor.textContent = spInfo?.spBadge
            ? `${pts} P • ${spInfo.spBadge}`
            : `${pts} Poin`;
          showcaseMiniRapor.className = isCritical
            ? "text-xs font-mono font-black text-rose-300 block truncate"
            : isWarn
              ? "text-xs font-mono font-black text-amber-300 block truncate"
              : "text-xs font-mono font-black text-emerald-300 block truncate";
        }
        if (topNavPointsChip) {
          topNavPointsChip.textContent = spInfo?.spBadge
            ? `${pts} P • ${spInfo.spBadge}`
            : `${pts} Poin`;
        }
        if (heroSlidePtsVal) {
          heroSlidePtsVal.textContent = `${pts} / 100 Poin`;
          heroSlidePtsVal.className = isCritical
            ? "font-mono font-black text-rose-300 text-sm"
            : isWarn
              ? "font-mono font-black text-amber-300 text-sm"
              : "font-mono font-black text-emerald-300 text-sm";
        }
        if (heroSlidePtsBar) {
          heroSlidePtsBar.style.width = `${pct}%`;
          heroSlidePtsBar.className = isCritical
            ? "h-full rounded-full bg-rose-400 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
            : isWarn
              ? "h-full rounded-full bg-amber-400 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
              : "h-full rounded-full bg-emerald-400 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]";
        }
      };

      if (isStaff) {
        if (sbPointBox) sbPointBox.classList.add("hidden");
        if (studentView) studentView.classList.add("hidden");
        if (guruView) guruView.classList.remove("hidden");
        if (bioMeterLabel) bioMeterLabel.textContent = "Status Civitas";
        if (bioPointsBadge) bioPointsBadge.classList.add("hidden");
        if (bioPointsTrack) bioPointsTrack.classList.add("hidden");
        if (bioSpChip) bioSpChip.classList.add("hidden");
        if (bioClassStatusEl) bioClassStatusEl.classList.remove("hidden");
        if (showcasePoinCorner) showcasePoinCorner.textContent = "Staff";
        if (showcaseMiniRapor) showcaseMiniRapor.textContent = "Aktif";
        if (topNavPointsChip) topNavPointsChip.textContent = "Staff";
        if (heroSlidePtsLbl) heroSlidePtsLbl.textContent = "Status Civitas";
        if (heroSlidePtsVal) {
          heroSlidePtsVal.textContent = "Aktif";
          heroSlidePtsVal.className =
            "font-mono font-black text-sky-200 text-sm";
        }
        if (heroSlideSpChip) heroSlideSpChip.className = "hidden";
        if (heroSlidePtsBar) {
          heroSlidePtsBar.style.width = "100%";
          heroSlidePtsBar.className =
            "h-full rounded-full bg-sky-400 transition-all duration-300";
        }
        if (heroSlidePtsDesc) {
          heroSlidePtsDesc.textContent =
            "Akun pendidik atau tenaga kependidikan terdaftar aktif.";
        }
        return 100;
      }

      if (sbPointBox) sbPointBox.classList.remove("hidden");
      if (studentView) studentView.classList.remove("hidden");
      if (guruView) guruView.classList.add("hidden");
      if (bioMeterLabel) bioMeterLabel.textContent = "Poin Disiplin";
      if (bioPointsBadge) bioPointsBadge.classList.remove("hidden");
      if (bioPointsTrack) bioPointsTrack.classList.remove("hidden");
      if (bioClassStatusEl) bioClassStatusEl.classList.add("hidden");
      if (heroSlidePtsLbl) heroSlidePtsLbl.textContent = "Skor Saat Ini";

      if (!fetchNetwork) {
        const cachedPts =
          typeof currentCivitas?.points === "number"
            ? currentCivitas.points
            : 100;
        const cachedSp = evaluateStudentSP(studentLogs, cachedProfileSettings);
        applyStudentPointsSummary(cachedPts, cachedSp);
        return cachedPts;
      }

      try {
        const res = await fetch(
          `/api/points?studentId=${currentCivitas.id}&rfid=${currentCivitas.rfidUid}`,
        );
        const summary = await res.json();
        const points = Number(summary.totalPoints ?? 100);
        const deductions = summary.deductions || [];
        lastStudentDeductionsCount = deductions.length;

        // 1. Update Sidebar Badge
        if (sbPointBadge) {
          sbPointBadge.textContent = `${points} Poin`;
          if (points >= 50) {
            sbPointBadge.className =
              "text-emerald-700 font-mono font-bold text-[11px] whitespace-nowrap";
          } else if (points >= 10) {
            sbPointBadge.className =
              "text-amber-700 font-mono font-bold text-[11px] whitespace-nowrap";
          } else {
            sbPointBadge.className =
              "text-rose-700 font-mono font-bold text-[11px] whitespace-nowrap";
          }
        }

        // 2. Update Big Points Circle
        if (poinDisplayVal) poinDisplayVal.textContent = String(points);
        if (circleContainer) {
          const baseCircleCls =
            "w-44 h-44 sm:w-48 sm:h-48 rounded-full border-4 bg-white shadow-sm flex flex-col items-center justify-center text-center p-4 transition-all";
          if (points >= 50) {
            circleContainer.className = `${baseCircleCls} border-emerald-500/30`;
            if (poinDisplayVal)
              poinDisplayVal.className =
                "text-4xl sm:text-5xl font-black text-emerald-600 font-mono leading-none mt-1";
          } else if (points >= 10) {
            circleContainer.className = `${baseCircleCls} border-amber-500/40`;
            if (poinDisplayVal)
              poinDisplayVal.className =
                "text-4xl sm:text-5xl font-black text-amber-700 font-mono leading-none mt-1";
          } else {
            circleContainer.className = `${baseCircleCls} border-rose-500/40`;
            if (poinDisplayVal)
              poinDisplayVal.className =
                "text-4xl sm:text-5xl font-black text-rose-700 font-mono leading-none mt-1";
          }
        }

        // 3. Update Status Pill (plus evaluasi nyata SP Wali / SP BK)
        const spInfo = evaluateStudentSP(studentLogs, cachedProfileSettings);
        applyStudentPointsSummary(points, spInfo);

        const frozenModal = document.getElementById("card-frozen-lock-modal");
        const frozenMeta = document.getElementById("frozen-lock-student-meta");
        if (frozenModal) {
          const shouldFreezeLock =
            points <= 0 &&
            isSiswaAccountSession() &&
            currentCivitas?.role === "siswa" &&
            (!authCivitas?.id || currentCivitas.id === authCivitas.id);
          if (shouldFreezeLock) {
            if (frozenMeta) {
              frozenMeta.textContent = `${currentCivitas.name || "Siswa"} • ${currentCivitas.className || "-"} (0 Poin)`;
            }
            frozenModal.classList.remove("hidden");
            frozenModal.classList.add("flex");
          } else {
            frozenModal.classList.add("hidden");
            frozenModal.classList.remove("flex");
          }
        }
        if (bioSpChip) {
          if (points <= 0) {
            bioSpChip.textContent = "Terkunci";
            bioSpChip.className =
              "absolute top-2.5 right-2.5 text-[10px] font-mono font-bold text-rose-700 whitespace-nowrap";
          } else if (spInfo.spBadge) {
            bioSpChip.textContent = spInfo.spBadge;
            bioSpChip.className =
              "absolute top-2.5 right-2.5 text-[10px] font-mono font-bold text-amber-800 whitespace-nowrap";
          } else {
            bioSpChip.className = "hidden";
          }
        }
        if (points <= 0) {
          heroRobotCtrl.setMoodDirect("bolos", "bad", true);
        } else if (spInfo.spBadge) {
          heroRobotCtrl.setMoodDirect("terlambat", "warn", false);
        }
        if (heroSlideSpChip) {
          if (points <= 0) {
            heroSlideSpChip.textContent = "Terkunci";
            heroSlideSpChip.className =
              "text-[11px] font-mono font-bold text-rose-300 whitespace-nowrap";
          } else if (spInfo.spBadge) {
            heroSlideSpChip.textContent = spInfo.spBadge;
            heroSlideSpChip.className =
              "text-[11px] font-mono font-bold text-amber-300 whitespace-nowrap";
          } else {
            heroSlideSpChip.className = "hidden";
          }
        }
        if (heroSlidePtsDesc) {
          heroSlidePtsDesc.textContent =
            points <= 0
              ? "0 poin disiplin. Kartu terkunci sementara, temui piket atau wakasis."
              : spInfo.spBadge
                ? `Tercatat ${deductions.length} pengurangan (${spInfo.spBadge}). Cek rincian agar tidak berlanjut.`
                : points === 100
                  ? "100 poin disiplin utuh tanpa pelanggaran pada semester berjalan."
                  : `Tercatat ${deductions.length} pengurangan poin pada semester berjalan.`;
        }
        if (poinStatusPill) {
          const spSuffix = spInfo.spBadge ? ` • ${spInfo.spBadge}` : "";
          if (points <= 0) {
            poinStatusPill.className =
              "text-[11px] font-mono font-bold text-rose-700 inline-block";
            poinStatusPill.textContent = `Akses Terkunci${spSuffix}`;
          } else if (spInfo.spBk || points < 10) {
            poinStatusPill.className =
              "text-[11px] font-mono font-semibold text-rose-700 inline-block";
            poinStatusPill.textContent = `${points < 10 ? "Kritis" : "Pembinaan"} (${points} Poin)${spSuffix}`;
          } else if (spInfo.spWali || points < 50) {
            poinStatusPill.className =
              "text-[11px] font-mono font-semibold text-amber-700 inline-block";
            poinStatusPill.textContent = `Peringatan (${points} Poin)${spSuffix}`;
          } else if (points === 100) {
            poinStatusPill.className =
              "text-[11px] font-mono font-semibold text-emerald-700 inline-block";
            poinStatusPill.textContent = "Status: Disiplin (100 Poin)";
          } else {
            poinStatusPill.className =
              "text-[11px] font-mono font-semibold text-blue-700 inline-block";
            poinStatusPill.textContent = `Status: Aktif (${points} Poin)`;
          }
        }

        // 4. Update History Count & Button
        const poinHistoryBtnLabel = document.getElementById(
          "poin-history-btn-label",
        );
        if (poinHistoryBtnLabel) {
          poinHistoryBtnLabel.textContent = `Riwayat (${deductions.length})`;
        }
        if (poinHistoryCount) {
          poinHistoryCount.textContent =
            deductions.length > 0
              ? `${deductions.length} Kali Pengurangan Poin`
              : "0 Pelanggaran (Bersih)";
        }

        // 5. Render History List
        if (poinHistoryContainer) {
          if (deductions.length === 0) {
            poinHistoryContainer.innerHTML = `
              <div class="p-3.5 rounded-lg bg-slate-50/70 border border-slate-200/60 flex items-center gap-3">
                <div class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
                  <span class="material-symbols-outlined text-base">verified</span>
                </div>
                <div class="text-xs space-y-0.5">
                  <p class="font-bold text-slate-800">Catatan Poin Bersih</p>
                  <p class="text-slate-500 text-[11px]">Siswa hadir tepat waktu tanpa catatan pengurangan poin semester ini.</p>
                </div>
              </div>
            `;
          } else {
            poinHistoryContainer.innerHTML = deductions
              .map((d: any, idx: number) => {
                const dedId = String(d.id || "");
                const dedReason = String(d.reason || "").toLowerCase();
                const isAlpaDed =
                  dedId.startsWith("DED-ALPA-") || dedReason.includes("alpa");
                const isBolosDed =
                  dedId.startsWith("DED-BOLOS-") || dedReason.includes("bolos");
                const dedBadgeLabel =
                  d.minutesLate > 0
                    ? `Telat ${d.minutesLate} Mnt`
                    : isAlpaDed
                      ? "Alpa"
                      : isBolosDed
                        ? "Bolos"
                        : "Pelanggaran";
                let formattedDate = d.date;
                try {
                  const parts = d.date.split("-");
                  if (parts.length === 3) {
                    const dObj = new Date(
                      Number(parts[0]),
                      Number(parts[1]) - 1,
                      Number(parts[2]),
                    );
                    formattedDate = dObj.toLocaleDateString("id-ID", {
                      weekday: "long",
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    });
                  }
                } catch {}

                return `
                <div class="p-3.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs hover:border-slate-300 transition-colors space-y-2">
                  <div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2">
                      <span class="w-6 h-6 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-xs font-mono font-bold flex items-center justify-center">
                        #${deductions.length - idx}
                      </span>
                      <span class="text-xs font-bold text-slate-800">${formattedDate}</span>
                      <span class="text-[11px] font-mono text-slate-400">• ${d.time} WIB</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <span class="text-[10px] font-mono font-bold ${d.minutesLate > 0 ? "text-amber-700" : "text-rose-700"}">
                        ${dedBadgeLabel}
                      </span>
                      <span class="text-[10px] font-mono font-bold text-rose-700">
                        -${d.pointsDeducted} Poin
                      </span>
                      <span class="text-[10px] font-mono font-medium text-slate-600">
                        Sisa ${d.remainingPoints ?? "-"} Poin
                      </span>
                    </div>
                  </div>

                  <!-- Alasan / Keterangan Sebab Poin Berkurang -->
                  <div class="p-2 rounded-md bg-slate-50 border border-slate-200/60 text-xs text-slate-600 flex items-start gap-2">
                    <span class="material-symbols-outlined text-rose-500 text-sm shrink-0 mt-0.5">report_problem</span>
                    <div class="min-w-0">
                      <p class="text-[11px] text-slate-600">${escapeHtml(d.reason)}</p>
                    </div>
                  </div>
                </div>
              `;
              })
              .join("");
          }
        }

        // 6. Render Item Linimasa Presensi (Section yang Dipilih User)
        const poinHistoryModal = document.getElementById("poin-history-modal");
        const btnOpenPoinHist = document.getElementById(
          "btn-open-poin-history",
        );
        const btnClosePoinHist = document.getElementById(
          "btn-close-poin-history",
        );
        if (poinHistoryModal && !(poinHistoryModal as any).dataset.bound) {
          (poinHistoryModal as any).dataset.bound = "1";
          const closeModal = () => {
            poinHistoryModal.classList.add("hidden");
            poinHistoryModal.classList.remove("flex");
          };
          btnOpenPoinHist?.addEventListener("click", () => {
            poinHistoryModal.classList.remove("hidden");
            poinHistoryModal.classList.add("flex");
          });
          btnClosePoinHist?.addEventListener("click", closeModal);
          poinHistoryModal.addEventListener("click", (e) => {
            if (e.target === poinHistoryModal) closeModal();
          });
        }
        const tlPoinNode = document.getElementById("timeline-item-poin-node");
        const tlPoinCard = document.getElementById("timeline-poin-card");
        const tlPoinDot = document.getElementById("timeline-poin-dot");
        const tlPoinDotInner = document.getElementById(
          "timeline-poin-dot-inner",
        );
        const tlPoinBadge = document.getElementById("timeline-poin-badge");
        const tlPoinRemaining = document.getElementById(
          "timeline-poin-remaining",
        );
        const tlPoinDetailBox = document.getElementById(
          "timeline-poin-detail-box",
        );

        if (tlPoinNode) {
          if (isGuru) {
            tlPoinNode.classList.add("hidden");
          } else {
            tlPoinNode.classList.remove("hidden");

            if (tlPoinRemaining) {
              tlPoinRemaining.textContent = `Sisa ${points} / 100 Poin`;
            }

            if (deductions.length === 0) {
              if (tlPoinDot)
                tlPoinDot.className =
                  "w-20 h-20 rounded-full bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700";
              if (tlPoinDotInner)
                tlPoinDotInner.className = "material-symbols-outlined text-3xl";
              if (tlPoinCard)
                tlPoinCard.className =
                  "p-4 rounded-2xl bg-slate-50/80 md:bg-white border border-slate-200/80 space-y-2";
              if (tlPoinBadge) {
                tlPoinBadge.textContent = "100 Poin (Utuh)";
                tlPoinBadge.className =
                  "text-[10px] font-mono font-bold uppercase text-emerald-700 whitespace-nowrap";
              }
              if (tlPoinDetailBox) {
                tlPoinDetailBox.innerHTML = `
                  <div class="flex items-center gap-1.5 text-xs text-slate-500 pt-0.5">
                    <span class="material-symbols-outlined text-sm text-emerald-600">check_circle</span>
                    <span>Kehadiran tepat waktu di gerbang tanpa catatan keterlambatan.</span>
                  </div>
                `;
              }
            } else {
              const latest = deductions[0];
              if (tlPoinDot)
                tlPoinDot.className =
                  "w-20 h-20 rounded-full bg-rose-50 border border-rose-200/80 flex items-center justify-center text-rose-700";
              if (tlPoinDotInner)
                tlPoinDotInner.className = "material-symbols-outlined text-3xl";
              if (tlPoinCard)
                tlPoinCard.className =
                  "p-4 rounded-2xl bg-slate-50/80 md:bg-white border border-rose-200/80 space-y-2";
              if (tlPoinBadge) {
                tlPoinBadge.textContent = `-${latest.pointsDeducted} Poin`;
                tlPoinBadge.className =
                  "text-[10px] font-mono font-bold uppercase text-rose-700 whitespace-nowrap";
              }

              let statusAlert = "";
              if (points === 0) {
                statusAlert = `
                  <div class="p-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-2 shadow-xs">
                    <span class="material-symbols-outlined text-sm">block</span>
                    <span>Akses Ditolak: Poin siswa 0 (Terkunci). Silahkan temui Guru Piket atau Wakasis untuk reset poin!</span>
                  </div>
                `;
              } else if (points < 10) {
                statusAlert = `
                  <div class="p-2.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-300 text-xs font-bold flex items-center gap-2 shadow-xs">
                    <span class="material-symbols-outlined text-sm text-amber-700">warning</span>
                    <span>Peringatan LCD: Anda berhasil absen namun poin Anda kurang dari 10. Silahkan temui guru terlebih dahulu!</span>
                  </div>
                `;
              }

              if (tlPoinDetailBox) {
                tlPoinDetailBox.innerHTML = `
                  ${statusAlert}
                  ${deductions
                    .map((d: any) => {
                      let formattedDate = d.date;
                      try {
                        const parts = d.date.split("-");
                        if (parts.length === 3) {
                          const dObj = new Date(
                            Number(parts[0]),
                            Number(parts[1]) - 1,
                            Number(parts[2]),
                          );
                          formattedDate = dObj.toLocaleDateString("id-ID", {
                            weekday: "long",
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          });
                        }
                      } catch {}

                      return `
                      <div class="p-3.5 rounded-xl bg-white border border-rose-200 shadow-xs space-y-2">
                        <div class="flex items-center justify-between gap-2 flex-wrap text-xs">
                          <div class="flex items-center gap-2">
                            <span class="text-rose-700 font-black text-xs">
                              -${d.pointsDeducted} Poin
                            </span>
                            <span class="font-bold text-slate-800">${formattedDate}</span>
                            <span class="text-slate-500 font-mono text-[11px]">• ${d.time} WIB</span>
                          </div>
                          <div class="flex items-center gap-1.5">
                            <span class="text-amber-800 font-bold text-[11px]">
                              Telat ${d.minutesLate} Menit
                            </span>
                            <span class="text-slate-700 font-bold text-[11px] font-mono">
                              Sisa ${d.remainingPoints ?? "-"} Poin
                            </span>
                          </div>
                        </div>

                        <!-- Sebab Pengurangan Poin Sesuai ide.txt -->
                        <div class="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200/60 text-xs text-slate-700 flex items-start gap-2">
                          <span class="material-symbols-outlined text-rose-500 text-base shrink-0 mt-0.5">report_problem</span>
                          <div class="min-w-0">
                            <span class="font-bold text-slate-900 block text-[11px] uppercase tracking-wide">Keterangan Sebab Pengurangan:</span>
                            <p class="text-xs text-slate-800 leading-relaxed font-medium">${escapeHtml(d.reason)}</p>
                          </div>
                        </div>
                      </div>
                    `;
                    })
                    .join("")}
                `;
              }
            }
          }
        }
        return points;
      } catch (err) {
        console.error("Gagal memuat rangkuman poin:", err);
        return 100;
      }
    }

    function renderIzinSection(isGuru: boolean, civitasPerms: any[]) {
      if (!currentCivitas) return;

      const isGuruLoggedIn = authRole === "guru";
      const isTeacherMode = isGuru || isGuruLoggedIn;

      // Update sidebar nav label for Izin
      const sidebarIzinIcon = document.getElementById("sidebar-izin-icon");
      const sidebarIzinTitle = document.getElementById("sidebar-izin-title");
      const sidebarIzinBadge = document.getElementById("sidebar-izin-badge");

      if (sidebarIzinTitle && sidebarIzinIcon && sidebarIzinBadge) {
        if (isTeacherMode) {
          sidebarIzinIcon.textContent = "verified_user";
          sidebarIzinTitle.textContent = "Konfirmasi Izin Siswa";
          sidebarIzinBadge.textContent = "Guru";
          sidebarIzinBadge.className =
            "text-[9px] font-mono font-bold uppercase text-blue-700 whitespace-nowrap";
        } else {
          sidebarIzinIcon.textContent = "edit_document";
          sidebarIzinTitle.textContent = "Izin";
          sidebarIzinBadge.textContent = "Izin";
          sidebarIzinBadge.className =
            "text-[9px] font-mono font-bold uppercase text-slate-600 whitespace-nowrap";
        }
      }

      const panelGuru = document.getElementById("panel-guru-konfirmasi-izin");
      const panelForm = document.getElementById("panel-form-izin-mandiri");
      const panelHist = document.getElementById("panel-my-permissions");

      if (isTeacherMode) {
        if (panelGuru) panelGuru.classList.remove("hidden");
        if (panelForm) panelForm.classList.add("hidden");
        if (panelHist) panelHist.classList.add("hidden");
        renderGuruPermissionsList();
      } else {
        if (panelGuru) panelGuru.classList.add("hidden");
        if (panelForm) panelForm.classList.remove("hidden");
        if (panelHist) panelHist.classList.remove("hidden");
      }

      const nameInput = document.getElementById(
        "form-izin-name",
      ) as HTMLInputElement | null;
      const classInput = document.getElementById(
        "form-izin-class",
      ) as HTMLInputElement | null;
      const jurusanBox = document.getElementById("form-izin-jurusan-box");
      const photoBox = document.getElementById("form-izin-photo-box");
      const headerTitle = document.getElementById("izin-form-header-title");
      const startEl = document.getElementById(
        "form-izin-start-date",
      ) as HTMLInputElement | null;
      const endEl = document.getElementById(
        "form-izin-end-date",
      ) as HTMLInputElement | null;
      const daysText = document.getElementById("form-izin-days-text");

      if (nameInput) nameInput.value = currentCivitas.name;
      if (classInput)
        classInput.value =
          currentCivitas.className || (isGuru ? "Dewan Guru" : "-");
      if (headerTitle)
        headerTitle.textContent = isGuru
          ? "Formulir Pengajuan Izin Pendidik"
          : "Pengajuan Izin";

      if (isGuru) {
        if (jurusanBox) jurusanBox.classList.add("hidden");
        if (photoBox) photoBox.classList.add("hidden");
      } else {
        if (jurusanBox) jurusanBox.classList.add("hidden");
        if (photoBox) photoBox.classList.remove("hidden");

        // Preset jurusan checkbox berdasarkan rombel civitas jika belum ada yang terpilih
        const cbRpl = document.getElementById(
          "cb-jurusan-rpl",
        ) as HTMLInputElement | null;
        const cbAkl = document.getElementById(
          "cb-jurusan-akl",
        ) as HTMLInputElement | null;
        const cat = (
          currentCivitas.category ||
          currentCivitas.className ||
          ""
        ).toLowerCase();
        if (cbRpl && cbAkl && !cbRpl.checked && !cbAkl.checked) {
          if (cat.includes("rpl")) cbRpl.checked = true;
          else if (cat.includes("akl")) cbAkl.checked = true;
        }
      }

      const todayStr = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta",
      });
      if (startEl && !startEl.value) startEl.value = todayStr;
      if (endEl && !endEl.value) endEl.value = todayStr;
      if (daysText && !daysText.textContent) daysText.textContent = "1 Hari";

      // Render Riwayat Pengajuan Izin Civitas Ini
      const myPermContainer = document.getElementById(
        "my-permissions-container",
      );
      if (myPermContainer) {
        if (civitasPerms.length === 0) {
          myPermContainer.innerHTML = `
            <div class="p-6 rounded-xl bg-slate-50 border border-slate-200/80 text-center text-xs text-slate-500">
              <span class="material-symbols-outlined text-3xl text-slate-400 block mb-1">note_alt</span>
              Belum ada riwayat permohonan izin yang diajukan. Silahkan isi formulir di atas untuk mengajukan izin baru.
            </div>
          `;
        } else {
          myPermContainer.innerHTML = civitasPerms
            .map((p: any) => {
              const isMenunggu = (p.status || "Menunggu") === "Menunggu";
              const isDisetujui = p.status === "Disetujui";
              const isSelesai = p.status === "Selesai";

              const statusBadge = isMenunggu
                ? renderRectStamp("MENUNGGU", "menunggu")
                : isDisetujui
                  ? renderRectStamp("DISETUJUI", "disetujui")
                  : isSelesai
                    ? renderRectStamp("SELESAI", "selesai")
                    : renderRectStamp("DITOLAK", "ditolak");

              const isSakit = p.category === "sakit";
              const isDisp = p.category === "dispensasi";
              const catIcon = isSakit
                ? "medical_services"
                : isDisp
                  ? "assignment_turned_in"
                  : "family_restroom";
              const catBadgeBg = isSakit
                ? "bg-amber-50 text-amber-700 border-amber-200/80"
                : isDisp
                  ? "bg-purple-50 text-purple-700 border-purple-200/80"
                  : "bg-blue-50 text-blue-700 border-blue-200/80";
              const catTextCls = isSakit
                ? "text-amber-700"
                : isDisp
                  ? "text-purple-700"
                  : "text-blue-700";
              const catLabel = isSakit
                ? "Sakit"
                : isDisp
                  ? "Dispensasi"
                  : "Keluarga";

              return `
              <div class="p-4 sm:p-4.5 rounded-xl bg-white border border-slate-200/80 hover:border-slate-300 transition-all space-y-3 shadow-xs" id="perm-card-${p.id}">
                <div class="flex items-start justify-between gap-3 flex-wrap">
                  <div class="flex items-start gap-3 min-w-0">
                    <div class="w-10 h-10 rounded-xl ${catBadgeBg} border flex items-center justify-center shrink-0 mt-0.5">
                      <span class="material-symbols-outlined text-lg">${catIcon}</span>
                    </div>
                    <div class="space-y-1 min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-[10px] font-semibold text-slate-400">${escapeHtml(p.id)}</span>
                        <span class="text-[10px] font-bold ${catTextCls}">${catLabel}</span>
                        ${statusBadge}
                        ${p.jurusan ? `<span class="text-[10px] font-bold text-blue-700 uppercase">${escapeHtml(p.jurusan)}</span>` : ""}
                      </div>
                      <h4 class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(p.title || "Alasan Permohonan Izin")}</h4>
                      <p class="text-[11px] text-slate-500 font-mono">
                        Rentang: <strong class="text-slate-700">${escapeHtml(p.startDate)}</strong> s/d <strong class="text-slate-700">${escapeHtml(p.endDate || p.startDate)}</strong> (${p.daysCount || 1} Hari)
                      </p>
                    </div>
                  </div>

                  <!-- Aksi: Edit & Batalkan/Hapus khusus status Menunggu -->
                  <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                    ${
                      isMenunggu
                        ? `
                      <button
                        type="button"
                        class="btn-edit-my-perm px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                        data-id="${p.id}"
                      >
                        <span class="material-symbols-outlined text-sm text-slate-500">edit</span>
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        class="btn-delete-my-perm px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                        data-id="${p.id}"
                      >
                        <span class="material-symbols-outlined text-sm">delete</span>
                        <span>Batalkan</span>
                      </button>
                    `
                        : `
                      <span class="text-[10px] font-semibold text-slate-500 whitespace-nowrap">
                        Terkunci
                      </span>
                    `
                    }
                  </div>
                </div>

                <!-- Info Verifikator Guru Resmi -->
                ${
                  p.approvedBy
                    ? `
                  <div class="p-2.5 rounded-lg ${isDisetujui ? "bg-emerald-50/70 border border-emerald-200/80 text-emerald-900" : "bg-rose-50/70 border border-rose-200/80 text-rose-900"} text-xs font-semibold flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-1.5">
                      <span class="material-symbols-outlined text-sm ${isDisetujui ? "text-emerald-600" : "text-rose-600"}">${isDisetujui ? "verified" : "cancel"}</span>
                      <span>${isDisetujui ? "Disetujui oleh:" : "Ditolak oleh:"} <strong>${escapeHtml(p.approvedBy)}</strong></span>
                    </div>
                    ${p.approvedAt ? `<span class="text-[10px] font-normal text-slate-500">${new Date(p.approvedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} WIB</span>` : ""}
                  </div>
                `
                    : isMenunggu
                      ? `
                  <div class="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/70 text-amber-900 text-xs font-medium flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-sm text-amber-600">hourglass_top</span>
                    <span>Menunggu peninjauan dan persetujuan dari dewan guru / wali kelas.</span>
                  </div>
                `
                      : ""
                }

                ${
                  p.photoProof
                    ? `
                  <div class="pt-2 border-t border-slate-100 flex items-center gap-3">
                    <a href="${p.photoProof}" target="_blank" class="block shrink-0 rounded-lg overflow-hidden border border-slate-200 w-16 h-12 bg-slate-100 hover:opacity-80 transition" title="Lihat Foto Bukti">
                      <img src="${p.photoProof}" alt="Bukti Surat" class="w-full h-full object-cover" />
                    </a>
                    <div class="text-[11px] text-slate-500">
                      <p class="font-bold text-slate-700">Foto Surat Bukti / Dispensasi Terlampir</p>
                      <a href="${p.photoProof}" target="_blank" class="text-blue-600 hover:underline">Perbesar / Unduh Berkas Bukti ↗</a>
                    </div>
                  </div>
                `
                    : ""
                }
              </div>
            `;
            })
            .join("");

          // Pasang handler tombol edit & delete
          myPermContainer
            .querySelectorAll(".btn-edit-my-perm")
            .forEach((btn) => {
              btn.addEventListener("click", () => {
                const pid = (btn as HTMLElement).dataset.id;
                const targetPerm = civitasPerms.find((x: any) => x.id === pid);
                if (targetPerm) startEditPerm(targetPerm);
              });
            });

          myPermContainer
            .querySelectorAll(".btn-delete-my-perm")
            .forEach((btn) => {
              btn.addEventListener("click", async () => {
                const pid = (btn as HTMLElement).dataset.id;
                if (
                  !confirm(
                    `Batalkan dan hapus permohonan izin dengan ID ${pid}?`,
                  )
                )
                  return;
                try {
                  const res = await fetch(`/api/permissions?id=${pid}`, {
                    method: "DELETE",
                  });
                  if (res.ok) {
                    suppressNextLcdDiff = true;
                    await loadData();
                    alert("Permohonan izin berhasil dibatalkan / dihapus.");
                    emitStudentLcdReact({
                      badgeLabel: "Izin Dibatalkan",
                      text: "Permohonan izin telah dibatalkan dan dihapus.",
                      inlineText: "Izin dibatalkan",
                      tone: "normal",
                      openPopover: true,
                      autoCloseMs: 4000,
                    });
                  } else {
                    const errData = await res.json().catch(() => ({}));
                    alert(
                      errData.message || "Gagal membatalkan permohonan izin.",
                    );
                  }
                } catch (err) {
                  console.error("Gagal hapus izin:", err);
                  alert("Terjadi kesalahan saat membatalkan izin.");
                }
              });
            });
        }
      }
    }

    let activeCategoryGuru = "all";
    let searchQueryGuru = "";

    function renderGuruPermissionsList() {
      const container = document.getElementById(
        "guru-permissions-confirm-list",
      );
      const pendingBadge = document.getElementById("badge-guru-pending-count");
      const approvedBadge = document.getElementById(
        "badge-guru-approved-count",
      );
      if (!container) return;

      // Ambil permohonan siswa (non-guru)
      const allStudentPerms = allPermissions.filter((p: any) => {
        const civ = allCivitas.find((c: any) => c.id === p.studentId);
        return !civ || civ.role !== "guru";
      });

      // Update counters
      const pendingCount = allStudentPerms.filter(
        (p: any) => p.status === "Menunggu",
      ).length;
      const approvedCount = allStudentPerms.filter(
        (p: any) => p.status === "Disetujui",
      ).length;
      if (pendingBadge) {
        pendingBadge.textContent = `${pendingCount} Menunggu`;
        pendingBadge.className =
          pendingCount > 0
            ? "text-xs font-semibold text-amber-700 whitespace-nowrap"
            : "text-xs font-semibold text-emerald-700 whitespace-nowrap";
      }
      if (approvedBadge) {
        approvedBadge.textContent = `${approvedCount} Disetujui`;
        approvedBadge.className =
          "text-xs font-semibold text-emerald-700 whitespace-nowrap";
      }

      // Kategori counters
      const countAll = allStudentPerms.length;
      const countSakit = allStudentPerms.filter(
        (p: any) => p.category === "sakit",
      ).length;
      const countDisp = allStudentPerms.filter(
        (p: any) => p.category === "dispensasi",
      ).length;
      const countKel = allStudentPerms.filter(
        (p: any) => p.category === "keluarga" || p.category === "izin",
      ).length;

      const elCountAll = document.getElementById("cat-count-all");
      const elCountSakit = document.getElementById("cat-count-sakit");
      const elCountDisp = document.getElementById("cat-count-dispensasi");
      const elCountKel = document.getElementById("cat-count-keluarga");
      if (elCountAll) elCountAll.textContent = String(countAll);
      if (elCountSakit) elCountSakit.textContent = String(countSakit);
      if (elCountDisp) elCountDisp.textContent = String(countDisp);
      if (elCountKel) elCountKel.textContent = String(countKel);

      // Filter berdasarkan kategori & search
      const q = searchQueryGuru.toLowerCase().trim();
      const filtered = allStudentPerms
        .filter((p: any) => {
          const matchCat =
            activeCategoryGuru === "all"
              ? true
              : activeCategoryGuru === "keluarga"
                ? p.category === "keluarga" || p.category === "izin"
                : p.category === activeCategoryGuru;
          const matchSearch =
            !q ||
            (p.name || "").toLowerCase().includes(q) ||
            (p.title || "").toLowerCase().includes(q) ||
            (p.className || "").toLowerCase().includes(q);
          return matchCat && matchSearch;
        })
        .sort((a: any, b: any) => {
          if (a.status === "Menunggu" && b.status !== "Menunggu") return -1;
          if (a.status !== "Menunggu" && b.status === "Menunggu") return 1;
          return (b.startDate || "").localeCompare(a.startDate || "");
        });

      if (filtered.length === 0) {
        container.innerHTML = `
          <div class="bg-white rounded-xl p-8 text-center text-slate-400 border border-slate-200/80">
            <span class="material-symbols-outlined text-4xl mb-2 text-slate-300 block">inbox</span>
            <p class="text-xs font-semibold text-slate-600">Tidak ada permohonan izin siswa yang sesuai.</p>
            <p class="text-[11px] text-slate-400 mt-1">Coba ubah tab kategori atau kata kunci pencarian di atas.</p>
          </div>
        `;
        return;
      }

      container.innerHTML = filtered
        .map((item: any) => {
          const isMenunggu = item.status === "Menunggu";
          const isDisetujui = item.status === "Disetujui";
          const isSelesai = item.status === "Selesai";
          const isDitolak = item.status === "Ditolak";

          const statusBadge = isMenunggu
            ? renderRectStamp("MENUNGGU", "menunggu")
            : isDisetujui
              ? renderRectStamp("DISETUJUI", "disetujui")
              : isSelesai
                ? renderRectStamp("SELESAI", "selesai")
                : renderRectStamp("DITOLAK", "ditolak");

          const isSakit = item.category === "sakit";
          const isDisp = item.category === "dispensasi";
          const catTextCls = isSakit
            ? "text-amber-700"
            : isDisp
              ? "text-purple-700"
              : "text-blue-700";
          const catLabel = isSakit
            ? "Sakit"
            : isDisp
              ? "Dispensasi"
              : "Keluarga";
          const matchedPermStudent = findCivitasByRef(
            { studentId: item.studentId, name: item.name },
            allCivitas,
          );

          let actionHtml = "";
          if (isMenunggu) {
            actionHtml = `
            <div class="flex items-center gap-2">
              <button type="button" data-action="reject" data-id="${item.id}" class="btn-guru-action-reject px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer active:scale-95">
                <span class="material-symbols-outlined text-sm">close</span>
                <span>Tolak</span>
              </button>
              <button type="button" data-action="approve" data-id="${item.id}" class="btn-guru-action-approve px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition flex items-center gap-1 cursor-pointer active:scale-95">
                <span class="material-symbols-outlined text-sm">check</span>
                <span>Setujui</span>
              </button>
            </div>
          `;
          } else if (isDisetujui) {
            actionHtml = `
            <div class="flex items-center gap-2">
              <span class="text-emerald-700 text-xs font-semibold flex items-center gap-1">
                <span class="material-symbols-outlined text-sm text-emerald-600">check_circle</span>
                <span>Disetujui</span>
              </span>
              <button type="button" data-action="reject" data-id="${item.id}" class="btn-guru-action-reject px-2.5 py-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 text-xs font-medium transition cursor-pointer" title="Batalkan persetujuan">
                <span>Batal</span>
              </button>
            </div>
          `;
          } else if (isDitolak) {
            actionHtml = `
            <div class="flex items-center gap-2">
              <span class="text-rose-700 text-xs font-semibold flex items-center gap-1">
                <span class="material-symbols-outlined text-sm text-rose-600">cancel</span>
                <span>Ditolak</span>
              </span>
              <button type="button" data-action="approve" data-id="${item.id}" class="btn-guru-action-approve px-2.5 py-1 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 text-xs font-medium transition cursor-pointer" title="Ubah status ke Disetujui">
                <span>Setujui</span>
              </button>
            </div>
          `;
          } else {
            actionHtml = `
            <span class="text-slate-600 text-xs font-semibold">Selesai</span>
          `;
          }

          return `
          <article class="bg-white rounded-xl p-4 sm:p-4.5 shadow-xs hover:border-slate-300 transition-all duration-150 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-slate-200/80" id="card-perm-${item.id}">
            <div class="flex items-start gap-3.5 min-w-0">
              ${renderDefaultAvatarHtml(item.name, matchedPermStudent?.gender || item.gender, "w-10 h-10 rounded-xl mt-0.5")}
              <div class="min-w-0 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h4 class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(item.name)}</h4>
                  <span class="text-[10px] font-semibold text-slate-600">${escapeHtml(item.className)}</span>
                  <span class="text-[10px] font-bold ${catTextCls}">${catLabel}</span>
                  ${statusBadge}
                  ${
                    item.approvedBy
                      ? `
                    <span class="text-[10px] text-slate-400 font-mono">
                      oleh <strong>${escapeHtml(item.approvedBy)}</strong>
                    </span>
                  `
                      : ""
                  }
                </div>
                <p class="text-xs text-slate-700 flex items-center gap-2 flex-wrap">
                  <span class="font-medium text-slate-800">"${escapeHtml(item.title)}"</span>
                  <span class="text-slate-300">•</span>
                  <span class="text-slate-500 font-mono text-[11px]">${escapeHtml(item.startDate)} s/d ${escapeHtml(item.endDate || item.startDate)} (${item.daysCount || 1} Hari)</span>
                </p>
                <div class="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-500">
                  <span class="flex items-center gap-1 text-slate-400 font-mono">
                    <span class="material-symbols-outlined text-xs text-emerald-600">task</span>
                    <span>${escapeHtml(item.attachmentNote || "Surat Permohonan")}</span>
                  </span>
                  ${
                    item.photoProof
                      ? `
                    <span class="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                      <span class="material-symbols-outlined text-xs text-blue-600">attach_file</span>
                      <span>Bukti Terlampir</span>
                    </span>
                  `
                      : ""
                  }
                  ${
                    item.approvedAt
                      ? `
                    <span class="text-[10px] text-slate-400 font-mono">
                      ${new Date(item.approvedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} WIB
                    </span>
                  `
                      : ""
                  }
                </div>
              </div>
            </div>
            <div class="flex items-center gap-2 self-end lg:self-center shrink-0">
              <button
                type="button"
                data-id="${item.id}"
                class="btn-guru-view-detail px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                title="Lihat rincian dan bukti surat"
              >
                <span class="material-symbols-outlined text-sm text-slate-500">visibility</span>
                <span>Rincian</span>
              </button>
              ${actionHtml}
            </div>
          </article>
        `;
        })
        .join("");

      // Wire Tombol "Foto & Rincian"
      container.querySelectorAll(".btn-guru-view-detail").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = (btn as HTMLElement).dataset.id;
          const found = allStudentPerms.find((x: any) => x.id === id);
          if (found) openGuruDetailModal(found);
        });
      });

      // Wire Tombol Setujui
      container.querySelectorAll(".btn-guru-action-approve").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = (btn as HTMLElement).dataset.id;
          if (id)
            await handleGuruUpdateStatus(
              id,
              "Disetujui",
              btn as HTMLButtonElement,
            );
        });
      });

      // Wire Tombol Tolak
      container.querySelectorAll(".btn-guru-action-reject").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = (btn as HTMLElement).dataset.id;
          if (id)
            await handleGuruUpdateStatus(
              id,
              "Ditolak",
              btn as HTMLButtonElement,
            );
        });
      });
    }

    async function handleGuruUpdateStatus(
      id: string,
      status: "Disetujui" | "Ditolak",
      triggerBtn?: HTMLButtonElement,
    ) {
      const currentTeacher =
        authCivitas?.name || currentCivitas?.name || "Dewan Guru";
      if (triggerBtn) triggerBtn.disabled = true;

      try {
        const res = await fetch("/api/permissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_status",
            id,
            status,
            approvedBy: currentTeacher,
          }),
        });

        if (res.ok) {
          await loadData();
          closeGuruDetailModal();
          if ((window as any).showToast) {
            (window as any).showToast(
              `Permohonan berhasil ${status === "Disetujui" ? "disetujui sah" : "ditolak"} oleh ${currentTeacher}`,
              "success",
            );
          } else {
            alert(
              `Permohonan izin siswa telah ${status === "Disetujui" ? "disetujui" : "ditolak"} oleh ${currentTeacher}!`,
            );
          }
        } else {
          alert("Gagal memperbarui status permohonan.");
          if (triggerBtn) triggerBtn.disabled = false;
        }
      } catch (err) {
        console.error("Error update izin oleh guru:", err);
        alert("Terjadi kesalahan jaringan.");
        if (triggerBtn) triggerBtn.disabled = false;
      }
    }

    function openGuruDetailModal(item: any) {
      const modal = document.getElementById("modal-guru-detail-izin");
      if (!modal) return;

      const studentName = document.getElementById("guru-detail-student-name");
      const studentClass = document.getElementById("guru-detail-student-class");
      const studentId = document.getElementById("guru-detail-student-id");
      const studentAvatar = document.getElementById(
        "guru-detail-student-avatar",
      ) as HTMLImageElement | null;
      const statusBadge = document.getElementById("guru-detail-status-badge");
      const permCategory = document.getElementById("guru-detail-perm-category");
      const permDates = document.getElementById("guru-detail-perm-dates");
      const permReason = document.getElementById("guru-detail-perm-reason");
      const permAttach = document.getElementById("guru-detail-perm-attach");
      const photoTag = document.getElementById("guru-detail-photo-tag");
      const photoContainer = document.getElementById(
        "guru-detail-photo-container",
      );
      const photoImg = document.getElementById(
        "guru-detail-photo-img",
      ) as HTMLImageElement | null;
      const photoLink = document.getElementById(
        "guru-detail-photo-link",
      ) as HTMLAnchorElement | null;
      const photoDownload = document.getElementById(
        "guru-detail-photo-download",
      ) as HTMLAnchorElement | null;
      const noPhotoAlert = document.getElementById("guru-detail-no-photo");
      const approverBox = document.getElementById("guru-detail-approver-box");
      const actionGroup = document.getElementById(
        "guru-detail-action-buttons-group",
      );

      if (studentName) studentName.textContent = item.name;
      if (studentClass) studentClass.textContent = item.className;
      if (studentId) studentId.textContent = item.studentId || item.id;
      const matchedModalStudent = findCivitasByRef(
        { studentId: item.studentId, name: item.name },
        allCivitas,
      );
      if (studentAvatar) {
        studentAvatar.src = resolveDefaultAvatar(
          matchedModalStudent?.gender || item.gender,
        );
        studentAvatar.alt = `Foto ${item.name || "Siswa"}`;
      }

      const isMenunggu = item.status === "Menunggu";
      const isDisetujui = item.status === "Disetujui";
      const isSelesai = item.status === "Selesai";

      if (statusBadge) {
        statusBadge.innerHTML = isMenunggu
          ? renderRoundStamp("MENUNGGU", "menunggu")
          : isDisetujui
            ? renderRoundStamp("DISETUJUI", "disetujui")
            : isSelesai
              ? renderRoundStamp("SELESAI", "selesai")
              : renderRoundStamp("DITOLAK", "ditolak");
      }

      if (permCategory) {
        const catLabel =
          item.categoryLabel ||
          (item.category === "sakit"
            ? "Sakit"
            : item.category === "dispensasi"
              ? "Dispensasi"
              : "Keluarga");
        permCategory.innerHTML = `<span class="material-symbols-outlined text-sm text-blue-600">badge</span><span>${escapeHtml(catLabel)}</span>`;
      }

      if (permDates) {
        permDates.textContent = `${item.startDate} s/d ${item.endDate || item.startDate} (${item.daysCount || 1} Hari)`;
      }

      if (permReason)
        permReason.textContent =
          item.title || "Tidak ada alasan khusus yang dicantumkan.";
      if (permAttach)
        permAttach.textContent =
          item.attachmentNote || "Surat Permohonan / Keterangan";

      // Foto Bukti
      if (item.photoProof) {
        if (photoTag) photoTag.textContent = "Foto Terlampir";
        if (photoImg) photoImg.src = item.photoProof;
        if (photoLink) photoLink.href = item.photoProof;
        if (photoDownload) photoDownload.href = item.photoProof;
        if (photoContainer) photoContainer.classList.remove("hidden");
        if (noPhotoAlert) noPhotoAlert.classList.add("hidden");
      } else {
        if (photoTag) photoTag.textContent = "Tanpa Berkas";
        if (photoContainer) photoContainer.classList.add("hidden");
        if (noPhotoAlert) noPhotoAlert.classList.remove("hidden");
      }

      // Approver info box
      if (approverBox) {
        if (item.approvedBy) {
          approverBox.className = `p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 flex-wrap ${isDisetujui ? "bg-emerald-50/80 border-emerald-200 text-emerald-900" : isSelesai ? "bg-slate-50 border-slate-200 text-slate-800" : "bg-rose-50/80 border-rose-200 text-rose-900"}`;
          approverBox.innerHTML = `
            <div class="flex items-center gap-1.5">
              <span class="material-symbols-outlined text-base ${isDisetujui ? "text-emerald-600" : isSelesai ? "text-slate-500" : "text-rose-600"}">${isDisetujui || isSelesai ? "verified" : "cancel"}</span>
              <span>${isDisetujui ? "Disetujui oleh:" : isSelesai ? "Disahkan oleh:" : "Ditolak oleh:"} <strong class="text-slate-900">${escapeHtml(item.approvedBy)}</strong></span>
            </div>
            ${item.approvedAt ? `<span class="text-[10px] font-normal text-slate-500">${new Date(item.approvedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} WIB</span>` : ""}
          `;
          approverBox.classList.remove("hidden");
        } else {
          approverBox.classList.add("hidden");
        }
      }

      // Action buttons in modal footer
      if (actionGroup) {
        if (isMenunggu) {
          actionGroup.innerHTML = `
            <button type="button" id="btn-modal-reject" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer">
              <span class="material-symbols-outlined text-sm">close</span>
              <span>Tolak</span>
            </button>
            <button type="button" id="btn-modal-approve" class="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition flex items-center gap-1 cursor-pointer active:scale-95">
              <span class="material-symbols-outlined text-sm">check</span>
              <span>Setujui</span>
            </button>
          `;
          document
            .getElementById("btn-modal-reject")
            ?.addEventListener("click", () =>
              handleGuruUpdateStatus(item.id, "Ditolak"),
            );
          document
            .getElementById("btn-modal-approve")
            ?.addEventListener("click", () =>
              handleGuruUpdateStatus(item.id, "Disetujui"),
            );
        } else if (isDisetujui) {
          actionGroup.innerHTML = `
            <button type="button" id="btn-modal-reject" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer">
              <span class="material-symbols-outlined text-sm">close</span>
              <span>Batalkan</span>
            </button>
          `;
          document
            .getElementById("btn-modal-reject")
            ?.addEventListener("click", () =>
              handleGuruUpdateStatus(item.id, "Ditolak"),
            );
        } else {
          actionGroup.innerHTML = `
            <button type="button" id="btn-modal-approve" class="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition flex items-center gap-1 cursor-pointer">
              <span class="material-symbols-outlined text-sm">check</span>
              <span>Setujui</span>
            </button>
          `;
          document
            .getElementById("btn-modal-approve")
            ?.addEventListener("click", () =>
              handleGuruUpdateStatus(item.id, "Disetujui"),
            );
        }
      }

      modal.classList.remove("hidden");
    }

    function closeGuruDetailModal() {
      const modal = document.getElementById("modal-guru-detail-izin");
      if (modal) modal.classList.add("hidden");
    }

    function setupGuruFilterTabs() {
      const catBtns = document.querySelectorAll(".tab-guru-cat");
      catBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          activeCategoryGuru = (btn as HTMLElement).dataset.cat || "all";
          catBtns.forEach((b) => {
            const isTarget =
              (b as HTMLElement).dataset.cat === activeCategoryGuru;
            if (isTarget) {
              b.className =
                "tab-guru-cat px-3.5 py-2 rounded-xl text-xs font-bold transition bg-blue-600 text-white shadow-xs cursor-pointer";
            } else {
              b.className =
                "tab-guru-cat px-3.5 py-2 rounded-xl text-xs font-semibold transition bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer";
            }
          });
          renderGuruPermissionsList();
        });
      });

      const searchInput = document.getElementById(
        "search-guru-perm-input",
      ) as HTMLInputElement | null;
      if (searchInput) {
        let guruSearchTimer: ReturnType<typeof setTimeout> | null = null;
        searchInput.addEventListener("input", () => {
          searchQueryGuru = searchInput.value;
          if (guruSearchTimer) clearTimeout(guruSearchTimer);
          guruSearchTimer = setTimeout(() => {
            renderGuruPermissionsList();
          }, 150);
        });
      }

      document
        .getElementById("btn-close-guru-detail")
        ?.addEventListener("click", closeGuruDetailModal);
      document
        .getElementById("btn-close-guru-detail-footer")
        ?.addEventListener("click", closeGuruDetailModal);
      document
        .getElementById("modal-guru-detail-izin")
        ?.addEventListener("click", (e) => {
          if (e.target === e.currentTarget) closeGuruDetailModal();
        });
    }

    let setIzinStep: (step: number) => void = () => {};

    function startEditPerm(perm: any) {
      const editIdEl = document.getElementById(
        "form-izin-edit-id",
      ) as HTMLInputElement | null;
      const catEl = document.getElementById(
        "form-izin-category-select",
      ) as HTMLSelectElement | null;
      const startEl = document.getElementById(
        "form-izin-start-date",
      ) as HTMLInputElement | null;
      const endEl = document.getElementById(
        "form-izin-end-date",
      ) as HTMLInputElement | null;
      const reasonEl = document.getElementById(
        "form-izin-reason",
      ) as HTMLTextAreaElement | null;
      const daysText = document.getElementById("form-izin-days-text");
      const btnSubmitText = document.getElementById("btn-submit-izin-text");
      const btnCancelEdit = document.getElementById("btn-cancel-edit-izin");
      const previewContainer = document.getElementById(
        "form-izin-preview-container",
      );
      const previewImg = document.getElementById(
        "form-izin-preview-img",
      ) as HTMLImageElement | null;

      if (editIdEl) editIdEl.value = perm.id;
      if (catEl) catEl.value = perm.category || "sakit";
      if (startEl) startEl.value = perm.startDate || "";
      if (endEl) endEl.value = perm.endDate || perm.startDate || "";
      if (reasonEl) reasonEl.value = perm.title || "";
      if (daysText) daysText.textContent = `${perm.daysCount || 1} Hari`;

      // Checkbox Jurusan
      const cbRpl = document.getElementById(
        "cb-jurusan-rpl",
      ) as HTMLInputElement | null;
      const cbAkl = document.getElementById(
        "cb-jurusan-akl",
      ) as HTMLInputElement | null;
      if (cbRpl) cbRpl.checked = (perm.jurusan || "").includes("RPL");
      if (cbAkl) cbAkl.checked = (perm.jurusan || "").includes("AKL");

      // Foto Bukti
      if (perm.photoProof && previewImg && previewContainer) {
        previewImg.src = perm.photoProof;
        previewContainer.style.display = "inline-block";
        previewContainer.classList.remove("hidden");
      } else if (previewContainer) {
        previewContainer.style.display = "none";
        previewContainer.classList.add("hidden");
      }

      if (btnSubmitText) btnSubmitText.textContent = "Perbarui Permohonan Izin";
      if (btnCancelEdit) btnCancelEdit.classList.remove("hidden");

      setIzinStep(1);

      // Switch ke tab sec-izin jika belum aktif
      const navBtnIzin = document.querySelector(
        '[data-target="sec-izin"]',
      ) as HTMLElement | null;
      if (navBtnIzin) navBtnIzin.click();

      // Scroll ke formulir
      document
        .getElementById("sec-izin")
        ?.scrollIntoView({ behavior: "smooth" });
    }

    function cancelEditPerm() {
      const editIdEl = document.getElementById(
        "form-izin-edit-id",
      ) as HTMLInputElement | null;
      const reasonEl = document.getElementById(
        "form-izin-reason",
      ) as HTMLTextAreaElement | null;
      const btnSubmitText = document.getElementById("btn-submit-izin-text");
      const btnCancelEdit = document.getElementById("btn-cancel-edit-izin");
      const previewContainer = document.getElementById(
        "form-izin-preview-container",
      );
      const previewImg = document.getElementById(
        "form-izin-preview-img",
      ) as HTMLImageElement | null;
      const photoInput = document.getElementById(
        "form-izin-photo-input",
      ) as HTMLInputElement | null;
      const alertEl = document.getElementById("form-izin-alert");

      if (editIdEl) editIdEl.value = "";
      if (reasonEl) reasonEl.value = "";
      if (photoInput) photoInput.value = "";
      if (previewImg) previewImg.src = "";
      if (previewContainer) {
        previewContainer.style.display = "none";
        previewContainer.classList.add("hidden");
      }
      if (alertEl) alertEl.classList.add("hidden");
      if (btnSubmitText) btnSubmitText.textContent = "Kirim Permohonan";
      if (btnCancelEdit) btnCancelEdit.classList.add("hidden");

      setIzinStep(1);
    }

    function setupIzinSectionListeners() {
      const startEl = document.getElementById(
        "form-izin-start-date",
      ) as HTMLInputElement | null;
      const endEl = document.getElementById(
        "form-izin-end-date",
      ) as HTMLInputElement | null;
      const daysText = document.getElementById("form-izin-days-text");
      const photoInput = document.getElementById(
        "form-izin-photo-input",
      ) as HTMLInputElement | null;
      const previewContainer = document.getElementById(
        "form-izin-preview-container",
      );
      const previewImg = document.getElementById(
        "form-izin-preview-img",
      ) as HTMLImageElement | null;
      const btnRemovePhoto = document.getElementById(
        "btn-remove-photo-preview",
      );
      const btnCancelEdit = document.getElementById("btn-cancel-edit-izin");
      const form = document.getElementById(
        "form-izin-mandiri",
      ) as HTMLFormElement | null;
      const alertEl = document.getElementById("form-izin-alert");

      // --- LOGIKA MULTI-STEP WIZARD PENGAJUAN IZIN ---
      const populateSummary = () => {
        const nameInput = document.getElementById(
          "form-izin-name",
        ) as HTMLInputElement | null;
        const classInput = document.getElementById(
          "form-izin-class",
        ) as HTMLInputElement | null;
        const catEl = document.getElementById(
          "form-izin-category-select",
        ) as HTMLSelectElement | null;
        const reasonEl = document.getElementById(
          "form-izin-reason",
        ) as HTMLTextAreaElement | null;
        const cbRpl = document.getElementById(
          "cb-jurusan-rpl",
        ) as HTMLInputElement | null;
        const cbAkl = document.getElementById(
          "cb-jurusan-akl",
        ) as HTMLInputElement | null;

        const isGuru = currentCivitas?.role === "guru";
        const selectedJurusan: string[] = [];
        if (cbRpl?.checked) selectedJurusan.push("RPL");
        if (cbAkl?.checked) selectedJurusan.push("AKL");
        const jurusanText = isGuru ? "" : selectedJurusan.join(", ");

        const sName = document.getElementById("summary-izin-name");
        const sClass = document.getElementById("summary-izin-class");
        const sBadge = document.getElementById("summary-izin-category-badge");
        const sDates = document.getElementById("summary-izin-dates");
        const sDays = document.getElementById("summary-izin-days");
        const sReason = document.getElementById("summary-izin-reason");
        const sPhotoImg = document.getElementById(
          "summary-izin-photo-img",
        ) as HTMLImageElement | null;
        const sPhotoStatus = document.getElementById(
          "summary-izin-photo-status",
        );

        if (sName)
          sName.textContent = nameInput?.value || currentCivitas?.name || "-";
        if (sClass)
          sClass.textContent = isGuru
            ? classInput?.value || "Dewan Guru"
            : `${classInput?.value || ""}${jurusanText ? ` (${jurusanText})` : ""}`;

        const catVal = catEl?.value || "sakit";
        const catLabels: Record<string, string> = {
          sakit: "Sakit",
          dispensasi: "Dispensasi",
          keluarga: "Urusan Keluarga",
        };
        if (sBadge) {
          sBadge.textContent = catLabels[catVal] || "Izin";
          if (catVal === "sakit")
            sBadge.className = "text-[10px] font-bold text-amber-700";
          else if (catVal === "dispensasi")
            sBadge.className = "text-[10px] font-bold text-purple-700";
          else sBadge.className = "text-[10px] font-bold text-blue-700";
        }

        if (sDates)
          sDates.textContent = `${startEl?.value || "-"} s/d ${endEl?.value || "-"}`;
        if (sDays) sDays.textContent = daysText?.textContent || "1 Hari";
        if (sReason)
          sReason.textContent =
            reasonEl?.value.trim() || "(Tidak ada rincian keterangan)";

        if (sPhotoImg && sPhotoStatus) {
          const imgSrc = previewImg?.src || "";
          if (
            imgSrc &&
            !imgSrc.endsWith("#") &&
            imgSrc !== window.location.href
          ) {
            sPhotoImg.src = imgSrc;
            sPhotoImg.classList.remove("hidden");
            sPhotoStatus.textContent = "Bukti Surat Terlampir";
            sPhotoStatus.className = "text-xs text-emerald-600 font-semibold";
          } else {
            sPhotoImg.classList.add("hidden");
            sPhotoStatus.textContent = isGuru
              ? "Keterangan Resmi Guru (Tanpa foto)"
              : "Belum ada foto lampiran";
            sPhotoStatus.className = "text-xs text-slate-400 font-medium";
          }
        }
      };

      const updateWizardStep = (step: number) => {
        const step1 = document.getElementById("izin-step-1");
        const step2 = document.getElementById("izin-step-2");
        const step3 = document.getElementById("izin-step-3");
        const badge = document.getElementById("izin-step-badge");
        const bar = document.getElementById("wizard-progress-bar");

        const circle1 = document.getElementById("step-circle-1");
        const circle2 = document.getElementById("step-circle-2");
        const circle3 = document.getElementById("step-circle-3");
        const text1 = document.getElementById("step-text-1");
        const text2 = document.getElementById("step-text-2");
        const text3 = document.getElementById("step-text-3");

        if (badge) badge.textContent = `Langkah ${step} dari 3`;

        if (step1) step1.classList.toggle("hidden", step !== 1);
        if (step2) step2.classList.toggle("hidden", step !== 2);
        if (step3) step3.classList.toggle("hidden", step !== 3);

        if (bar) {
          if (step === 1) bar.style.width = "0%";
          else if (step === 2) bar.style.width = "50%";
          else bar.style.width = "100%";
        }

        const setNode = (
          circle: HTMLElement | null,
          text: HTMLElement | null,
          state: "active" | "done" | "idle",
          num: number,
        ) => {
          if (!circle || !text) return;
          if (state === "active") {
            circle.className =
              "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all bg-blue-600 text-white shadow-xs";
            circle.innerHTML = `${num}`;
            text.className = "text-[10px] font-semibold text-blue-600";
          } else if (state === "done") {
            circle.className =
              "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all bg-emerald-600 text-white shadow-xs";
            circle.innerHTML =
              '<span class="material-symbols-outlined text-sm">check</span>';
            text.className = "text-[10px] font-medium text-emerald-700";
          } else {
            circle.className =
              "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all bg-slate-100 text-slate-500 border border-slate-200";
            circle.innerHTML = `${num}`;
            text.className = "text-[10px] font-medium text-slate-400";
          }
        };

        if (step === 1) {
          setNode(circle1, text1, "active", 1);
          setNode(circle2, text2, "idle", 2);
          setNode(circle3, text3, "idle", 3);
        } else if (step === 2) {
          setNode(circle1, text1, "done", 1);
          setNode(circle2, text2, "active", 2);
          setNode(circle3, text3, "idle", 3);
        } else if (step === 3) {
          setNode(circle1, text1, "done", 1);
          setNode(circle2, text2, "done", 2);
          setNode(circle3, text3, "active", 3);
          populateSummary();
        }
      };

      setIzinStep = updateWizardStep;

      const validateStep1 = (): boolean => {
        if (alertEl) alertEl.classList.add("hidden");
        const isGuru = currentCivitas?.role === "guru";

        if (!isGuru) {
          const cbRpl = document.getElementById(
            "cb-jurusan-rpl",
          ) as HTMLInputElement | null;
          const cbAkl = document.getElementById(
            "cb-jurusan-akl",
          ) as HTMLInputElement | null;
          if (!cbRpl?.checked && !cbAkl?.checked) {
            if (alertEl) {
              alertEl.textContent =
                "Silahkan centang salah satu jurusan (RPL atau AKL)!";
              alertEl.classList.remove("hidden");
            }
            return false;
          }
        }

        const startVal = startEl?.value;
        const endVal = endEl?.value;
        if (!startVal || !endVal) {
          if (alertEl) {
            alertEl.textContent =
              "Tanggal mulai dan tanggal selesai permohonan izin wajib diisi!";
            alertEl.classList.remove("hidden");
          }
          return false;
        }
        return true;
      };

      const validateStep2 = (): boolean => {
        if (alertEl) alertEl.classList.add("hidden");
        const isGuru = currentCivitas?.role === "guru";
        const reasonVal = (
          document.getElementById(
            "form-izin-reason",
          ) as HTMLTextAreaElement | null
        )?.value.trim();
        if (!reasonVal) {
          if (alertEl) {
            alertEl.textContent =
              "Keterangan atau alasan permohonan izin wajib diisi!";
            alertEl.classList.remove("hidden");
          }
          return false;
        }

        const editIdEl = document.getElementById(
          "form-izin-edit-id",
        ) as HTMLInputElement | null;
        const isEdit = Boolean(editIdEl?.value);
        const photoProof = previewImg?.src || "";

        if (
          !isGuru &&
          !isEdit &&
          (!photoProof ||
            photoProof.trim() === "" ||
            photoProof === window.location.href)
        ) {
          if (alertEl) {
            alertEl.textContent =
              "Siswa wajib mengunggah foto bukti surat dokter atau keterangan!";
            alertEl.classList.remove("hidden");
          }
          return false;
        }
        return true;
      };

      // Step Buttons Click Handlers
      document
        .getElementById("step-indicator-1")
        ?.addEventListener("click", () => {
          if (alertEl) alertEl.classList.add("hidden");
          updateWizardStep(1);
        });

      document
        .getElementById("step-indicator-2")
        ?.addEventListener("click", () => {
          if (validateStep1()) updateWizardStep(2);
        });

      document
        .getElementById("step-indicator-3")
        ?.addEventListener("click", () => {
          if (validateStep1() && validateStep2()) updateWizardStep(3);
        });

      document
        .getElementById("btn-step-1-next")
        ?.addEventListener("click", () => {
          if (validateStep1()) updateWizardStep(2);
        });

      document
        .getElementById("btn-step-2-prev")
        ?.addEventListener("click", () => {
          if (alertEl) alertEl.classList.add("hidden");
          updateWizardStep(1);
        });

      document
        .getElementById("btn-step-2-next")
        ?.addEventListener("click", () => {
          if (validateStep2()) updateWizardStep(3);
        });

      document
        .getElementById("btn-step-3-prev")
        ?.addEventListener("click", () => {
          if (alertEl) alertEl.classList.add("hidden");
          updateWizardStep(2);
        });

      // Kalkulasi selisih hari
      const calcDays = () => {
        if (!startEl || !endEl || !daysText) return;
        const s = startEl.value;
        const e = endEl.value;
        if (!s || !e) return;
        try {
          const d1 = new Date(s).getTime();
          const d2 = new Date(e).getTime();
          const days = Math.max(
            1,
            Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1,
          );
          daysText.textContent = `${days} Hari`;
        } catch {
          daysText.textContent = "1 Hari";
        }
      };

      if (startEl) startEl.addEventListener("change", calcDays);
      if (endEl) endEl.addEventListener("change", calcDays);

      // Helper kompresi gambar berbasis canvas (ultra-ringan ~40-60KB, portrait & landscape)
      function compressImage(
        file: File,
        maxDim = 800,
        quality = 0.65,
      ): Promise<string> {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
              let width = img.width;
              let height = img.height;
              if (width > maxDim || height > maxDim) {
                if (width > height) {
                  height = Math.round((height * maxDim) / width);
                  width = maxDim;
                } else {
                  width = Math.round((width * maxDim) / height);
                  height = maxDim;
                }
              }
              const canvas = document.createElement("canvas");
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL("image/jpeg", quality));
              } else {
                resolve((e.target?.result as string) || "");
              }
            };
            img.onerror = () => resolve((e.target?.result as string) || "");
            img.src = e.target?.result as string;
          };
          reader.onerror = () => resolve("");
          reader.readAsDataURL(file);
        });
      }

      // Foto Bukti Kompresi Otomatis
      if (photoInput) {
        photoInput.addEventListener("change", async () => {
          const file = photoInput.files?.[0];
          if (!file) return;
          if (previewImg && previewContainer) {
            previewContainer.style.display = "inline-block";
            previewContainer.classList.remove("hidden");
          }
          const compressed = await compressImage(file, 800, 0.65);
          if (previewImg) previewImg.src = compressed;
        });
      }

      if (btnRemovePhoto) {
        btnRemovePhoto.addEventListener("click", () => {
          if (photoInput) photoInput.value = "";
          if (previewImg) previewImg.src = "";
          if (previewContainer) {
            previewContainer.style.display = "none";
            previewContainer.classList.add("hidden");
          }
        });
      }

      if (btnCancelEdit) {
        btnCancelEdit.addEventListener("click", cancelEditPerm);
      }

      // Submit Form Pengajuan Izin Mandiri (Create & Edit)
      if (form) {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (!currentCivitas) return;
          const isGuru = currentCivitas.role === "guru";

          const editIdEl = document.getElementById(
            "form-izin-edit-id",
          ) as HTMLInputElement | null;
          const editId = editIdEl?.value || "";

          const catEl = document.getElementById(
            "form-izin-category-select",
          ) as HTMLSelectElement | null;
          const category = catEl?.value || "sakit";
          const catLabels: Record<string, string> = {
            sakit: "Sakit",
            dispensasi: "Dispensasi",
            keluarga: "Urusan Keluarga",
          };
          const categoryLabel = catLabels[category] || "Izin";

          const startDate =
            startEl?.value ||
            new Date().toLocaleDateString("en-CA", {
              timeZone: "Asia/Jakarta",
            });
          const endDate = endEl?.value || startDate;

          let daysCount = 1;
          try {
            const d1 = new Date(startDate).getTime();
            const d2 = new Date(endDate).getTime();
            daysCount = Math.max(
              1,
              Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1,
            );
          } catch {}

          const reasonEl = document.getElementById(
            "form-izin-reason",
          ) as HTMLTextAreaElement | null;
          const title = reasonEl?.value.trim() || "Permohonan Izin";

          // Jurusan Checkbox (Wajib jika Siswa)
          let jurusan = "";
          if (!isGuru) {
            const cbRpl = document.getElementById(
              "cb-jurusan-rpl",
            ) as HTMLInputElement | null;
            const cbAkl = document.getElementById(
              "cb-jurusan-akl",
            ) as HTMLInputElement | null;
            const selectedJurusan: string[] = [];
            if (cbRpl?.checked) selectedJurusan.push("RPL");
            if (cbAkl?.checked) selectedJurusan.push("AKL");
            if (selectedJurusan.length === 0) {
              if (alertEl) {
                alertEl.textContent =
                  "Silahkan centang salah satu jurusan (RPL atau AKL)!";
                alertEl.classList.remove("hidden");
              }
              return;
            }
            jurusan = selectedJurusan.join(", ");
          }

          // Foto Bukti (Wajib untuk Siswa jika izin baru, Guru tidak wajib)
          const photoProof = previewImg?.src || "";
          if (!isGuru && !editId && (!photoProof || photoProof.trim() === "")) {
            if (alertEl) {
              alertEl.textContent =
                "Siswa wajib mengunggah foto bukti surat izin atau keterangan dokter!";
              alertEl.classList.remove("hidden");
            }
            return;
          }

          if (alertEl) alertEl.classList.add("hidden");

          try {
            if (editId) {
              // Mode Edit
              const res = await fetch("/api/permissions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "edit",
                  id: editId,
                  category,
                  categoryLabel,
                  title,
                  startDate,
                  endDate,
                  daysCount,
                  jurusan,
                  photoProof,
                }),
              });
              if (res.ok) {
                cancelEditPerm();
                suppressNextLcdDiff = true;
                await loadData();
                alert(
                  "Permohonan izin berhasil diperbarui! Status tetap Menunggu Persetujuan.",
                );
                emitStudentLcdReact({
                  badgeLabel: "Izin Diperbarui",
                  text: `Perubahan izin ${categoryLabel} tersimpan. Status tetap menunggu persetujuan guru.`,
                  inlineText: `Izin ${categoryLabel} diperbarui`,
                  tone: "happy",
                  openPopover: true,
                  autoCloseMs: 4500,
                });
              } else {
                const errData = await res.json().catch(() => ({}));
                alert(errData.message || "Gagal memperbarui permohonan izin.");
              }
            } else {
              // Mode Tambah Baru
              const res = await fetch("/api/permissions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  studentId: currentCivitas.id,
                  name: currentCivitas.name,
                  className:
                    currentCivitas.className || (isGuru ? "Dewan Guru" : "-"),
                  category,
                  categoryLabel,
                  title,
                  startDate,
                  endDate,
                  daysCount,
                  status: "Menunggu",
                  jurusan,
                  photoProof,
                  attachmentNote: isGuru
                    ? "Keterangan Resmi Guru"
                    : photoProof
                      ? "Bukti Foto Surat Dokter Terlampir"
                      : "Keterangan",
                }),
              });
              if (res.ok) {
                cancelEditPerm();
                suppressNextLcdDiff = true;
                await loadData();
                alert(
                  `Permohonan izin untuk ${currentCivitas.name} berhasil diajukan!\nStatus: Menunggu Persetujuan.`,
                );
                emitStudentLcdReact({
                  badgeLabel: "Izin Terkirim",
                  text: `Permohonan izin ${categoryLabel} berhasil dikirim. Menunggu persetujuan guru.`,
                  inlineText: `Izin ${categoryLabel} terkirim`,
                  tone: "happy",
                  openPopover: true,
                  autoCloseMs: 4500,
                });
              } else {
                const errData = await res.json().catch(() => ({}));
                alert(errData.message || "Gagal mengirimkan pengajuan izin.");
              }
            }
          } catch (err) {
            console.error("Error simpan izin:", err);
            alert("Terjadi kesalahan jaringan.");
          }
        });
      }
    }

    // Wiring Navigasi Sidebar Khusus
    function syncStaffBackNav(
      canAccessDashboard: boolean,
      isGuruSession: boolean,
    ) {
      const showBack = canAccessDashboard || isGuruSession;
      const targetHref = isGuruSession ? "/jadwal" : "/";
      const desktopLabel = isGuruSession ? "Kembali ke Jadwal" : "Back";
      const mobileLabel = isGuruSession ? "Jadwal" : "Menu";

      const sidebarBackToMenu = document.getElementById("sidebar-back-to-menu");
      const sidebarBackLink = document.getElementById(
        "sidebar-back-link",
      ) as HTMLAnchorElement | null;
      const sidebarBackLabel = document.getElementById("sidebar-back-label");
      if (sidebarBackToMenu)
        sidebarBackToMenu.classList.toggle("hidden", !showBack);
      if (sidebarBackLink) {
        sidebarBackLink.href = targetHref;
        sidebarBackLink.title = desktopLabel;
      }
      if (sidebarBackLabel) sidebarBackLabel.textContent = desktopLabel;

      const mobileBackLink = document.getElementById(
        "profile-mobile-back-link",
      ) as HTMLAnchorElement | null;
      const mobileBackLabel = document.getElementById(
        "profile-mobile-back-label",
      );
      const mobileRaporBtn = document.getElementById(
        "profile-mobile-rapor-btn",
      );
      if (mobileBackLink) {
        mobileBackLink.href = targetHref;
        mobileBackLink.title = desktopLabel;
        mobileBackLink.classList.toggle("hidden", !showBack);
        mobileBackLink.style.display = showBack ? "" : "none";
      }
      if (mobileBackLabel) mobileBackLabel.textContent = mobileLabel;
      if (mobileRaporBtn) {
        mobileRaporBtn.classList.toggle("hidden", showBack);
        mobileRaporBtn.classList.toggle("flex", !showBack);
        mobileRaporBtn.style.display = showBack ? "none" : "";
      }
    }

    function setupSubnav() {
      const navBtns = document.querySelectorAll(".profile-nav-btn");
      const topNavBtns = document.querySelectorAll(".profile-top-nav-btn");
      const mobileNavBtns = document.querySelectorAll(
        ".profile-mobile-nav-btn",
      );
      const sections = document.querySelectorAll(".profile-section");

      function switchTab(rawTargetId: string, fromUser = false) {
        const targetId = Array.from(sections).some((s) => s.id === rawTargetId)
          ? rawTargetId
          : "sec-biodata";
        navBtns.forEach((btn) => {
          const b = btn as HTMLElement;
          const isTarget = b.dataset.target === targetId;
          const icon = b.querySelector(
            ".material-symbols-outlined:first-child",
          );
          const chev = b.querySelector(".material-symbols-outlined:last-child");
          if (isTarget) {
            b.className =
              "profile-nav-btn active w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer bg-slate-100 text-slate-900 border border-slate-200/80 shadow-2xs";
            if (icon)
              icon.className =
                "material-symbols-outlined text-[17px] text-blue-600";
            if (chev) {
              chev.className =
                "material-symbols-outlined text-xs text-slate-400";
              (chev as HTMLElement).style.opacity = "1";
            }
          } else {
            b.className =
              "profile-nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-slate-50";
            if (icon)
              icon.className =
                "material-symbols-outlined text-[17px] text-slate-500";
            if (chev) {
              chev.className =
                "material-symbols-outlined text-xs text-slate-400";
              (chev as HTMLElement).style.opacity = "0.6";
            }
          }
        });

        topNavBtns.forEach((btn) => {
          const b = btn as HTMLElement;
          const isTarget = b.dataset.target === targetId;
          b.className = isTarget
            ? "profile-top-nav-btn active min-h-[40px] px-3 py-1.5 text-xs font-bold text-slate-900 border-b-2 border-[#081734] transition-colors cursor-pointer whitespace-nowrap"
            : "profile-top-nav-btn min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 border-b-2 border-transparent transition-colors cursor-pointer whitespace-nowrap";
        });

        sections.forEach((sec) => {
          if (sec.id === targetId) {
            sec.classList.remove("hidden");
          } else {
            sec.classList.add("hidden");
          }
        });

        mobileNavBtns.forEach((btn) => {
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
                "bnav-label text-[9.5px] tracking-tight leading-tight transition-colors duration-200 whitespace-nowrap text-blue-700 font-bold mt-1";
            }
          } else {
            if (box) {
              box.className =
                "bnav-icon-box w-11 h-7 rounded-full flex items-center justify-center transition-all duration-200 text-slate-400 group-hover:text-slate-600 group-hover:bg-slate-100 ease-[cubic-bezier(0.32,0.72,0,1)]";
            }
            if (icon) icon.classList.remove("font-bold");
            if (label) {
              label.className =
                "bnav-label text-[9.5px] tracking-tight leading-tight transition-colors duration-200 whitespace-nowrap text-slate-500 font-medium group-hover:text-slate-700 mt-1";
            }
          }
        });

        heroRobotCtrl.setTabActive(targetId === "sec-biodata");
        if (fromUser) reactToTabSwitch(targetId);
      }

      [...navBtns, ...topNavBtns].forEach((btn) => {
        btn.addEventListener("click", () => {
          const targetId = (btn as HTMLElement).dataset.target;
          if (targetId) switchTab(targetId, true);
        });
      });

      // Bundaran dan tab HANYA berpindah saat tombol diklik (bukan saat digeser/slide)
      const profileTabOrder = [
        "sec-biodata",
        "sec-card",
        "sec-timeline",
        "sec-poin",
        "sec-izin",
      ];
      let profIsSwiping = false;

      mobileNavBtns.forEach((btn) => {
        btn.addEventListener("click", (e) => {
          if (profIsSwiping) {
            e.preventDefault();
            return;
          }
          const targetId = (btn as HTMLElement).dataset.target;
          if (targetId) switchTab(targetId, true);
        });
      });

      // Swipe responsif pada bottom bar untuk ganti tab profil
      const profileNavEl = document.getElementById("profile-bottom-nav");
      let pTouchStartX = 0;
      let pTouchStartY = 0;
      let pTouchStartTime = 0;

      profileNavEl?.addEventListener(
        "touchstart",
        (e) => {
          pTouchStartX = e.touches[0].clientX;
          pTouchStartY = e.touches[0].clientY;
          pTouchStartTime = Date.now();
          profIsSwiping = false;
        },
        { passive: true },
      );

      profileNavEl?.addEventListener(
        "touchmove",
        (e) => {
          const diffX = Math.abs(e.touches[0].clientX - pTouchStartX);
          const diffY = Math.abs(e.touches[0].clientY - pTouchStartY);
          if (diffX > 8 && diffX > diffY) {
            profIsSwiping = true;
          }
        },
        { passive: true },
      );

      profileNavEl?.addEventListener(
        "touchend",
        (e) => {
          const diffX = pTouchStartX - e.changedTouches[0].clientX;
          const elapsed = Date.now() - pTouchStartTime;
          const isFlick = elapsed < 320 && Math.abs(diffX) > 16;
          const isDrag = Math.abs(diffX) > 28;

          if (isFlick || isDrag) {
            const activeSec = Array.from(sections).find(
              (s) => !s.classList.contains("hidden"),
            );
            const currentId = activeSec ? activeSec.id : "sec-biodata";
            const curIdx = profileTabOrder.indexOf(currentId);
            if (diffX > 0 && curIdx < profileTabOrder.length - 1) {
              switchTab(profileTabOrder[curIdx + 1], true);
            } else if (diffX < 0 && curIdx > 0) {
              switchTab(profileTabOrder[curIdx - 1], true);
            }
          }
          setTimeout(() => {
            profIsSwiping = false;
          }, 80);
        },
        { passive: true },
      );

      // Role check untuk tombol navigasi kembali staff (Admin/Kepsek/Waka = Menu, Guru = Jadwal)
      const authRole =
        document.body.dataset.sessionRole ||
        localStorage.getItem("auth_role") ||
        "";
      let authCivitasObj: any = null;
      try {
        const raw = localStorage.getItem("auth_civitas");
        if (raw) authCivitasObj = JSON.parse(raw);
      } catch {}
      const isKepsekOrWaka =
        authCivitasObj &&
        (authCivitasObj.tag === "kepsek" || authCivitasObj.tag === "waka");
      const canAccessDashboard =
        document.body.dataset.sessionIsAdmin === "true" ||
        authRole === "admin" ||
        isKepsekOrWaka;
      syncStaffBackNav(
        canAccessDashboard,
        authRole === "guru" && !canAccessDashboard,
      );

      const tabBindings: Array<[string, string, boolean?]> = [
        ["btn-quick-izin", "sec-izin"],
        ["top-nav-izin-btn", "sec-izin"],
        ["btn-showcase-izin", "sec-izin"],
        ["btn-open-modal-izin", "sec-izin"],
        ["btn-hero-open-card", "sec-card"],
        ["btn-top-avatar-card", "sec-card"],
        ["row-profile-id", "sec-card"],
        ["btn-hero-open-timeline", "sec-timeline"],
        ["btn-showcase-open-history", "sec-timeline"],
        ["btn-showcase-status-pill", "sec-timeline"],
        ["bio-hero-points-btn", "sec-poin", true],
        ["btn-slide-open-poin", "sec-poin", true],
        ["top-nav-points-btn", "sec-poin", true],
      ];
      tabBindings.forEach(([elId, targetSec, skipStaff]) => {
        document.getElementById(elId)?.addEventListener("click", () => {
          if (
            skipStaff &&
            (currentCivitas?.role === "guru" ||
              currentCivitas?.role === "admin")
          ) {
            return;
          }
          switchTab(targetSec, true);
        });
      });
      const heroSlides = Array.from(
        document.querySelectorAll(".hero-slide"),
      ) as HTMLElement[];
      const heroDots = Array.from(
        document.querySelectorAll(".hero-dot-btn"),
      ) as HTMLElement[];
      const heroViewport = document.getElementById("hero-slides-viewport");
      let activeHeroSlide = 0;
      let slidePrepRaf = 0;

      const setHeroSlide = (idx: number, dir?: number) => {
        if (heroSlides.length === 0) return;
        const nextIdx =
          ((idx % heroSlides.length) + heroSlides.length) % heroSlides.length;
        if (nextIdx === activeHeroSlide) return;

        const direction = dir ?? (nextIdx > activeHeroSlide ? 1 : -1);
        heroViewport?.style.setProperty("--hero-dir", String(direction));

        const prevSlide = heroSlides[activeHeroSlide];
        const nextSlide = heroSlides[nextIdx];
        activeHeroSlide = nextIdx;

        if (slidePrepRaf) cancelAnimationFrame(slidePrepRaf);
        heroSlides.forEach((s) => s.classList.remove("is-preparing"));

        if (prevSlide) {
          prevSlide.classList.remove("is-active");
          prevSlide.setAttribute("aria-hidden", "true");
          prevSlide.setAttribute("inert", "");
        }

        if (nextSlide) {
          nextSlide.classList.add("is-preparing");
          nextSlide.setAttribute("aria-hidden", "false");
          nextSlide.removeAttribute("inert");
          slidePrepRaf = requestAnimationFrame(() => {
            slidePrepRaf = requestAnimationFrame(() => {
              nextSlide.classList.remove("is-preparing");
              nextSlide.classList.add("is-active");
              slidePrepRaf = 0;
            });
          });
        }

        heroRobotCtrl.nudge();

        heroDots.forEach((d, i) => {
          const active = i === activeHeroSlide;
          d.setAttribute("aria-selected", active ? "true" : "false");
          const pill = d.querySelector(".hero-dot-pill");
          if (pill) {
            pill.className = active
              ? "hero-dot-pill block h-1.5 w-8 rounded-full bg-white transition-all duration-200"
              : "hero-dot-pill block h-1.5 w-5 rounded-full bg-white/35 hover:bg-white/60 transition-all duration-200";
          }
        });
      };

      ["btn-hero-prev", "btn-hero-prev-sm"].forEach((id) => {
        document
          .getElementById(id)
          ?.addEventListener("click", () =>
            setHeroSlide(activeHeroSlide - 1, -1),
          );
      });
      ["btn-hero-next", "btn-hero-next-sm"].forEach((id) => {
        document
          .getElementById(id)
          ?.addEventListener("click", () =>
            setHeroSlide(activeHeroSlide + 1, 1),
          );
      });
      heroDots.forEach((d, i) =>
        d.addEventListener("click", () =>
          setHeroSlide(i, i >= activeHeroSlide ? 1 : -1),
        ),
      );

      let heroSwipeX = 0;
      let heroSwipeY = 0;
      heroViewport?.addEventListener(
        "touchstart",
        (e) => {
          heroSwipeX = e.touches[0].clientX;
          heroSwipeY = e.touches[0].clientY;
        },
        { passive: true },
      );
      heroViewport?.addEventListener(
        "touchmove",
        (e) => {
          const dx = Math.abs(e.touches[0].clientX - heroSwipeX);
          const dy = Math.abs(e.touches[0].clientY - heroSwipeY);
          if (dx > 10 && dx > dy) e.stopPropagation();
        },
        { passive: true },
      );
      heroViewport?.addEventListener(
        "touchend",
        (e) => {
          const dx = heroSwipeX - e.changedTouches[0].clientX;
          const dy = Math.abs(e.changedTouches[0].clientY - heroSwipeY);
          if (Math.abs(dx) > 36 && Math.abs(dx) > dy) {
            e.stopPropagation();
            const dir = dx > 0 ? 1 : -1;
            setHeroSlide(activeHeroSlide + dir, dir);
          }
        },
        { passive: true },
      );

      const copyValueWithFeedback = async (
        val: string,
        hintEl: HTMLElement | null,
        lcdLabel: string,
      ) => {
        const clean = (val || "").trim();
        if (!clean || clean === "-") return;
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(clean);
          }
        } catch {}
        if (hintEl) {
          if (!hintEl.dataset.defaultCopyHtml) {
            hintEl.dataset.defaultCopyHtml = hintEl.innerHTML;
          }
          const prevTimer = Number(hintEl.dataset.copyTimer || 0);
          if (prevTimer) window.clearTimeout(prevTimer);
          hintEl.innerHTML =
            '<span class="material-symbols-outlined text-[13px] text-emerald-700" aria-hidden="true">check</span><span class="text-emerald-700">Tersalin</span>';
          const timerId = window.setTimeout(() => {
            hintEl.innerHTML = hintEl.dataset.defaultCopyHtml || "";
            delete hintEl.dataset.copyTimer;
          }, 1600);
          hintEl.dataset.copyTimer = String(timerId);
        }
        emitStudentLcdReact({
          badgeLabel: "Disalin",
          text: `${lcdLabel} (${clean}) berhasil disalin ke papan klip.`,
          inlineText: `${lcdLabel} disalin`,
          tone: "happy",
          durationMs: 2200,
        });
      };

      document
        .getElementById("row-profile-nisn")
        ?.addEventListener("click", () => {
          const val =
            document.getElementById("profile-nisn")?.textContent || "";
          const hint = document.getElementById("profile-nisn-copy-state");
          const lbl =
            document
              .getElementById("profile-nisn-label")
              ?.textContent?.replace(":", "")
              .trim() || "NISN";
          copyValueWithFeedback(val, hint, lbl);
        });

      document
        .getElementById("btn-copy-bio-email")
        ?.addEventListener("click", () => {
          const val =
            document.getElementById("bio-detail-email")?.textContent || "";
          const hint = document.querySelector(
            "#btn-copy-bio-email > span:first-child",
          ) as HTMLElement | null;
          copyValueWithFeedback(val, hint, "Email sekolah");
        });

      document
        .getElementById("btn-copy-bio-phone")
        ?.addEventListener("click", () => {
          const val =
            document.getElementById("bio-detail-phone")?.textContent || "";
          const hint = document.querySelector(
            "#btn-copy-bio-phone > span:first-child",
          ) as HTMLElement | null;
          copyValueWithFeedback(val, hint, "No. WhatsApp");
        });

      // Buka tab berdasarkan hash atau query jika ada
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam =
        urlParams.get("tab") || window.location.hash.replace("#", "");
      if (tabParam) {
        const fullId = tabParam.startsWith("sec-")
          ? tabParam
          : `sec-${tabParam}`;
        switchTab(fullId);
      }
    }

    // 0ms Cache First: Render profil dari cache lokal saat halaman dimuat
    function loadCachedProfile() {
      try {
        const cached = localStorage.getItem("civitas_data_cache");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed.students) && parsed.students.length > 0) {
            allCivitas = parsed.students;
            allLogs = parsed.logs || [];
            allPermissions = parsed.permissions || [];
            const urlParams = new URLSearchParams(window.location.search);
            let targetId = urlParams.get("id");
            authRole =
              document.body.dataset.sessionRole ||
              localStorage.getItem("auth_role") ||
              "";
            const authCivitasRaw = localStorage.getItem("auth_civitas");
            authCivitas = null;
            try {
              if (authCivitasRaw) authCivitas = JSON.parse(authCivitasRaw);
            } catch {}
            if (
              (authRole === "siswa" || authRole === "guru") &&
              authCivitas?.id
            ) {
              targetId = authCivitas.id;
            }
            if (targetId)
              currentCivitas = allCivitas.find(
                (c: any) => c.id === targetId || c.rfidUid === targetId,
              );
            if (!currentCivitas && authCivitas) currentCivitas = authCivitas;
            if (!currentCivitas && allCivitas.length > 0)
              currentCivitas = allCivitas[0];
            if (currentCivitas) renderProfile(false);
          }
        }
      } catch (e) {}
    }

    // Dengarkan event push realtime
    window.addEventListener("attendance-updated", loadData);
    window.addEventListener("holidays-updated", loadData);
    initCard3DOrbitController();
    setupSubnav();
    setupIzinSectionListeners();
    setupGuruFilterTabs();
    const btnFrozenRefresh = document.getElementById(
      "btn-frozen-refresh",
    ) as HTMLButtonElement | null;
    const btnFrozenLogout = document.getElementById("btn-frozen-logout");
    btnFrozenRefresh?.addEventListener("click", async () => {
      if (btnFrozenRefresh.disabled) return;
      btnFrozenRefresh.disabled = true;
      btnFrozenRefresh.textContent = "Mengecek...";
      try {
        await loadData();
      } finally {
        btnFrozenRefresh.disabled = false;
        btnFrozenRefresh.textContent = "Cek Status";
      }
    });
    btnFrozenLogout?.addEventListener("click", () => {
      if (typeof (window as any).performLogout === "function") {
        (window as any).performLogout();
      } else {
        fetch("/api/auth/logout", { method: "POST" })
          .catch(() => {})
          .finally(() => {
            window.location.replace("/login");
          });
      }
    });
    loadCachedProfile();
    loadData();

    // ================= INTERACTIVE 1-BY-1 ROBOT ONBOARDING WIZARD =================
    let onbQueue: string[] = [];
    let onbIndex = 0;
    let onbTotalSteps = 0;
    let onbActive = false;
    let onbCompleted = false;
    let onbSelectedCat = "rpl";
    let onbSelectedClass = "";
    let onbSelectedGender = "";
    let onbSpeechTimer: number | null = null;
    let onbWelcomeTimer: number | null = null;
    let onbWelcomeFadeTimer: number | null = null;

    const onbWelcomeStage = document.getElementById("onboarding-welcome-stage");
    const onbWelcomeTitle = document.getElementById("onb-welcome-title");
    const onbWelcomeSub = document.getElementById("onb-welcome-sub");
    const onbWelcomeProgress = document.getElementById("onb-welcome-progress");
    const onbModal = document.getElementById("onboarding-robot-modal");
    const onbRobotShell = document.getElementById("onb-robot-shell");
    const onbSpeechEl = document.getElementById("onb-robot-speech");
    const onbMouthEl = document.getElementById("onb-mouth-path");
    const onbStepPill = document.getElementById("onb-step-pill");
    const onbProgressBar = document.getElementById("onb-progress-bar");
    const onbStageBody = document.getElementById("onb-stage-body");
    const onbErrorBox = document.getElementById("onb-error-box");
    const onbForm = document.getElementById(
      "onb-form",
    ) as HTMLFormElement | null;
    const onbBtnSkip = document.getElementById(
      "onb-btn-skip",
    ) as HTMLButtonElement | null;
    const onbBtnNext = document.getElementById(
      "onb-btn-next",
    ) as HTMLButtonElement | null;
    const onbBtnNextLabel = document.getElementById("onb-btn-next-label");
    const onbBtnNextIcon = document.getElementById("onb-btn-next-icon");

    function setOnbRobotState(mode: "talk" | "happy" | "warn", speech: string) {
      if (onbRobotShell) onbRobotShell.setAttribute("data-onb-mode", mode);
      if (onbMouthEl) {
        const path =
          mode === "happy"
            ? "M 35 42 Q 48 53 61 42"
            : mode === "warn"
              ? "M 38 48 Q 48 42 58 48"
              : "M 38 45 Q 48 49 58 45";
        onbMouthEl.setAttribute("d", path);
      }
      if (!onbSpeechEl) return;
      if (onbSpeechTimer) {
        clearInterval(onbSpeechTimer);
        onbSpeechTimer = null;
      }
      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      )?.matches;
      if (reduceMotion) {
        onbSpeechEl.textContent = speech;
        return;
      }
      let idx = 0;
      onbSpeechEl.textContent = "";
      onbSpeechTimer = window.setInterval(() => {
        idx += 2;
        onbSpeechEl.textContent = speech.slice(0, idx);
        if (idx >= speech.length && onbSpeechTimer) {
          clearInterval(onbSpeechTimer);
          onbSpeechTimer = null;
        }
      }, 24);
    }

    function showOnbError(msg: string) {
      if (onbErrorBox) {
        onbErrorBox.textContent = msg;
        onbErrorBox.classList.remove("hidden");
      }
      setOnbRobotState("warn", msg);
    }

    function clearOnbError() {
      if (onbErrorBox) {
        onbErrorBox.textContent = "";
        onbErrorBox.classList.add("hidden");
      }
    }

    function renderOnbClassPicker(cat: "rpl" | "akl", selectedClass: string) {
      const classes =
        cat === "akl" ? STUDENT_CLASS_OPTIONS.akl : STUDENT_CLASS_OPTIONS.rpl;
      const box = document.getElementById("onb-class-choices");
      if (!box) return;
      box.innerHTML = classes
        .map((cls) => {
          const active = cls === selectedClass;
          return `<button type="button" data-onb-cls="${cls}" class="onb-cls-btn min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer ${
            active
              ? "bg-blue-600 text-white border-blue-600 shadow-xs"
              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
          }">${cls}</button>`;
        })
        .join("");
      box.querySelectorAll(".onb-cls-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          clearOnbError();
          onbSelectedClass = (btn as HTMLElement).dataset.onbCls || "";
          renderOnbClassPicker(
            onbSelectedCat as "rpl" | "akl",
            onbSelectedClass,
          );
        });
      });
    }

    function renderOnbStep() {
      clearOnbError();
      const field = onbQueue[onbIndex];
      const firstName = (currentCivitas?.name || "Siswa")
        .trim()
        .split(/\s+/)[0];
      if (!field) {
        finishOnbWizard(firstName);
        return;
      }

      const stepNum = Math.min(onbIndex + 1, onbTotalSteps);
      const pct = Math.max(
        10,
        Math.round((stepNum / Math.max(1, onbTotalSteps)) * 100),
      );
      if (onbStepPill)
        onbStepPill.textContent = `Langkah ${stepNum} / ${onbTotalSteps}`;
      if (onbProgressBar) onbProgressBar.style.width = `${pct}%`;

      if (onbBtnSkip) {
        onbBtnSkip.classList.toggle("hidden", field !== "email");
      }
      if (onbBtnNextLabel) {
        onbBtnNextLabel.textContent =
          onbIndex === onbQueue.length - 1 ? "Simpan & Selesai" : "Lanjut";
      }
      if (onbBtnNextIcon) {
        onbBtnNextIcon.textContent =
          onbIndex === onbQueue.length - 1 ? "check_circle" : "arrow_forward";
      }

      if (!onbStageBody) return;

      if (field === "className") {
        const lockedMajor =
          currentCivitas?.category === "rpl" ||
          currentCivitas?.category === "akl"
            ? currentCivitas.category
            : "";
        onbSelectedCat =
          lockedMajor || (currentCivitas?.category === "akl" ? "akl" : "rpl");
        onbSelectedClass = currentCivitas?.className || "";
        const majorFullName =
          onbSelectedCat === "akl"
            ? "Akuntansi & Keuangan Lembaga (AKL)"
            : "Rekayasa Perangkat Lunak (RPL)";

        setOnbRobotState(
          "talk",
          lockedMajor
            ? `Halo ${firstName}! Kamu terdaftar di jurusan ${lockedMajor.toUpperCase()}. Sekarang pilih kelasmu.`
            : `Halo ${firstName}! Kamu masuk jurusan dan kelas mana sekarang?`,
        );

        const majorBlock = lockedMajor
          ? `
            <div class="rounded-xl bg-blue-50/70 border border-blue-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-slate-600">Jurusan Terdaftar</span>
              <span class="text-xs font-bold text-blue-900">${majorFullName}</span>
            </div>`
          : `
            <div>
              <span class="block text-xs font-semibold text-slate-700 mb-1.5">Pilih Jurusan</span>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" data-onb-cat="rpl" class="onb-cat-btn min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${onbSelectedCat === "rpl" ? "bg-blue-50 text-blue-800 border-blue-500 ring-2 ring-blue-100" : "bg-slate-50 text-slate-700 border-slate-200"}">RPL</button>
                <button type="button" data-onb-cat="akl" class="onb-cat-btn min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${onbSelectedCat === "akl" ? "bg-blue-50 text-blue-800 border-blue-500 ring-2 ring-blue-100" : "bg-slate-50 text-slate-700 border-slate-200"}">AKL</button>
              </div>
            </div>`;

        onbStageBody.innerHTML = `
          <div class="space-y-3">
            ${majorBlock}
            <div>
              <span class="block text-xs font-semibold text-slate-700 mb-1.5">Pilih Kelas *</span>
              <div id="onb-class-choices" class="grid grid-cols-3 gap-2"></div>
            </div>
          </div>`;
        renderOnbClassPicker(onbSelectedCat as "rpl" | "akl", onbSelectedClass);
        onbStageBody.querySelectorAll(".onb-cat-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            clearOnbError();
            onbSelectedCat =
              (btn as HTMLElement).dataset.onbCat === "akl" ? "akl" : "rpl";
            onbSelectedClass = "";
            onbStageBody.querySelectorAll(".onb-cat-btn").forEach((b) => {
              const active =
                (b as HTMLElement).dataset.onbCat === onbSelectedCat;
              b.className = `onb-cat-btn min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${active ? "bg-blue-50 text-blue-800 border-blue-500 ring-2 ring-blue-100" : "bg-slate-50 text-slate-700 border-slate-200"}`;
            });
            renderOnbClassPicker(onbSelectedCat as "rpl" | "akl", "");
          });
        });
      } else if (field === "identifier") {
        setOnbRobotState(
          "talk",
          `Bagus, ${firstName}! Sekarang masukkan nomor NISN kamu.`,
        );
        onbStageBody.innerHTML = `
          <div class="space-y-2">
            <label for="onb-nisn-input" class="block text-xs font-semibold text-slate-700">NISN Siswa *</label>
            <input id="onb-nisn-input" type="text" inputmode="numeric" maxlength="20" placeholder="Contoh: 0068472911" class="w-full min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white" />
            <p class="text-[11px] text-slate-500">Isi 6 sampai 20 digit angka NISN resmi.</p>
          </div>`;
        const el = document.getElementById(
          "onb-nisn-input",
        ) as HTMLInputElement | null;
        el?.addEventListener("input", () => {
          el.value = el.value.replace(/[^0-9]/g, "");
          clearOnbError();
        });
        setTimeout(() => el?.focus(), 60);
      } else if (field === "phone") {
        setOnbRobotState(
          "talk",
          `Boleh minta nomor WhatsApp aktif untuk info presensi?`,
        );
        onbStageBody.innerHTML = `
          <div class="space-y-2">
            <label for="onb-phone-input" class="block text-xs font-semibold text-slate-700">Nomor WhatsApp *</label>
            <input id="onb-phone-input" type="tel" inputmode="tel" placeholder="Contoh: 082177889900" class="w-full min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white" />
            <p id="onb-phone-hint" class="text-[11px] text-slate-500">Diawali 08 atau 628 (10-13 digit).</p>
          </div>`;
        const el = document.getElementById(
          "onb-phone-input",
        ) as HTMLInputElement | null;
        const hint = document.getElementById("onb-phone-hint");
        el?.addEventListener("input", () => {
          clearOnbError();
          const v = el.value.trim();
          if (!v && hint) {
            hint.textContent = "Diawali 08 atau 628 (10-13 digit).";
            hint.className = "text-[11px] text-slate-500";
          } else if (hint) {
            const check = validateWhatsAppNumber(v);
            hint.textContent = check.message;
            hint.className = check.valid
              ? "text-[11px] font-semibold text-emerald-700"
              : "text-[11px] text-amber-700";
          }
        });
        setTimeout(() => el?.focus(), 60);
      } else if (field === "gender") {
        onbSelectedGender =
          currentCivitas?.gender === "P"
            ? "P"
            : currentCivitas?.gender === "L"
              ? "L"
              : "";
        setOnbRobotState(
          "talk",
          `Pilih jenis kelaminmu supaya kartu digitalmu akurat.`,
        );
        const renderG = () => {
          onbStageBody.innerHTML = `
            <div class="space-y-2">
              <span class="block text-xs font-semibold text-slate-700">Jenis Kelamin *</span>
              <div class="grid grid-cols-2 gap-3">
                <button type="button" data-onb-gender="L" class="onb-gender-btn min-h-[60px] px-4 py-3 rounded-2xl border text-left transition-all cursor-pointer ${onbSelectedGender === "L" ? "bg-blue-50 border-blue-600 text-blue-900 ring-2 ring-blue-100" : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"}">
                  <span class="block text-xs font-bold">Laki-laki</span>
                  <span class="block text-[10px] opacity-75">Putra (L)</span>
                </button>
                <button type="button" data-onb-gender="P" class="onb-gender-btn min-h-[60px] px-4 py-3 rounded-2xl border text-left transition-all cursor-pointer ${onbSelectedGender === "P" ? "bg-blue-50 border-blue-600 text-blue-900 ring-2 ring-blue-100" : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"}">
                  <span class="block text-xs font-bold">Perempuan</span>
                  <span class="block text-[10px] opacity-75">Putri (P)</span>
                </button>
              </div>
            </div>`;
          onbStageBody.querySelectorAll(".onb-gender-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
              clearOnbError();
              onbSelectedGender =
                (btn as HTMLElement).dataset.onbGender === "P" ? "P" : "L";
              renderG();
            });
          });
        };
        renderG();
      } else if (field === "birthDate") {
        setOnbRobotState("talk", `Kapan tanggal lahirmu, ${firstName}?`);
        const isoInit = parseBirthDateToIso(currentCivitas?.birthDate || "");
        onbStageBody.innerHTML = `
          <div class="space-y-2">
            <label for="onb-birth-input" class="block text-xs font-semibold text-slate-700">Tanggal Lahir *</label>
            <input id="onb-birth-input" type="date" value="${escapeHtml(isoInit)}" class="w-full min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white" />
            <p id="onb-birth-preview" class="text-[11px] text-slate-500">Format tampilan: ${escapeHtml(isoInit ? formatBirthDateIndo(isoInit) : "-")}</p>
          </div>`;
        const el = document.getElementById(
          "onb-birth-input",
        ) as HTMLInputElement | null;
        const preview = document.getElementById("onb-birth-preview");
        el?.addEventListener("change", () => {
          clearOnbError();
          if (preview)
            preview.textContent = `Format tampilan: ${el.value ? formatBirthDateIndo(el.value) : "-"}`;
        });
        setTimeout(() => el?.focus(), 60);
      } else if (field === "address") {
        setOnbRobotState(
          "talk",
          `Tinggal sedikit lagi! Di mana alamat rumahmu?`,
        );
        const addrInit =
          currentCivitas?.address && currentCivitas.address !== "-"
            ? currentCivitas.address
            : "";
        onbStageBody.innerHTML = `
          <div class="space-y-2">
            <label for="onb-address-input" class="block text-xs font-semibold text-slate-700">Alamat Lengkap *</label>
            <textarea id="onb-address-input" rows="2" placeholder="Contoh: Kampung Karang Jawa, Padang Ratu" class="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white resize-none">${escapeHtml(addrInit)}</textarea>
          </div>`;
        const el = document.getElementById(
          "onb-address-input",
        ) as HTMLTextAreaElement | null;
        el?.addEventListener("input", clearOnbError);
        setTimeout(() => el?.focus(), 60);
      } else if (field === "email") {
        setOnbRobotState(
          "talk",
          `Terakhir, punya email aktif? Boleh dilewati jika belum ada.`,
        );
        const emailInit =
          currentCivitas?.email && currentCivitas.email !== "-"
            ? currentCivitas.email
            : "";
        onbStageBody.innerHTML = `
          <div class="space-y-2">
            <label for="onb-email-input" class="block text-xs font-semibold text-slate-700">Email Aktif (Opsional)</label>
            <input id="onb-email-input" type="email" value="${escapeHtml(emailInit)}" placeholder="Contoh: nama@email.com" class="w-full min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white" />
          </div>`;
        const el = document.getElementById(
          "onb-email-input",
        ) as HTMLInputElement | null;
        el?.addEventListener("input", clearOnbError);
        setTimeout(() => el?.focus(), 60);
      }
    }

    function finishOnbWizard(firstName: string) {
      onbCompleted = true;
      if (onbStepPill) onbStepPill.textContent = "Selesai";
      if (onbProgressBar) onbProgressBar.style.width = "100%";
      onbBtnSkip?.classList.add("hidden");
      if (onbBtnNextLabel) onbBtnNextLabel.textContent = "Buka Profil";
      if (onbBtnNextIcon) onbBtnNextIcon.textContent = "verified";
      setOnbRobotState(
        "happy",
        `Mantap, ${firstName}! Semua datamu sudah tersimpan lengkap.`,
      );
      if (onbStageBody) {
        onbStageBody.innerHTML = `
          <div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center gap-3">
            <span class="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-xl">task_alt</span>
            </span>
            <div>
              <p class="text-xs font-bold text-emerald-950">Biodata Lengkap</p>
              <p class="text-[11px] text-emerald-800 mt-0.5">Kartu digital dan profil sekolah siap digunakan.</p>
            </div>
          </div>`;
      }
      if (window.location.search.includes("onboarding=1")) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("onboarding");
        window.history.replaceState({}, "", cleanUrl.toString());
      }
    }

    function clearWelcomeTimers() {
      if (onbWelcomeTimer) {
        clearTimeout(onbWelcomeTimer);
        onbWelcomeTimer = null;
      }
      if (onbWelcomeFadeTimer) {
        clearTimeout(onbWelcomeFadeTimer);
        onbWelcomeFadeTimer = null;
      }
    }

    function openOnbFormModal() {
      if (onbModal) {
        onbModal.classList.remove("hidden");
        onbModal.classList.add("flex");
        requestAnimationFrame(() => {
          onbModal.classList.remove("opacity-0");
        });
      }
      renderOnbStep();
    }

    function closeOnbModal() {
      onbActive = false;
      onbCompleted = false;
      clearWelcomeTimers();
      if (onbSpeechTimer) {
        clearInterval(onbSpeechTimer);
        onbSpeechTimer = null;
      }
      if (onbWelcomeStage) {
        onbWelcomeStage.classList.add("hidden", "opacity-0");
        onbWelcomeStage.classList.remove("flex");
      }
      if (onbModal) {
        onbModal.classList.add("hidden", "opacity-0");
        onbModal.classList.remove("flex");
      }
    }

    async function submitOnboardingField(
      payload: Record<string, unknown>,
      isSkip = false,
    ) {
      if (onbBtnNext) onbBtnNext.disabled = true;
      if (onbBtnSkip) onbBtnSkip.disabled = true;
      try {
        const res = await fetch("/api/students/complete-profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.civitas) {
          showOnbError(data?.message || "Gagal menyimpan data ke server.");
          return;
        }
        currentCivitas = data.civitas;
        authCivitas = data.civitas;
        localStorage.setItem("auth_civitas", JSON.stringify(data.civitas));
        const idx = allCivitas.findIndex((c: any) => c.id === data.civitas.id);
        if (idx >= 0) allCivitas[idx] = data.civitas;
        try {
          const cachedRaw = localStorage.getItem("civitas_data_cache");
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw);
            if (Array.isArray(parsed?.students)) {
              const cIdx = parsed.students.findIndex(
                (c: any) => c.id === data.civitas.id,
              );
              if (cIdx >= 0) parsed.students[cIdx] = data.civitas;
              else parsed.students.push(data.civitas);
              localStorage.setItem(
                "civitas_data_cache",
                JSON.stringify(parsed),
              );
            }
          }
        } catch {}
        window.dispatchEvent(new CustomEvent("auth-civitas-updated"));
        renderProfile(false);

        if (isSkip || onbIndex + 1 >= onbQueue.length) {
          finishOnbWizard(
            (currentCivitas?.name || "Siswa").trim().split(/\s+/)[0],
          );
          return;
        }
        onbIndex += 1;
        renderOnbStep();
      } catch {
        showOnbError("Koneksi terputus saat menyimpan biodata.");
      } finally {
        if (onbBtnNext) onbBtnNext.disabled = false;
        if (onbBtnSkip) onbBtnSkip.disabled = false;
      }
    }

    onbBtnSkip?.addEventListener("click", () => {
      if (onbQueue[onbIndex] === "email") {
        submitOnboardingField({ email: "" }, true);
      }
    });

    document.getElementById("onb-btn-logout")?.addEventListener("click", () => {
      if (typeof (window as any).performLogout === "function") {
        (window as any).performLogout();
      } else {
        window.location.replace("/login");
      }
    });

    onbForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      if (onbCompleted) {
        closeOnbModal();
        loadData();
        return;
      }
      clearOnbError();
      const field = onbQueue[onbIndex];
      if (field === "className") {
        if (!onbSelectedClass) {
          showOnbError("Pilih jurusan dan kelas kamu dulu ya.");
          return;
        }
        submitOnboardingField({
          category: onbSelectedCat,
          className: onbSelectedClass,
        });
      } else if (field === "identifier") {
        const val =
          (
            document.getElementById("onb-nisn-input") as HTMLInputElement | null
          )?.value.trim() || "";
        if (!/^[0-9]{6,20}$/.test(val) || val === "0000000000") {
          showOnbError("NISN harus terdiri dari 6 sampai 20 digit angka.");
          return;
        }
        submitOnboardingField({ identifier: val });
      } else if (field === "phone") {
        const val =
          (
            document.getElementById(
              "onb-phone-input",
            ) as HTMLInputElement | null
          )?.value.trim() || "";
        const check = validateWhatsAppNumber(val);
        if (!check.valid) {
          showOnbError(check.message);
          return;
        }
        submitOnboardingField({ phone: check.cleaned });
      } else if (field === "gender") {
        if (onbSelectedGender !== "L" && onbSelectedGender !== "P") {
          showOnbError("Pilih jenis kelamin Laki-laki atau Perempuan.");
          return;
        }
        submitOnboardingField({ gender: onbSelectedGender });
      } else if (field === "birthDate") {
        const val =
          (
            document.getElementById(
              "onb-birth-input",
            ) as HTMLInputElement | null
          )?.value.trim() || "";
        if (!val) {
          showOnbError("Silakan isi tanggal lahirmu.");
          return;
        }
        submitOnboardingField({ birthDate: val });
      } else if (field === "address") {
        const val =
          (
            document.getElementById(
              "onb-address-input",
            ) as HTMLTextAreaElement | null
          )?.value.trim() || "";
        if (val.length < 4) {
          showOnbError("Alamat lengkap minimal 4 karakter ya.");
          return;
        }
        submitOnboardingField({ address: val });
      } else if (field === "email") {
        const val =
          (
            document.getElementById(
              "onb-email-input",
            ) as HTMLInputElement | null
          )?.value.trim() || "";
        if (val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
          showOnbError("Format email belum valid, atau tekan Lewati.");
          return;
        }
        submitOnboardingField({ email: val });
      }
    });

    function maybeStartStudentOnboarding() {
      if (!isSiswaAccountSession()) return;
      if (
        !currentCivitas ||
        !authCivitas ||
        currentCivitas.id !== authCivitas.id
      )
        return;
      if (currentCivitas.role !== "siswa") return;
      const status = getStudentProfileCompletionStatus(currentCivitas);
      if (!status.needsCompletion) {
        if (onbActive && !onbCompleted) closeOnbModal();
        return;
      }
      if (onbActive) return;

      onbQueue = [...status.missingFields];
      onbIndex = 0;
      onbTotalSteps = onbQueue.length;
      onbCompleted = false;
      onbActive = true;

      if (!onbWelcomeStage) {
        openOnbFormModal();
        return;
      }

      const firstName = (currentCivitas?.name || "Siswa")
        .trim()
        .split(/\s+/)[0];
      const catUpper =
        currentCivitas?.category === "rpl" || currentCivitas?.category === "akl"
          ? currentCivitas.category.toUpperCase()
          : "";
      if (onbWelcomeTitle) onbWelcomeTitle.textContent = `Halo, ${firstName}!`;
      if (onbWelcomeSub) {
        onbWelcomeSub.textContent = catUpper
          ? `Kartu jurusan ${catUpper} kamu sudah aktif. Mari lengkapi kelas dan biodatamu sebentar.`
          : "Kartumu sudah aktif. Mari lengkapi kelas dan biodatamu sebentar.";
      }

      clearWelcomeTimers();
      if (onbWelcomeProgress) onbWelcomeProgress.style.width = "0%";
      onbWelcomeStage.classList.remove("hidden", "opacity-0");
      onbWelcomeStage.classList.add("flex");

      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      )?.matches;
      requestAnimationFrame(() => {
        if (onbWelcomeProgress) onbWelcomeProgress.style.width = "100%";
      });

      const introDurationMs = reduceMotion ? 450 : 2500;
      onbWelcomeTimer = window.setTimeout(() => {
        onbWelcomeStage.classList.add("opacity-0");
        onbWelcomeFadeTimer = window.setTimeout(
          () => {
            onbWelcomeStage.classList.add("hidden");
            onbWelcomeStage.classList.remove("flex");
            if (onbActive) openOnbFormModal();
          },
          reduceMotion ? 60 : 300,
        );
      }, introDurationMs);
    }

    (function initFbCoverSkyPhase() {
      const coverEl = document.getElementById("fb-cover-banner");
      if (!coverEl) return;
      const syncCoverPhase = () => {
        const hourStr = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          hour12: false,
        }).format(new Date());
        const hour = (parseInt(hourStr, 10) || 0) % 24;
        const phase =
          hour >= 5 && hour < 11
            ? "pagi"
            : hour >= 11 && hour < 15
              ? "siang"
              : hour >= 15 && hour < 18
                ? "sore"
                : "malam";
        coverEl.dataset.skyPhase = phase;
      };
      syncCoverPhase();
      window.setInterval(syncCoverPhase, 60_000);
    })();
}
