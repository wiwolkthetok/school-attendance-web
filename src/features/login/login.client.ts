      import {
        clearClientDataCaches,
        clearPrivateHtmlCaches,
      } from "../../utils/clientCache";

export function initLoginPage() {
      const inputName = document.getElementById(
        "input-name",
      ) as HTMLInputElement | null;
      const inputRfid = document.getElementById(
        "input-rfid",
      ) as HTMLInputElement | null;
      const btnClearName = document.getElementById("btn-clear-name");
      const btnClearRfid = document.getElementById("btn-clear-rfid");

      const lcdStageEl = document.getElementById("lcd-robot-stage");
      const lcdScreenEl = document.getElementById("lcd-robot-screen");
      const lcdEyesLookEl = lcdStageEl?.querySelector(
        ".lcd-eyes-look",
      ) as SVGGElement | null;
      const lcdSpeechTypedEl = document.getElementById("lcd-speech-typed");
      const lcdSpeechCaretEl = document.getElementById("lcd-speech-caret");
      const lcdSpeechSrEl = document.getElementById("lcd-speech-sr");
      const lcdInputPreviewEl = document.getElementById("lcd-input-preview");
      const lcdMusicNoteEl = document.getElementById("lcd-music-note");
      const reducedMotionQuery = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      );

      const alertBox = document.getElementById("login-alert-box");
      const alertMsg = document.getElementById("login-alert-msg");
      const submitBtn = document.getElementById(
        "btn-submit-login",
      ) as HTMLButtonElement | null;
      const form = document.getElementById(
        "civitas-login-form",
      ) as HTMLFormElement | null;

      type LcdMode =
        | "idle"
        | "input-name"
        | "input-rfid"
        | "loading"
        | "success-smile"
        | "success-talk"
        | "redirecting"
        | "awake"
        | "shaking"
        | "shake-after"
        | "petting"
        | "pet-after"
        | "error";
      type RandomIdlePhase =
        "sleep" | "coffee" | "eat" | "yawn" | "music" | "idea" | "cool" | "shy";
      type IdlePhase =
        "look" | "question" | "greet-smile" | "greet-talk" | RandomIdlePhase;

      let currentLcdMode: LcdMode = "idle";
      let lastInputMode: "input-name" | "input-rfid" = "input-name";
      let returnModeAfterGesture: "idle" | "input-name" | "input-rfid" = "idle";
      let idleCycleRound = 0;
      let lastRandomIdle: RandomIdlePhase | null = null;
      let lastLookVariant = -1;
      let lastShakeVariant = -1;
      let lastPetVariant = -1;
      let idleCycleTimer: ReturnType<typeof setTimeout> | null = null;
      let idleStepTimers: ReturnType<typeof setTimeout>[] = [];
      let blurIdleTimer: ReturnType<typeof setTimeout> | null = null;
      let inactivityIdleTimer: ReturnType<typeof setTimeout> | null = null;
      let trackCenterTimer: ReturnType<typeof setTimeout> | null = null;
      let typewriterTimer: ReturnType<typeof setTimeout> | null = null;
      let errorRecoveryTimer: ReturnType<typeof setTimeout> | null = null;
      let sequenceTimer: ReturnType<typeof setTimeout> | null = null;
      let gestureStopTimer: ReturnType<typeof setTimeout> | null = null;

      function formatUidPreview(raw: string): string {
        if (!raw) return "Ketik angka UID kartu...";
        return raw.replace(/(.{4})/g, "$1 ").trim();
      }

      function clearIdleTimers() {
        if (idleCycleTimer) {
          clearTimeout(idleCycleTimer);
          idleCycleTimer = null;
        }
        for (const t of idleStepTimers) clearTimeout(t);
        idleStepTimers = [];
      }

      function clearLcdTimers() {
        clearIdleTimers();
        const timers = [
          blurIdleTimer,
          inactivityIdleTimer,
          typewriterTimer,
          errorRecoveryTimer,
          sequenceTimer,
          gestureStopTimer,
        ];
        for (const t of timers) {
          if (t) clearTimeout(t);
        }
        blurIdleTimer = null;
        inactivityIdleTimer = null;
        typewriterTimer = null;
        errorRecoveryTimer = null;
        sequenceTimer = null;
        gestureStopTimer = null;
      }

      let isLcdOffscreen = false;

      function resetLcdDragOffsets() {
        if (!lcdStageEl) return;
        lcdStageEl.removeAttribute("data-lcd-variant");
        lcdStageEl.removeAttribute("data-idle-step");
        if (lcdMusicNoteEl) lcdMusicNoteEl.textContent = "♪";
        lcdStageEl.setAttribute("data-lcd-dragging", "false");
        lcdStageEl.style.setProperty("--lcd-drag-x", "0px");
        lcdStageEl.style.setProperty("--lcd-drag-y", "0px");
        lcdStageEl.style.setProperty("--lcd-drag-rot", "0deg");
        lcdEyesLookEl?.style.setProperty("--lcd-eye-x", "0px");
      }

      function pickDifferentIndex(len: number, lastIdx: number): number {
        if (len <= 1) return 0;
        let next = Math.floor(Math.random() * len);
        if (next === lastIdx) next = (next + 1) % len;
        return next;
      }

      function getWibHour(): number {
        try {
          const hStr = new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit",
            hour12: false,
          }).format(new Date());
          return (parseInt(hStr, 10) || 12) % 24;
        } catch {
          return 12;
        }
      }

      function pickRandomIdlePhase(): RandomIdlePhase {
        const hour = getWibHour();
        const pool: RandomIdlePhase[] =
          hour >= 5 && hour < 11
            ? ["coffee", "eat", "idea", "music", "cool", "coffee", "yawn"]
            : hour >= 19 || hour < 5
              ? ["sleep", "yawn", "sleep", "coffee", "music", "shy", "sleep"]
              : [
                  "coffee",
                  "eat",
                  "music",
                  "idea",
                  "cool",
                  "shy",
                  "yawn",
                  "sleep",
                ];

        const filtered = pool.filter((p) => p !== lastRandomIdle);
        const candidates = filtered.length > 0 ? filtered : pool;
        const chosen =
          candidates[Math.floor(Math.random() * candidates.length)];
        lastRandomIdle = chosen;
        return chosen;
      }

      function isLockedLcdMode(): boolean {
        return (
          isSubmitting ||
          currentLcdMode === "loading" ||
          currentLcdMode === "success-smile" ||
          currentLcdMode === "success-talk" ||
          currentLcdMode === "redirecting"
        );
      }

      function setLcdSpeech(
        text: string,
        speedMs: number = 42,
        onComplete?: () => void,
      ) {
        if (typewriterTimer) {
          clearTimeout(typewriterTimer);
          typewriterTimer = null;
        }
        if (lcdSpeechSrEl) lcdSpeechSrEl.textContent = text;
        if (!lcdSpeechTypedEl) {
          onComplete?.();
          return;
        }

        if (reducedMotionQuery.matches || !text) {
          lcdSpeechTypedEl.textContent = text;
          lcdSpeechCaretEl?.classList.add("hidden");
          onComplete?.();
          return;
        }

        let idx = 0;
        lcdSpeechTypedEl.textContent = "";
        lcdSpeechCaretEl?.classList.remove("hidden");

        const typeNext = () => {
          idx += 1;
          lcdSpeechTypedEl.textContent = text.slice(0, idx);
          if (idx >= text.length) {
            lcdSpeechCaretEl?.classList.add("hidden");
            typewriterTimer = null;
            onComplete?.();
            return;
          }
          const ch = text[idx - 1];
          const extraPause = ch === "," || ch === "." || ch === "?" ? 95 : 0;
          typewriterTimer = setTimeout(typeNext, speedMs + extraPause);
        };

        typewriterTimer = setTimeout(typeNext, speedMs);
      }

      type IdleStepConfig = {
        delayMs: number;
        step?: number;
        text: string;
        speedMs?: number;
        onRun?: () => void;
      };

      const LOOK_VARIANTS = ["hello", "sedang menunggu...", "login yuk"];

      function scheduleIdleActivity(
        totalMs: number,
        steps: IdleStepConfig[],
        resolveNext: () => IdlePhase = () => "look",
      ) {
        idleCycleRound += 1;
        for (const s of steps) {
          const run = () => {
            if (!lcdStageEl || currentLcdMode !== "idle") return;
            if (s.step !== undefined) {
              lcdStageEl.setAttribute("data-idle-step", String(s.step));
            }
            s.onRun?.();
            setLcdSpeech(s.text, s.speedMs ?? 46);
          };
          if (s.delayMs === 0) {
            run();
          } else {
            idleStepTimers.push(setTimeout(run, s.delayMs));
          }
        }
        idleCycleTimer = setTimeout(
          () => applyIdlePhase(resolveNext()),
          totalMs,
        );
      }

      const IDLE_ACTIVITIES: Record<
        Exclude<RandomIdlePhase, "sleep">,
        {
          totalMs: number;
          steps: IdleStepConfig[];
          resolveNext?: () => IdlePhase;
        }
      > = {
        coffee: {
          totalMs: 15_000,
          steps: [
            {
              delayMs: 0,
              step: 1,
              text: "Menyeduh kopi hangat dulu...",
              speedMs: 46,
            },
            {
              delayMs: 4500,
              step: 2,
              text: "Slurp... kopi nya enak ternyata",
              speedMs: 46,
            },
            {
              delayMs: 10_500,
              step: 3,
              text: "Seger! ok ayo aku bantu login!",
              speedMs: 44,
            },
          ],
        },
        eat: {
          totalMs: 14_000,
          steps: [
            {
              delayMs: 0,
              step: 1,
              text: "aku laper makan cemilan dulu lah..",
              speedMs: 44,
            },
            {
              delayMs: 4000,
              step: 2,
              text: "hmm nyam nyam enak juga",
              speedMs: 46,
            },
            {
              delayMs: 10_000,
              step: 3,
              text: "walawe enak ternyata rek!",
              speedMs: 44,
            },
          ],
        },
        yawn: {
          totalMs: 12_000,
          steps: [
            {
              delayMs: 0,
              step: 1,
              text: "Hoaaam... kok ngantuk ya..",
              speedMs: 52,
            },
            {
              delayMs: 6000,
              step: 2,
              text: "mata ku agak berat,  tapi masi melek.",
              speedMs: 50,
            },
          ],
          resolveNext: () => {
            const h = getWibHour();
            return h >= 19 || h < 5 ? "sleep" : "look";
          },
        },
        music: {
          totalMs: 16_000,
          steps: [
            {
              delayMs: 0,
              step: 1,
              text: "mendengarkan musik",
              speedMs: 46,
            },
            {
              delayMs: 8000,
              step: 2,
              text: "Enak juga musik nya",
              speedMs: 44,
              onRun: () => {
                if (lcdMusicNoteEl) lcdMusicNoteEl.textContent = "♫";
              },
            },
          ],
        },
        idea: {
          totalMs: 12_000,
          steps: [
            {
              delayMs: 0,
              step: 1,
              text: "humm kok kayak ada yang kurang ya...",
              speedMs: 48,
            },
            {
              delayMs: 4500,
              step: 2,
              text: "oh ya jangan lupa absen ya..",
              speedMs: 42,
            },
          ],
        },
        cool: {
          totalMs: 14_000,
          steps: [
            { delayMs: 0, text: "Mode keren aktif...", speedMs: 46 },
            { delayMs: 7000, text: "keren juga ternyata aku", speedMs: 44 },
          ],
        },
        shy: {
          totalMs: 12_000,
          steps: [
            {
              delayMs: 0,
              step: 1,
              text: "Eh, di liatin terus jadi malu hehe",
              speedMs: 46,
            },
            {
              delayMs: 6000,
              step: 2,
              text: "udah ah, lanjut login aja yuk",
              speedMs: 44,
            },
          ],
        },
      };

      function applyIdlePhase(phase: IdlePhase) {
        if (!lcdStageEl || currentLcdMode !== "idle") return;
        clearIdleTimers();
        lcdStageEl.removeAttribute("data-idle-step");
        lcdStageEl.removeAttribute("data-lcd-variant");
        if (lcdMusicNoteEl) lcdMusicNoteEl.textContent = "♪";
        lcdStageEl.setAttribute("data-idle-phase", phase);
        if (document.hidden || isLcdOffscreen) {
          syncLcdPauseState();
          return;
        }

        if (phase === "look") {
          const lookVar = pickDifferentIndex(
            LOOK_VARIANTS.length,
            lastLookVariant,
          );
          lastLookVariant = lookVar;
          lcdStageEl.setAttribute("data-lcd-variant", String(lookVar));
          setLcdSpeech(LOOK_VARIANTS[lookVar], 46);
          const showGreet = idleCycleRound === 0 || idleCycleRound % 3 === 0;
          idleCycleTimer = setTimeout(
            () =>
              applyIdlePhase(showGreet ? "question" : pickRandomIdlePhase()),
            10_000,
          );
        } else if (phase === "question") {
          setLcdSpeech("eh ada yang mau login kah?", 48);
          idleCycleTimer = setTimeout(
            () => applyIdlePhase("greet-smile"),
            10_000,
          );
        } else if (phase === "greet-smile") {
          setLcdSpeech("eh hai kamu..", 75);
          idleCycleTimer = setTimeout(() => applyIdlePhase("greet-talk"), 2000);
        } else if (phase === "greet-talk") {
          idleCycleRound += 1;
          setLcdSpeech("kenalin aku emo aku robot absen", 55);
          idleCycleTimer = setTimeout(
            () => applyIdlePhase(pickRandomIdlePhase()),
            10_000,
          );
        } else if (phase === "sleep") {
          idleCycleRound += 1;
          setLcdSpeech("Zzz...", 65);
          idleCycleTimer = setTimeout(() => applyIdlePhase("look"), 60_000);
        } else {
          const cfg = IDLE_ACTIVITIES[phase];
          scheduleIdleActivity(cfg.totalMs, cfg.steps, cfg.resolveNext);
        }
      }

      function startIdleCycle() {
        clearLcdTimers();
        resetLcdDragOffsets();
        idleCycleRound = 0;
        currentLcdMode = "idle";
        if (!lcdStageEl) return;
        lcdStageEl.setAttribute("data-lcd-mode", "idle");
        applyIdlePhase("look");
      }

      function updateEyeReadTracking(textLen: number) {
        if (!lcdEyesLookEl) return;
        const offsetX =
          textLen === 0 ? 0 : Math.max(-7, Math.min(7, (textLen - 8) * 1.1));
        lcdEyesLookEl.style.setProperty(
          "--lcd-eye-x",
          `${offsetX.toFixed(1)}px`,
        );
        if (trackCenterTimer) clearTimeout(trackCenterTimer);
        trackCenterTimer = setTimeout(() => {
          lcdEyesLookEl.style.setProperty("--lcd-eye-x", "0px");
        }, 700);
      }

      function syncInputFrame(mode: "input-name" | "input-rfid") {
        if (!lcdInputPreviewEl) return;
        if (mode === "input-name") {
          const val = inputName?.value.trim() || "";
          const hasText = val.length > 0;
          lcdInputPreviewEl.textContent = hasText
            ? val
            : "Ketik nama lengkap Anda...";
          lcdInputPreviewEl.className = hasText
            ? `block min-w-0 font-sans font-bold text-white [overflow-wrap:anywhere] line-clamp-2 leading-snug ${val.length > 22 ? "text-[11px]" : "text-xs sm:text-[13px]"}`
            : "block font-sans font-medium text-sky-200/80 text-xs";
          updateEyeReadTracking(val.length);
        } else {
          const uid = inputRfid?.value.trim() || "";
          const hasUid = uid.length > 0;
          lcdInputPreviewEl.textContent = formatUidPreview(uid);
          lcdInputPreviewEl.className = hasUid
            ? "block font-mono font-bold tracking-wider text-sky-100 text-xs sm:text-[13px] break-all"
            : "block font-sans font-medium text-sky-200/80 text-xs";
          updateEyeReadTracking(uid.length);
        }
      }

      function scheduleInactivityIdle(waitMs: number = 10_000) {
        if (inactivityIdleTimer) clearTimeout(inactivityIdleTimer);
        inactivityIdleTimer = setTimeout(() => {
          if (
            currentLcdMode === "input-name" ||
            currentLcdMode === "input-rfid"
          ) {
            startIdleCycle();
          }
        }, waitMs);
      }

      function enterInputMode(
        mode: "input-name" | "input-rfid",
        fromErrorRecovery: boolean = false,
      ) {
        if (isLockedLcdMode()) return;
        resetLcdDragOffsets();
        const isSwitchingMode = currentLcdMode !== mode;
        clearIdleTimers();
        if (blurIdleTimer) {
          clearTimeout(blurIdleTimer);
          blurIdleTimer = null;
        }
        if (errorRecoveryTimer) {
          clearTimeout(errorRecoveryTimer);
          errorRecoveryTimer = null;
        }
        if (gestureStopTimer) {
          clearTimeout(gestureStopTimer);
          gestureStopTimer = null;
        }
        if (sequenceTimer) {
          clearTimeout(sequenceTimer);
          sequenceTimer = null;
        }

        lastInputMode = mode;
        currentLcdMode = mode;
        if (!lcdStageEl) return;
        lcdStageEl.setAttribute("data-lcd-mode", mode);

        if (isSwitchingMode) {
          if (mode === "input-name") {
            setLcdSpeech("Masukkan nama kamu", 34);
          } else {
            setLcdSpeech("masukan id kartu RFID kamu", 34);
          }
        }
        syncInputFrame(mode);
        const hasInputFocus =
          document.activeElement === inputName ||
          document.activeElement === inputRfid;
        scheduleInactivityIdle(
          fromErrorRecovery && !hasInputFocus ? 4500 : 10_000,
        );
      }

      function enterLoadingMode() {
        clearLcdTimers();
        resetLcdDragOffsets();
        currentLcdMode = "loading";
        if (!lcdStageEl) return;
        lcdStageEl.setAttribute("data-lcd-mode", "loading");
        setLcdSpeech("Memverifikasi data...", 38);
      }

      function enterErrorMode(
        robotComment: string,
        alertText: string,
        returnTo: "input-name" | "input-rfid",
      ) {
        clearLcdTimers();
        resetLcdDragOffsets();
        hideAlert();
        lastInputMode = returnTo;
        currentLcdMode = "error";
        showAlert(alertText);
        if (!lcdStageEl) return;
        lcdStageEl.setAttribute("data-lcd-mode", "error");

        setLcdSpeech(robotComment, 34, () => {
          errorRecoveryTimer = setTimeout(() => {
            if (currentLcdMode === "error") {
              enterInputMode(lastInputMode, true);
            }
          }, 2200);
        });
      }

      function runSuccessSequence(
        officialName: string,
        targetUrl: string,
        needsProfileCompletion = false,
      ) {
        clearLcdTimers();
        resetLcdDragOffsets();
        currentLcdMode = "success-smile";
        lcdStageEl?.setAttribute("data-lcd-mode", "success-smile");
        setLcdSpeech("...", 75);

        sequenceTimer = setTimeout(() => {
          currentLcdMode = "success-talk";
          lcdStageEl?.setAttribute("data-lcd-mode", "success-talk");
          const greetingText = needsProfileCompletion
            ? `Kartu terdaftar! Halo ${officialName}, yuk lengkapi datamu sebentar.`
            : `kartu kamu ada! welcome, ${officialName}.`;
          setLcdSpeech(greetingText, needsProfileCompletion ? 36 : 42, () => {
            sequenceTimer = setTimeout(() => {
              currentLcdMode = "redirecting";
              lcdStageEl?.setAttribute("data-lcd-mode", "redirecting");
              setLcdSpeech("sabar ya...", 35);
              sequenceTimer = setTimeout(() => {
                window.location.href = targetUrl;
              }, 2000);
            }, 850);
          });
        }, 520);
      }

      function scheduleBlurIdleCheck() {
        if (blurIdleTimer) clearTimeout(blurIdleTimer);
        blurIdleTimer = setTimeout(() => {
          const active = document.activeElement;
          if (
            active === inputName ||
            active === inputRfid ||
            active === btnClearName ||
            active === btnClearRfid ||
            active === submitBtn
          ) {
            return;
          }
          if (
            currentLcdMode === "input-name" ||
            currentLcdMode === "input-rfid"
          ) {
            startIdleCycle();
          }
        }, 100);
      }

      function toggleClearBtn(btn: HTMLElement | null, hasValue: boolean) {
        if (!btn) return;
        btn.classList.toggle("hidden", !hasValue);
        btn.classList.toggle("flex", hasValue);
      }

      inputName?.addEventListener("focus", () => enterInputMode("input-name"));
      inputName?.addEventListener("click", () => enterInputMode("input-name"));
      inputName?.addEventListener("blur", scheduleBlurIdleCheck);
      inputName?.addEventListener("input", () => {
        toggleClearBtn(btnClearName, inputName.value.length > 0);
        if (currentLcdMode !== "input-name") {
          enterInputMode("input-name");
        } else {
          syncInputFrame("input-name");
          scheduleInactivityIdle();
        }
      });

      btnClearName?.addEventListener("click", () => {
        if (inputName && !isLockedLcdMode()) {
          inputName.value = "";
          toggleClearBtn(btnClearName, false);
          enterInputMode("input-name");
          inputName.focus();
        }
      });

      inputName?.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          inputName.blur();
          if (!isLockedLcdMode()) startIdleCycle();
          return;
        }
        if (e.key === "Enter" && !inputRfid?.value.trim()) {
          e.preventDefault();
          inputRfid?.focus();
        }
      });

      inputRfid?.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          inputRfid.blur();
          if (!isLockedLcdMode()) startIdleCycle();
        }
      });

      inputRfid?.addEventListener("focus", () => enterInputMode("input-rfid"));
      inputRfid?.addEventListener("click", () => enterInputMode("input-rfid"));
      inputRfid?.addEventListener("blur", scheduleBlurIdleCheck);
      inputRfid?.addEventListener("input", () => {
        const cleaned = inputRfid.value.replace(/[^0-9]/g, "").slice(0, 15);
        if (inputRfid.value !== cleaned) inputRfid.value = cleaned;
        toggleClearBtn(btnClearRfid, cleaned.length > 0);
        if (currentLcdMode !== "input-rfid") {
          enterInputMode("input-rfid");
        } else {
          syncInputFrame("input-rfid");
          scheduleInactivityIdle();
        }
      });

      btnClearRfid?.addEventListener("click", () => {
        if (inputRfid && !isLockedLcdMode()) {
          inputRfid.value = "";
          toggleClearBtn(btnClearRfid, false);
          enterInputMode("input-rfid");
          inputRfid.focus();
        }
      });

      // Gestur Sentuh Interaktif LCD (Gesek Kiri-Kanan = Kekocok, Usap Atas-Bawah = Elus)
      if (lcdScreenEl && lcdStageEl) {
        let isPointerDown = false;
        let startX = 0;
        let startY = 0;
        let lastX = 0;
        let lastY = 0;
        let accumDx = 0;
        let accumDy = 0;
        let activeGesture: "none" | "shake" | "pet" = "none";
        let hasFinishedGesture = false;
        let gestureRafId: number | null = null;
        let pendingDragX = 0;
        let pendingDragY = 0;
        let pendingDragRot = 0;

        const recoverFromGesture = () => {
          if (isLockedLcdMode()) return;
          if (
            currentLcdMode !== "shake-after" &&
            currentLcdMode !== "pet-after"
          )
            return;
          if (
            returnModeAfterGesture === "input-name" ||
            returnModeAfterGesture === "input-rfid"
          ) {
            enterInputMode(returnModeAfterGesture, true);
          } else {
            startIdleCycle();
          }
        };

        const finishActiveGesture = () => {
          if (gestureStopTimer) {
            clearTimeout(gestureStopTimer);
            gestureStopTimer = null;
          }
          if (gestureRafId) {
            cancelAnimationFrame(gestureRafId);
            gestureRafId = null;
          }
          resetLcdDragOffsets();
          if (hasFinishedGesture || isLockedLcdMode()) return;

          if (activeGesture === "shake" && accumDx >= 18) {
            hasFinishedGesture = true;
            clearLcdTimers();
            const shakePhrases = [
              "Aduh pusing...",
              "Aduh pusing!",
              "Aduh pusing nih...",
            ];
            lastShakeVariant = pickDifferentIndex(
              shakePhrases.length,
              lastShakeVariant,
            );
            currentLcdMode = "shake-after";
            lcdStageEl.setAttribute("data-lcd-mode", "shake-after");
            lcdStageEl.setAttribute(
              "data-lcd-variant",
              String(lastShakeVariant),
            );
            setLcdSpeech(shakePhrases[lastShakeVariant], 36, () => {
              sequenceTimer = setTimeout(recoverFromGesture, 1600);
            });
          } else if (activeGesture === "pet" && accumDy >= 14) {
            hasFinishedGesture = true;
            clearLcdTimers();
            const petPhrases = ["humm hehehe", "heheh udah ah", "makasih hehe"];
            lastPetVariant = pickDifferentIndex(
              petPhrases.length,
              lastPetVariant,
            );
            currentLcdMode = "pet-after";
            lcdStageEl.setAttribute("data-lcd-mode", "pet-after");
            lcdStageEl.setAttribute("data-lcd-variant", String(lastPetVariant));
            setLcdSpeech(petPhrases[lastPetVariant], 38, () => {
              sequenceTimer = setTimeout(recoverFromGesture, 1500);
            });
          } else {
            activeGesture = "none";
          }
        };

        const beginActiveGesture = (gesture: "shake" | "pet") => {
          const prevGesture = activeGesture;
          activeGesture = gesture;
          if (prevGesture !== gesture) {
            clearLcdTimers();
            lcdStageEl.setAttribute("data-lcd-dragging", "true");
            if (gesture === "shake") {
              currentLcdMode = "shaking";
              lcdStageEl.setAttribute("data-lcd-mode", "shaking");
              setLcdSpeech("Waduh, goyang!", 28);
            } else {
              currentLcdMode = "petting";
              lcdStageEl.setAttribute("data-lcd-mode", "petting");
              setLcdSpeech("Mmm... nyaman...", 34);
            }
          }
        };

        const flushDragFrame = () => {
          gestureRafId = null;
          if (!isPointerDown || hasFinishedGesture || !lcdStageEl) return;
          lcdStageEl.style.setProperty(
            "--lcd-drag-x",
            `${pendingDragX.toFixed(1)}px`,
          );
          lcdStageEl.style.setProperty(
            "--lcd-drag-y",
            `${pendingDragY.toFixed(1)}px`,
          );
          lcdStageEl.style.setProperty(
            "--lcd-drag-rot",
            `${pendingDragRot.toFixed(1)}deg`,
          );
        };

        lcdScreenEl.addEventListener(
          "pointerdown",
          (e: PointerEvent) => {
            if (isLockedLcdMode()) return;
            const wasSleeping =
              currentLcdMode === "idle" &&
              lcdStageEl.getAttribute("data-idle-phase") === "sleep";

            isPointerDown = true;
            startX = e.clientX;
            startY = e.clientY;
            lastX = e.clientX;
            lastY = e.clientY;
            accumDx = 0;
            accumDy = 0;
            activeGesture = "none";
            hasFinishedGesture = false;

            if (
              currentLcdMode === "input-name" ||
              currentLcdMode === "input-rfid"
            ) {
              returnModeAfterGesture = currentLcdMode;
            } else if (
              currentLcdMode !== "shaking" &&
              currentLcdMode !== "shake-after" &&
              currentLcdMode !== "petting" &&
              currentLcdMode !== "pet-after"
            ) {
              returnModeAfterGesture = "idle";
            }

            if (wasSleeping) {
              clearLcdTimers();
              resetLcdDragOffsets();
              currentLcdMode = "awake";
              lcdStageEl.setAttribute("data-lcd-mode", "awake");
              setLcdSpeech("eh iya iya, maaf ketiduran", 34, () => {
                sequenceTimer = setTimeout(() => {
                  if (currentLcdMode === "awake") startIdleCycle();
                }, 1600);
              });
            }

            try {
              lcdScreenEl.setPointerCapture(e.pointerId);
            } catch {}
          },
          { passive: true },
        );

        lcdScreenEl.addEventListener(
          "pointermove",
          (e: PointerEvent) => {
            if (!isPointerDown || hasFinishedGesture || isLockedLcdMode())
              return;
            const stepDx = e.clientX - lastX;
            const stepDy = e.clientY - lastY;
            lastX = e.clientX;
            lastY = e.clientY;

            const absStepX = Math.abs(stepDx);
            const absStepY = Math.abs(stepDy);
            accumDx += absStepX;
            accumDy += absStepY;

            if (accumDx + accumDy < 10) return;

            if (activeGesture === "none") {
              beginActiveGesture(accumDx >= accumDy ? "shake" : "pet");
            } else if (
              activeGesture === "shake" &&
              absStepY > absStepX * 1.6 &&
              absStepY > 5
            ) {
              beginActiveGesture("pet");
            } else if (
              activeGesture === "pet" &&
              absStepX > absStepY * 1.6 &&
              absStepX > 5
            ) {
              beginActiveGesture("shake");
            }

            if (activeGesture === "shake") {
              pendingDragX = Math.max(
                -15,
                Math.min(15, (e.clientX - startX) * 0.42),
              );
              pendingDragY = Math.max(
                -3,
                Math.min(3, (e.clientY - startY) * 0.12),
              );
              pendingDragRot = pendingDragX * 0.65;
            } else if (activeGesture === "pet") {
              pendingDragX = Math.max(
                -5,
                Math.min(5, (e.clientX - startX) * 0.15),
              );
              pendingDragY = Math.max(
                -8,
                Math.min(8, (e.clientY - startY) * 0.35),
              );
              pendingDragRot = 0;
            }

            if (!gestureRafId) {
              gestureRafId = requestAnimationFrame(flushDragFrame);
            }

            if (Math.hypot(stepDx, stepDy) >= 1.5) {
              if (gestureStopTimer) clearTimeout(gestureStopTimer);
              gestureStopTimer = setTimeout(() => {
                if (
                  isPointerDown &&
                  !hasFinishedGesture &&
                  activeGesture !== "none"
                ) {
                  finishActiveGesture();
                }
              }, 380);
            }
          },
          { passive: true },
        );

        const releaseLcdPointer = (e: PointerEvent) => {
          if (!isPointerDown) return;
          isPointerDown = false;
          try {
            if (lcdScreenEl.hasPointerCapture(e.pointerId)) {
              lcdScreenEl.releasePointerCapture(e.pointerId);
            }
          } catch {}
          finishActiveGesture();
        };

        lcdScreenEl.addEventListener("pointerup", releaseLcdPointer, {
          passive: true,
        });
        lcdScreenEl.addEventListener("pointercancel", releaseLcdPointer, {
          passive: true,
        });
      }

      startIdleCycle();

      // Status Sesi Sekolah Real-Time (WIB)
      function toMins(t: string): number {
        const [h, m] = (t || "00:00").split(":").map(Number);
        return (h || 0) * 60 + (m || 0);
      }

      let cachedSettings: Record<string, any> | null = null;
      let cachedHolidays: any[] = [];
      let lastScheduleFetchAt = 0;

      function setBannerStatusUI(text: string, dotColorClass: string) {
        const desktopTxt = document.getElementById("school-live-text");
        const desktopDot = document.getElementById("school-live-dot");
        const mobileTxt = document.getElementById("mobile-live-text");
        const mobileDot = document.getElementById("mobile-live-dot");
        if (desktopTxt) desktopTxt.textContent = text;
        if (desktopDot)
          desktopDot.className = `w-2 h-2 rounded-full ${dotColorClass} shrink-0`;
        if (mobileTxt) mobileTxt.textContent = text;
        if (mobileDot)
          mobileDot.className = `w-1.5 h-1.5 rounded-full ${dotColorClass} shrink-0`;
      }

      function renderLiveSchoolBanner() {
        const wibParts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).formatToParts(new Date());
        const getP = (type: string) =>
          wibParts.find((p) => p.type === type)?.value || "00";
        const todayStr = `${getP("year")}-${getP("month")}-${getP("day")}`;
        const hour = (parseInt(getP("hour"), 10) || 0) % 24;
        const minute = parseInt(getP("minute"), 10) || 0;
        const curMin = hour * 60 + minute;

        const skyPhase =
          hour >= 5 && hour < 11
            ? "pagi"
            : hour >= 11 && hour < 15
              ? "siang"
              : hour >= 15 && hour < 18
                ? "sore"
                : "malam";
        document.body.dataset.skyPhase = skyPhase;

        const matchedHol = cachedHolidays.find(
          (h: any) =>
            h.isActive !== false &&
            todayStr >= h.startDate &&
            todayStr <= h.endDate,
        );
        const isSunday = new Date(`${todayStr}T12:00:00+07:00`).getDay() === 0;

        if (matchedHol || isSunday) {
          setBannerStatusUI(
            matchedHol ? `Libur: ${matchedHol.label}` : "Hari minggu libur",
            "bg-rose-400",
          );
          return;
        }

        const buka = cachedSettings?.jamBuka || "06:15";
        const toleransi = cachedSettings?.jamToleransi || "07:40";
        const pulang = cachedSettings?.jamPulang || "13:30";
        const tutupPulang = cachedSettings?.jamTutupPulang || "15:00";

        if (curMin < toMins(buka)) {
          setBannerStatusUI(`absensi di buka ${buka} WIB`, "bg-amber-400");
        } else if (curMin <= toMins(toleransi)) {
          setBannerStatusUI("absen pagi di buka", "bg-emerald-400");
        } else if (curMin < toMins(pulang)) {
          setBannerStatusUI("Jam KBM Berlangsung", "bg-sky-400");
        } else if (curMin <= toMins(tutupPulang)) {
          setBannerStatusUI("absen pulang di buka", "bg-emerald-400");
        } else {
          setBannerStatusUI("Di Luar Jam Sekolah", "bg-slate-300");
        }
      }

      async function loadLiveSchoolBanner(forceFetch: boolean = false) {
        try {
          const isStale = Date.now() - lastScheduleFetchAt >= 60_000;
          if (forceFetch || !cachedSettings || isStale) {
            const [setRes, holRes] = await Promise.all([
              fetch("/api/settings")
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null),
              fetch("/api/holidays?active=1")
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null),
            ]);
            if (setRes) cachedSettings = setRes;
            if (Array.isArray(holRes?.holidays))
              cachedHolidays = holRes.holidays;
            if (setRes || holRes) lastScheduleFetchAt = Date.now();
          }
          renderLiveSchoolBanner();
        } catch {
          setBannerStatusUI("Portal Siap", "bg-emerald-400");
        }
      }

      loadLiveSchoolBanner(true);
      setInterval(() => {
        if (!document.hidden) loadLiveSchoolBanner();
      }, 30_000);
      function syncLcdPauseState() {
        if (!lcdStageEl) return;
        const shouldPause = document.hidden || isLcdOffscreen;
        if (shouldPause) {
          lcdStageEl.setAttribute("data-lcd-paused", "true");
          if (currentLcdMode === "idle") {
            clearIdleTimers();
            if (typewriterTimer) {
              clearTimeout(typewriterTimer);
              typewriterTimer = null;
            }
          }
          return;
        }
        const wasPaused = lcdStageEl.getAttribute("data-lcd-paused") === "true";
        lcdStageEl.removeAttribute("data-lcd-paused");
        if (wasPaused && currentLcdMode === "idle") {
          const resumePhase =
            (lcdStageEl.getAttribute("data-idle-phase") as IdlePhase | null) ||
            "look";
          applyIdlePhase(resumePhase);
        }
      }

      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) loadLiveSchoolBanner(true);
        syncLcdPauseState();
      });

      if ("IntersectionObserver" in window && lcdStageEl) {
        const lcdVisibilityObserver = new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (!entry) return;
            isLcdOffscreen = !entry.isIntersecting;
            syncLcdPauseState();
          },
          { threshold: 0.05 },
        );
        lcdVisibilityObserver.observe(lcdStageEl);
      }

      // Modal Bantuan UID Kartu RFID
      const helpModal = document.getElementById("rfid-help-modal");
      const btnHelpRfid = document.getElementById("btn-help-rfid");
      const btnCloseHelp = document.getElementById("btn-close-help-modal");
      const btnOkHelp = document.getElementById("btn-ok-help-modal");

      function openHelpModal() {
        helpModal?.classList.remove("hidden");
        helpModal?.classList.add("flex");
        (btnOkHelp as HTMLButtonElement | null)?.focus();
      }
      function closeHelpModal() {
        helpModal?.classList.add("hidden");
        helpModal?.classList.remove("flex");
        btnHelpRfid?.focus();
      }

      btnHelpRfid?.addEventListener("click", openHelpModal);
      btnCloseHelp?.addEventListener("click", closeHelpModal);
      btnOkHelp?.addEventListener("click", closeHelpModal);
      helpModal?.addEventListener("click", (e) => {
        if (e.target === helpModal) closeHelpModal();
      });
      document.addEventListener("keydown", (e) => {
        if (
          e.key === "Escape" &&
          helpModal &&
          !helpModal.classList.contains("hidden")
        ) {
          closeHelpModal();
        }
      });

      function showAlert(msg: string) {
        if (alertBox && alertMsg) {
          alertMsg.textContent = msg;
          alertBox.classList.remove("hidden");
          alertBox.classList.add("flex");
        }
      }

      function hideAlert() {
        if (alertBox) {
          alertBox.classList.add("hidden");
          alertBox.classList.remove("flex");
        }
      }

      function setSubmitIdle() {
        if (!submitBtn) return;
        submitBtn.disabled = false;
        submitBtn.className =
          "w-full min-h-[48px] py-3 px-6 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] text-white font-bold text-sm shadow-md shadow-blue-700/20 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
        submitBtn.innerHTML =
          '<span>Masuk</span><span class="material-symbols-outlined text-base">arrow_forward</span>';
      }

      let isSubmitting = false;

      async function submitLogin(e?: Event) {
        if (e) e.preventDefault();
        if (isSubmitting) return;

        hideAlert();

        const name = inputName?.value.trim() || "";
        const rfidUid = inputRfid?.value.trim().toUpperCase() || "";

        if (!name) {
          enterErrorMode(
            "Aduh, nama lengkapnya belum diisi nih.",
            "Nama Lengkap wajib diisi.",
            "input-name",
          );
          return;
        }
        if (!rfidUid) {
          enterErrorMode(
            "Aduh, ID Kartu RFID-nya belum diisi nih.",
            "ID Kartu RFID wajib diisi.",
            "input-rfid",
          );
          return;
        }
        if (rfidUid.length < 6 || rfidUid.length > 15) {
          enterErrorMode(
            "Aduh, ID Kartu / Kode Login harus 6-15 digit ya.",
            "ID Kartu RFID / Kode Login harus terdiri dari 6-15 digit angka.",
            "input-rfid",
          );
          return;
        }

        isSubmitting = true;
        enterLoadingMode();
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.className =
            "w-full min-h-[48px] py-3 px-6 rounded-xl bg-blue-700/75 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 cursor-not-allowed";
          submitBtn.textContent = "Memproses...";
        }

        try {
          const res = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, rfidUid }),
          });

          const data = await res.json();

          if (!res.ok) {
            isSubmitting = false;
            setSubmitIdle();
            enterErrorMode(
              "Aduh, salah nih! Pastikan nama atau ID-nya sesuai ya.",
              data.message || "Login gagal, periksa kembali data Anda.",
              lastInputMode,
            );
            return;
          }

          clearClientDataCaches();
          void clearPrivateHtmlCaches();
          localStorage.setItem("auth_civitas", JSON.stringify(data.civitas));
          localStorage.setItem(
            "auth_role",
            data.canAccessDashboard ? "admin" : data.role,
          );
          sessionStorage.setItem("auth_active", "true");
          document.cookie = `auth_session=${encodeURIComponent(data.canAccessDashboard ? "admin" : data.role)}; path=/; max-age=86400; SameSite=Lax`;

          if (submitBtn) {
            submitBtn.className =
              "w-full min-h-[48px] py-3 px-6 rounded-xl bg-emerald-600 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 cursor-not-allowed";
            submitBtn.textContent = "Terverifikasi";
          }

          const officialName = (
            data?.civitas?.name ||
            name ||
            "Civitas"
          ).trim();
          const targetUrl =
            data.redirectUrl || `/profil-siswa?id=${data.civitas.id}&auth=true`;
          runSuccessSequence(
            officialName,
            targetUrl,
            Boolean(data?.needsProfileCompletion),
          );
        } catch (err: any) {
          isSubmitting = false;
          setSubmitIdle();
          enterErrorMode(
            "Koneksi gagal nih, coba periksa jaringan ya.",
            "Koneksi server gagal: " +
              (err?.message || "Periksa jaringan Anda."),
            lastInputMode,
          );
        }
      }

      form?.addEventListener("submit", submitLogin);

      // Ringan 60fps Sky & Mountain Parallax (Desktop only, nonaktif di HP & reduced-motion)
      (function initSkyParallax() {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const finePointer = window.matchMedia("(pointer: fine)").matches;
        if (reduceMotion || !finePointer) return;

        const layers = Array.from(document.querySelectorAll<SVGGElement>(".sky-parallax-layer"));
        if (!layers.length) return;

        let targetX = 0;
        let targetY = 0;
        let currentX = 0;
        let currentY = 0;
        let rafId = 0;

        const tick = () => {
          currentX += (targetX - currentX) * 0.08;
          currentY += (targetY - currentY) * 0.08;
          for (const layer of layers) {
            const depth = Number(layer.dataset.depth || 12);
            layer.style.transform = `translate3d(${(currentX * depth).toFixed(2)}px, ${(currentY * depth * 0.45).toFixed(2)}px, 0)`;
          }
          if (Math.abs(targetX - currentX) > 0.002 || Math.abs(targetY - currentY) > 0.002) {
            rafId = requestAnimationFrame(tick);
          } else {
            rafId = 0;
          }
        };

        window.addEventListener("pointermove", (e) => {
          const w = window.innerWidth || 1;
          const h = window.innerHeight || 1;
          targetX = (e.clientX / w - 0.5) * -2;
          targetY = (e.clientY / h - 0.5) * -2;
          if (!rafId) rafId = requestAnimationFrame(tick);
        }, { passive: true });
      })();

      const syncTabAnimationState = () => {
        document.body.classList.toggle("tab-paused", document.hidden);
      };
      document.addEventListener("visibilitychange", syncTabAnimationState);
      syncTabAnimationState();

      // Efek Ketikan Navbar: Nama Sekolah <-> Ucapan Waktu WIB
      (function initNavbarTypingBrand() {
        const textEl = document.getElementById("navbar-brand-typed");
        const caretEl = document.getElementById("navbar-brand-caret");
        if (!textEl) return;

        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const isCompactMobile = () => window.innerWidth < 640;
        const getSchoolName = () =>
          isCompactMobile() ? "SMK Ma'arif 01 PDRT" : "SMK Ma'arif 01 Padang Ratu";
        const getCreatorText = () => "Built by Fahri Ramadan";
        const phaseGreetingMap: Record<string, { text: string; color: string }> = {
          pagi: { text: "Selamat Pagi", color: "#bae6fd" },
          siang: { text: "Selamat Siang", color: "#fef08a" },
          sore: { text: "Selamat Sore", color: "#fed7aa" },
          malam: { text: "Selamat Malam", color: "#c7d2fe" },
        };

        if (reduceMotion) {
          textEl.textContent = getSchoolName();
          textEl.style.color = "#ffffff";
          if (caretEl) caretEl.classList.add("hidden");
          return;
        }

        const modeKeys = ["school", "greeting", "creator"] as const;
        let currentModeIdx = 0;
        let timerId: number | null = null;
        let currentText = getSchoolName();
        textEl.textContent = currentText;

        const schedule = (fn: () => void, delay: number) => {
          if (timerId !== null) window.clearTimeout(timerId);
          timerId = window.setTimeout(() => {
            timerId = null;
            if (document.hidden) {
              schedule(fn, 600);
              return;
            }
            fn();
          }, delay);
        };

        const getTarget = () => {
          const mode = modeKeys[currentModeIdx];
          if (mode === "school") return { text: getSchoolName(), color: "#ffffff" };
          if (mode === "creator") return { text: getCreatorText(), color: "#e2e8f0" };
          const phase = document.body.dataset.skyPhase || "malam";
          return phaseGreetingMap[phase] || phaseGreetingMap.malam;
        };

        const pickNextModeIdx = () => {
          const candidates = [0, 1, 2].filter((idx) => idx !== currentModeIdx);
          currentModeIdx = candidates[Math.floor(Math.random() * candidates.length)];
        };

        const typeNext = () => {
          const target = getTarget();
          textEl.style.color = target.color;
          if (currentText.length < target.text.length) {
            currentText = target.text.slice(0, currentText.length + 1);
            textEl.textContent = currentText;
            schedule(typeNext, 70);
          } else {
            schedule(eraseNext, 5000);
          }
        };

        const eraseNext = () => {
          if (currentText.length > 0) {
            currentText = currentText.slice(0, -1);
            textEl.textContent = currentText;
            schedule(eraseNext, 40);
          } else {
            pickNextModeIdx();
            schedule(typeNext, 350);
          }
        };

        schedule(eraseNext, 5000);
      })();
}
