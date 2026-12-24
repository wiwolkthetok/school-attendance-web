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
}

let activeCardController: Card3DController | null = null;

export function initCard3DOrbitController(): void {
  const wrapper = document.getElementById("rfid-card-3d-wrapper");
  const inner = document.getElementById("rfid-3d-card-inner");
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
            copyIcon.className = "material-symbols-outlined text-base text-[#d4d4d8]";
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

  // Sinkronisasi label kartu (tampilan SVG dikelola penuh di ProfilKartu.astro)
  if (theme === "rpl") {
    if (cardMockupType) cardMockupType.textContent = "KARTU SISWA • RPL";
    if (cardMockupRoleBadge) cardMockupRoleBadge.textContent = "RPL 13.56 MHz";
  } else if (theme === "akl") {
    if (cardMockupType) cardMockupType.textContent = "KARTU SISWA • AKL";
    if (cardMockupRoleBadge) cardMockupRoleBadge.textContent = "AKL 13.56 MHz";
  } else if (theme === "guru") {
    if (cardMockupType) cardMockupType.textContent = "KARTU AKSES DEWAN GURU";
    if (cardMockupRoleBadge) cardMockupRoleBadge.textContent = "GURU 13.56 MHz";
  } else {
    if (cardMockupType) cardMockupType.textContent = "KARTU AKSES ADMINISTRATOR";
    if (cardMockupRoleBadge) cardMockupRoleBadge.textContent = "ADMIN 13.56 MHz";
  }

  // Baris Info Depan (Kelas • NISN/NIP)
  if (cardMockupMeta) {
    const idLabel = isAdmin ? "NIP Admin" : isGuru ? "NUPTK" : "NISN";
    const idVal = civ.identifier || civ.nisn || (isAdmin || isGuru ? civ.id || "-" : "-");
    const classVal = civ.className || (isAdmin ? "Administrator" : isGuru ? "Dewan Guru" : "Belum Diisi");
    cardMockupMeta.textContent = `${classVal} • ${idLabel}: ${idVal}`;
  }

  // Sinkronisasi Sisi Belakang Kartu
  if (cardBackNameSig) cardBackNameSig.textContent = civ.name;
  if (cardBackNisn) {
    cardBackNisn.textContent = civ.identifier || civ.nisn || (isAdmin || isGuru ? civ.id || "-" : "-");
  }
  if (cardBackClass) {
    cardBackClass.textContent = civ.className || (isAdmin ? "Admin" : isGuru ? "Guru" : "Belum Diisi");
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
  }
}
