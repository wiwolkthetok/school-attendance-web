// ============================================================================
// 3D ORBIT CARD CONTROLLER & MULTI-MAJOR THEME ENGINE
// Hardware-accelerated CSS 3D matrix transform with zero-bloat mobile touch support
// ============================================================================

export interface Card3DController {
  wrapper: HTMLElement;
  inner: HTMLElement;
  rotX: number;
  rotY: number;
  isDragging: boolean;
  startX: number;
  startY: number;
  initRotX: number;
  initRotY: number;
  rafId: number | null;
  glareEl: HTMLElement | null;
}

let activeCardController: Card3DController | null = null;

export function initCard3DOrbitController(): void {
  const wrapper = document.getElementById("rfid-card-3d-wrapper");
  const inner = document.getElementById("rfid-3d-card-inner");
  const glare = document.getElementById("card-front-glare");
  const btnFlip = document.getElementById("btn-flip-card");
  const btnReset = document.getElementById("btn-reset-card-3d");
  const btnCopy = document.getElementById("btn-copy-card-uid");

  if (!wrapper || !inner || activeCardController) return;

  const state: Card3DController = {
    wrapper,
    inner,
    rotX: 0,
    rotY: 0,
    isDragging: false,
    startX: 0,
    startY: 0,
    initRotX: 0,
    initRotY: 0,
    rafId: null,
    glareEl: glare,
  };
  activeCardController = state;

  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  const applyRotation = (smooth: boolean = false) => {
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
    inner.style.willChange = "transform";
    if (smooth) {
      inner.style.transition = "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)";
      const isFrontIdle = state.rotX === 0 && Math.abs(Math.round(state.rotY) % 360) === 0;
      settleTimer = setTimeout(() => {
        if (!state.isDragging) {
          inner.style.willChange = "auto";
          if (isFrontIdle) {
            state.rotY = 0;
            inner.style.transition = "none";
            inner.style.transform = "";
          }
        }
      }, 680);
    } else {
      inner.style.transition = "none";
    }
    inner.style.transform = `rotateX(${state.rotX.toFixed(2)}deg) rotateY(${state.rotY.toFixed(2)}deg)`;

    // Efek pantulan cahaya specular (glare sheen) dinamis
    if (state.glareEl) {
      state.glareEl.style.transition = smooth
        ? "opacity 0.25s ease, transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)"
        : "none";
      const normY = ((state.rotY % 360) + 360) % 360;
      const isFront = normY < 90 || normY > 270;
      if (isFront) {
        const shiftX = Math.max(-50, Math.min(50, (state.rotY % 360) * 0.7));
        const shiftY = Math.max(-50, Math.min(50, state.rotX * 0.7));
        state.glareEl.style.transform = `translate(${shiftX.toFixed(1)}%, ${shiftY.toFixed(1)}%)`;
        state.glareEl.style.opacity = Math.max(0.1, Math.min(0.5, 0.3 + (state.rotX / 120))).toString();
      } else {
        state.glareEl.style.opacity = "0";
      }
    }
  };

  // Pointer Events: Mendukung Mobile Touch & Desktop Mouse serentak
  wrapper.addEventListener("pointerdown", (e: PointerEvent) => {
    state.isDragging = true;
    state.startX = e.clientX;
    state.startY = e.clientY;
    state.initRotX = state.rotX;
    state.initRotY = state.rotY;
    wrapper.setPointerCapture(e.pointerId);
    applyRotation(false);
  });

  wrapper.addEventListener("pointermove", (e: PointerEvent) => {
    if (!state.isDragging) return;
    const deltaX = e.clientX - state.startX;
    const deltaY = e.clientY - state.startY;

    // Y Axis: Rotasi bebas 360 derajat mengelilingi kartu
    state.rotY = state.initRotY + deltaX * 0.55;
    // X Axis: Batas kemiringan realistis [-55, +55] derajat
    state.rotX = Math.max(-55, Math.min(55, state.initRotX - deltaY * 0.45));

    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = requestAnimationFrame(() => applyRotation(false));
  });

  const endDrag = (e: PointerEvent) => {
    if (!state.isDragging) return;
    state.isDragging = false;
    try {
      if (wrapper.hasPointerCapture(e.pointerId)) {
        wrapper.releasePointerCapture(e.pointerId);
      }
    } catch {}

    // Auto-settle cerdas: Saat berhenti diputar, kartu selalu kembali tegak (rotX = 0)
    // Jika sisi depan lebih dominan terlihat, kartu mengunci ke muka depan.
    // Jika sisi belakang lebih dominan terlihat, kartu mengunci ke muka belakang.
    const normY = ((state.rotY % 360) + 360) % 360;
    const isFrontDominant = normY < 90 || normY > 270;

    state.rotX = 0;
    if (isFrontDominant) {
      state.rotY = Math.round(state.rotY / 360) * 360;
    } else {
      state.rotY = Math.floor(state.rotY / 360) * 360 + 180;
    }

    applyRotation(true);
  };

  wrapper.addEventListener("pointerup", endDrag);
  wrapper.addEventListener("pointercancel", endDrag);

  // Tombol Balik: Balik 180 derajat ke sisi depan/belakang
  btnFlip?.addEventListener("click", (e) => {
    e.stopPropagation();
    const normY = ((state.rotY % 360) + 360) % 360;
    const isShowingFront = normY < 90 || normY > 270;
    state.rotX = 0;
    if (isShowingFront) {
      state.rotY = Math.floor(state.rotY / 360) * 360 + 180;
    } else {
      state.rotY = Math.round(state.rotY / 360) * 360;
    }
    applyRotation(true);
  });

  // Tombol Tegak: Reset sudut tegak lurus
  btnReset?.addEventListener("click", (e) => {
    e.stopPropagation();
    state.rotX = 0;
    state.rotY = 0;
    applyRotation(true);
  });

  // Ketuk dua kali (double tap / double click) untuk reset
  wrapper.addEventListener("dblclick", () => {
    state.rotX = 0;
    state.rotY = 0;
    applyRotation(true);
  });

  // Tombol Salin UID
  btnCopy?.addEventListener("click", () => {
    const cardUidEl = document.getElementById("card-uid-display");
    const rawUid = cardUidEl?.getAttribute("data-raw-uid") || cardUidEl?.textContent || "";
    const cleanedUid = rawUid.replace(/[^0-9A-Za-z]/g, "");

    if (cleanedUid && cleanedUid !== "-") {
      navigator.clipboard.writeText(cleanedUid).then(() => {
        const copyText = document.getElementById("copy-uid-text");
        const copyIcon = document.getElementById("copy-uid-icon");
        if (copyText) copyText.textContent = "Tersalin! ✓";
        if (copyIcon) {
          copyIcon.textContent = "check";
          copyIcon.className = "material-symbols-outlined text-base text-emerald-600";
        }
        setTimeout(() => {
          if (copyText) copyText.textContent = "Salin";
          if (copyIcon) {
            copyIcon.textContent = "content_copy";
            copyIcon.className = "material-symbols-outlined text-base text-slate-500";
          }
        }, 2000);
      });
    }
  });
}

// ============================================================================
// SINKRONISASI DATA KARTU & TEMA JURUSAN (RPL, AKL, GURU, ADMIN)
// ============================================================================
export interface CardProfileData {
  name: string;
  uid?: string;
  nisn?: string;
  className?: string;
  category?: string;
  role?: string;
  [key: string]: any;
}

export function syncCardProfile(
  civ: CardProfileData | any,
  formattedUid?: string,
  rawUid?: string,
  isAdmin?: boolean,
  isGuru?: boolean,
): void {
  if (!civ) return;

  const resolvedFormattedUid = formattedUid || civ.uid || "•••• •••• ••••";
  const resolvedRawUid = rawUid || civ.uid || "";

  const cardUidEl = document.getElementById("card-uid-display");
  const cardMockupUid = document.getElementById("card-mockup-uid");
  const cardMockupName = document.getElementById("card-mockup-name");
  const cardMockupType = document.getElementById("card-mockup-type");
  const cardMockupRoleBadge = document.getElementById("card-mockup-role-badge");
  const cardFrontFace = document.getElementById("card-front-face");
  const cardMockupMeta = document.getElementById("card-mockup-meta");

  const cardBackNameSig = document.getElementById("card-back-name-sig");
  const cardBackNisn = document.getElementById("card-back-nisn");
  const cardBackClass = document.getElementById("card-back-class");
  const cardBackUid = document.getElementById("card-back-uid");
  const cardBackMajor = document.getElementById("card-back-major");

  if (cardUidEl) {
    cardUidEl.textContent = resolvedFormattedUid;
    cardUidEl.setAttribute("data-raw-uid", resolvedRawUid);
  }
  if (cardMockupUid) {
    cardMockupUid.textContent = isAdmin
      ? "SYS-ADMIN KEY"
      : resolvedFormattedUid;
  }
  if (cardMockupName) cardMockupName.textContent = civ.name;

  // Penentuan tema jurusan / peran
  const role = civ.role || "siswa";
  const cat = String(civ.category || "").toLowerCase();
  const cls = String(civ.className || "").toUpperCase();

  let theme: "rpl" | "akl" | "guru" | "admin" = "rpl";
  if (isAdmin || role === "admin" || cat === "admin") {
    theme = "admin";
  } else if (isGuru || role === "guru" || cat === "guru") {
    theme = "guru";
  } else if (cat === "akl" || cls.includes("AKL") || cls.includes("AKUNTANSI")) {
    theme = "akl";
  } else {
    theme = "rpl";
  }

  // Sinkronisasi kelas tema (Solid base opaque + gradien berlapis tanpa transparansi tembus)
  if (cardFrontFace) {
    if (theme === "rpl") {
      cardFrontFace.className =
        "absolute inset-0 backface-hidden rounded-2xl bg-blue-950 bg-gradient-to-tr from-[#0a1e47] via-[#103d8f] to-[#1d5ec4] text-white p-4 sm:p-5 flex flex-col justify-between overflow-hidden border border-blue-400/35 shadow-xl [transform:translateZ(0)]";
      if (cardMockupType) {
        cardMockupType.textContent = "KARTU SISWA • RPL";
        cardMockupType.className = "text-[10px] font-mono font-bold uppercase tracking-widest text-blue-200 block";
      }
      if (cardMockupRoleBadge) {
        cardMockupRoleBadge.textContent = "RPL 13.56 MHz";
        cardMockupRoleBadge.className = "text-[10px] font-mono font-bold text-blue-200 bg-blue-950/90 px-2.5 py-1 rounded-lg border border-blue-400/40 shadow-2xs whitespace-nowrap";
      }
    } else if (theme === "akl") {
      cardFrontFace.className =
        "absolute inset-0 backface-hidden rounded-2xl bg-emerald-950 bg-gradient-to-tr from-[#03241b] via-[#064e3b] to-[#0c785d] text-white p-4 sm:p-5 flex flex-col justify-between overflow-hidden border border-emerald-400/35 shadow-xl [transform:translateZ(0)]";
      if (cardMockupType) {
        cardMockupType.textContent = "KARTU SISWA • AKL";
        cardMockupType.className = "text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-200 block";
      }
      if (cardMockupRoleBadge) {
        cardMockupRoleBadge.textContent = "AKL 13.56 MHz";
        cardMockupRoleBadge.className = "text-[10px] font-mono font-bold text-emerald-200 bg-emerald-950/90 px-2.5 py-1 rounded-lg border border-emerald-400/40 shadow-2xs whitespace-nowrap";
      }
    } else if (theme === "guru") {
      cardFrontFace.className =
        "absolute inset-0 backface-hidden rounded-2xl bg-rose-950 bg-gradient-to-tr from-[#2b040f] via-[#54091e] to-[#8c1133] text-white p-4 sm:p-5 flex flex-col justify-between overflow-hidden border border-rose-400/35 shadow-xl [transform:translateZ(0)]";
      if (cardMockupType) {
        cardMockupType.textContent = "KARTU AKSES DEWAN GURU";
        cardMockupType.className = "text-[10px] font-mono font-bold uppercase tracking-widest text-rose-200 block";
      }
      if (cardMockupRoleBadge) {
        cardMockupRoleBadge.textContent = "GURU 13.56 MHz";
        cardMockupRoleBadge.className = "text-[10px] font-mono font-bold text-amber-200 bg-rose-950/90 px-2.5 py-1 rounded-lg border border-amber-400/40 shadow-2xs whitespace-nowrap";
      }
    } else {
      // Admin
      cardFrontFace.className =
        "absolute inset-0 backface-hidden rounded-2xl bg-slate-950 bg-gradient-to-tr from-[#06080e] via-[#151c27] to-[#252f3f] text-white p-4 sm:p-5 flex flex-col justify-between overflow-hidden border border-amber-400/45 shadow-[0_0_20px_rgba(251,191,36,0.15)] [transform:translateZ(0)]";
      if (cardMockupType) {
        cardMockupType.textContent = "KARTU AKSES ADMINISTRATOR";
        cardMockupType.className = "text-[10px] font-mono font-bold uppercase tracking-widest text-amber-300 block";
      }
      if (cardMockupRoleBadge) {
        cardMockupRoleBadge.textContent = "ADMIN 13.56 MHz";
        cardMockupRoleBadge.className = "text-[10px] font-mono font-bold text-amber-300 bg-slate-950/90 px-2.5 py-1 rounded-lg border border-amber-500/50 shadow-2xs whitespace-nowrap";
      }
    }
  }

  // Baris Info Depan (Kelas • NISN/NIP)
  if (cardMockupMeta) {
    const idLabel = isAdmin ? "NIP Admin" : isGuru ? "NUPTK" : "NISN";
    const idVal = civ.identifier || civ.nisn || civ.id || "-";
    const classVal = civ.className || (isAdmin ? "Administrator" : isGuru ? "Dewan Guru" : "Siswa");
    cardMockupMeta.textContent = `${classVal} • ${idLabel}: ${idVal}`;
  }

  // Sinkronisasi Sisi Belakang Kartu
  if (cardBackNameSig) cardBackNameSig.textContent = civ.name;
  if (cardBackNisn) {
    cardBackNisn.textContent = civ.identifier || civ.nisn || civ.id || "-";
  }
  if (cardBackClass) {
    cardBackClass.textContent = civ.className || (isAdmin ? "Admin" : isGuru ? "Guru" : "Siswa");
  }
  if (cardBackUid) {
    cardBackUid.textContent = resolvedRawUid || resolvedFormattedUid || "-";
  }
  if (cardBackMajor) {
    cardBackMajor.textContent =
      theme === "rpl"
        ? "REKAYASA PERANGKAT LUNAK"
        : theme === "akl"
          ? "AKUNTANSI & KEUANGAN LEMBAGA"
          : theme === "guru"
            ? "DEWAN GURU & PENDIDIK"
            : "ADMINISTRASI PUSAT";
    cardBackMajor.className =
      theme === "rpl"
        ? "text-[7.5px] font-mono tracking-wider text-blue-400 font-bold uppercase"
        : theme === "akl"
          ? "text-[7.5px] font-mono tracking-wider text-emerald-400 font-bold uppercase"
          : theme === "guru"
            ? "text-[7.5px] font-mono tracking-wider text-amber-300 font-bold uppercase"
            : "text-[7.5px] font-mono tracking-wider text-amber-400 font-bold uppercase";
  }
}
