import type { PengaturanPreset, PengaturanValues } from "./pengaturan.types";

function toMinutes(timeStr: string): number {
  const [h, m] = (timeStr || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function toHHMM(totalM: number): string {
  const normalized = ((totalM % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60).toString().padStart(2, "0");
  const m = (normalized % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function initPengaturanPage() {
  const jamBukaInput = document.getElementById("jam-buka-input") as HTMLInputElement | null;
  const jamMasukInput = document.getElementById("jam-masuk-input") as HTMLInputElement | null;
  const jamToleransiInput = document.getElementById("jam-toleransi-input") as HTMLInputElement | null;
  const jamPulangInput = document.getElementById("jam-pulang-input") as HTMLInputElement | null;
  const jamTutupPulangInput = document.getElementById("jam-tutup-pulang-input") as HTMLInputElement | null;
  const spWaliSelect = document.getElementById("sp-wali-select") as HTMLSelectElement | null;
  const spBkSelect = document.getElementById("sp-bk-select") as HTMLSelectElement | null;
  const poinAlpaInput = document.getElementById("poin-alpa-input") as HTMLInputElement | null;
  const btnSave = document.getElementById("btn-save-settings") as HTMLButtonElement | null;
  const btnReset = document.getElementById("btn-reset-settings") as HTMLButtonElement | null;

  async function loadSettings() {
    try {
      const res = await fetch("/api/settings?t=" + Date.now());
      if (!res.ok) return;
      const data = await res.json();
      const setIfIdle = (el: HTMLInputElement | HTMLSelectElement | null, val: unknown) => {
        if (el && val !== undefined && document.activeElement !== el) {
          el.value = String(val);
        }
      };
      setIfIdle(jamBukaInput, data.jamBuka);
      setIfIdle(jamMasukInput, data.jamMasuk);
      setIfIdle(jamToleransiInput, data.jamToleransi);
      setIfIdle(jamPulangInput, data.jamPulang);
      setIfIdle(jamTutupPulangInput, data.jamTutupPulang);
      setIfIdle(spWaliSelect, data.spWali);
      setIfIdle(spBkSelect, data.spBk);
      setIfIdle(poinAlpaInput, data.poinAlpa ?? "10");
    } catch (e) {
      console.error("Gagal memuat pengaturan:", e);
    }
  }

  async function saveSettings() {
    if (!btnSave) return;
    const originalText = btnSave.innerHTML;
    const origClass =
      "px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-2xs transition cursor-pointer active:scale-95 flex items-center gap-1.5";

    const b = toMinutes(jamBukaInput?.value || "06:15");
    const m = toMinutes(jamMasukInput?.value || "07:30");
    const t = toMinutes(jamToleransiInput?.value || "07:40");
    const p = toMinutes(jamPulangInput?.value || "13:30");
    const tp = toMinutes(jamTutupPulangInput?.value || "15:00");

    if (b >= m) {
      alert("Jam Buka Gerbang harus lebih awal dari Bel Masuk.");
      return;
    }
    if (m >= t) {
      alert("Bel Masuk harus lebih awal dari Tutup Toleransi (Telat).");
      return;
    }
    if (t >= p) {
      alert("Tutup Toleransi Masuk harus lebih awal dari Buka Sesi Pulang.");
      return;
    }
    if (p >= tp) {
      alert("Buka Sesi Pulang harus lebih awal dari Tutup Pulang.");
      return;
    }

    btnSave.disabled = true;
    btnSave.innerHTML = `
      <span class="inline-flex items-center gap-1.5">
        <svg class="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg>
        Menyimpan...
      </span>`;

    const parsedAlpa = Number(poinAlpaInput?.value);
    const payload: PengaturanValues = {
      jamBuka: jamBukaInput?.value || "06:15",
      jamMasuk: jamMasukInput?.value || "07:30",
      jamToleransi: jamToleransiInput?.value || "07:40",
      jamPulang: jamPulangInput?.value || "13:30",
      jamTutupPulang: jamTutupPulangInput?.value || "15:00",
      spWali: spWaliSelect?.value || "",
      spBk: spBkSelect?.value || "",
      poinAlpa:
        Number.isFinite(parsedAlpa) && parsedAlpa >= 0
          ? String(Math.floor(parsedAlpa))
          : "10",
    };

    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        btnSave.className =
          "px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg shadow-2xs transition-all flex items-center gap-1.5";
        btnSave.innerHTML = "Tersimpan! ✓";
        setTimeout(() => {
          btnSave.disabled = false;
          btnSave.className = origClass;
          btnSave.innerHTML = originalText;
        }, 2000);
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.message || "Gagal menyimpan pengaturan.");
        btnSave.disabled = false;
        btnSave.className = origClass;
        btnSave.innerHTML = originalText;
      }
    } catch (err: any) {
      alert("Koneksi gagal: " + err.message);
      btnSave.disabled = false;
      btnSave.className = origClass;
      btnSave.innerHTML = originalText;
    }
  }

  async function resetSettings() {
    if (!confirm("Kembalikan semua pengaturan ke standar awal?")) return;
    if (!btnReset) return;
    btnReset.disabled = true;
    try {
      const res = await fetch("/api/settings", { method: "DELETE" });
      if (res.ok) {
        await loadSettings();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.message || "Gagal mereset pengaturan.");
      }
    } catch (err: any) {
      alert("Gagal mereset: " + err.message);
    } finally {
      btnReset.disabled = false;
    }
  }

  function applyPreset(type: PengaturanPreset) {
    if (type === "resmi") {
      if (jamBukaInput) jamBukaInput.value = "06:15";
      if (jamMasukInput) jamMasukInput.value = "07:30";
      if (jamToleransiInput) jamToleransiInput.value = "07:40";
      if (jamPulangInput) jamPulangInput.value = "13:30";
      if (jamTutupPulangInput) jamTutupPulangInput.value = "15:00";
    } else {
      const wibParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(new Date());
      const wibH = Number(wibParts.find((p) => p.type === "hour")?.value || 0) % 24;
      const wibM = Number(wibParts.find((p) => p.type === "minute")?.value || 0);
      const curM = wibH * 60 + wibM;
      const clampM = (m: number) => Math.max(0, Math.min(23 * 60 + 58, m));
      if (type === "hadir") {
        const buka = clampM(curM - 30);
        const masuk = clampM(Math.max(buka + 5, curM + 20));
        const toleransi = clampM(Math.max(masuk + 5, curM + 45));
        const pulang = clampM(Math.max(toleransi + 5, curM + 180));
        if (jamBukaInput) jamBukaInput.value = toHHMM(buka);
        if (jamMasukInput) jamMasukInput.value = toHHMM(masuk);
        if (jamToleransiInput) jamToleransiInput.value = toHHMM(toleransi);
        if (jamPulangInput) jamPulangInput.value = toHHMM(pulang);
        if (jamTutupPulangInput) jamTutupPulangInput.value = "23:59";
      } else if (type === "telat") {
        const buka = clampM(curM - 45);
        const masuk = clampM(Math.max(buka + 5, curM - 10));
        const toleransi = clampM(Math.max(masuk + 5, curM + 30));
        const pulang = clampM(Math.max(toleransi + 5, curM + 180));
        if (jamBukaInput) jamBukaInput.value = toHHMM(buka);
        if (jamMasukInput) jamMasukInput.value = toHHMM(masuk);
        if (jamToleransiInput) jamToleransiInput.value = toHHMM(toleransi);
        if (jamPulangInput) jamPulangInput.value = toHHMM(pulang);
        if (jamTutupPulangInput) jamTutupPulangInput.value = "23:59";
      } else if (type === "pulang") {
        const buka = clampM(Math.min(6 * 60, curM - 90));
        const masuk = clampM(Math.max(buka + 5, curM - 60));
        const toleransi = clampM(Math.max(masuk + 5, curM - 30));
        const pulang = clampM(Math.max(toleransi + 5, curM - 15));
        if (jamBukaInput) jamBukaInput.value = toHHMM(buka);
        if (jamMasukInput) jamMasukInput.value = toHHMM(masuk);
        if (jamToleransiInput) jamToleransiInput.value = toHHMM(toleransi);
        if (jamPulangInput) jamPulangInput.value = toHHMM(pulang);
        if (jamTutupPulangInput) jamTutupPulangInput.value = "23:59";
      }
    }
    saveSettings();
  }

  document.getElementById("btn-preset-resmi")?.addEventListener("click", () => applyPreset("resmi"));
  document.getElementById("btn-preset-demo-hadir")?.addEventListener("click", () => applyPreset("hadir"));
  document.getElementById("btn-preset-demo-telat")?.addEventListener("click", () => applyPreset("telat"));
  document.getElementById("btn-preset-demo-pulang")?.addEventListener("click", () => applyPreset("pulang"));

  document.getElementById("btn-download-backup")?.addEventListener("click", async () => {
    const btn = document.getElementById("btn-download-backup") as HTMLButtonElement | null;
    const origText = btn ? btn.innerHTML : "";
    if (btn) {
      btn.disabled = true;
      btn.innerHTML =
        '<span class="material-symbols-outlined text-sm animate-spin">sync</span><span>Mencadangkan...</span>';
    }
    try {
      const ts = Date.now();
      const fetchJsonArr = (url: string) =>
        fetch(url)
          .then((r) => (r.ok ? r.json() : []))
          .then((d) => (Array.isArray(d) ? d : []))
          .catch(() => []);
      const [stdRes, attRes, prmRes] = await Promise.all([
        fetchJsonArr(`/api/students?t=${ts}`),
        fetchJsonArr(`/api/attendance/archive?filter=all&t=${ts}`),
        fetchJsonArr(`/api/permissions?t=${ts}`),
      ]);
      const backupData = {
        settings: {
          jamBuka: jamBukaInput?.value,
          jamMasuk: jamMasukInput?.value,
          jamToleransi: jamToleransiInput?.value,
          jamPulang: jamPulangInput?.value,
          jamTutupPulang: jamTutupPulangInput?.value,
          spWali: spWaliSelect?.value,
          spBk: spBkSelect?.value,
          poinAlpa: poinAlpaInput?.value,
        },
        students: stdRes,
        attendance: attRes,
        permissions: prmRes,
        exportedAt: new Date().toISOString(),
      };
      const dataStr =
        "data:text/json;charset=utf-8," +
        encodeURIComponent(JSON.stringify(backupData, null, 2));
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute(
        "download",
        `backup-absensi-smk-${new Date().toLocaleDateString("en-CA")}.json`,
      );
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origText;
      }
    }
  });

  document.getElementById("btn-settings-logout")?.addEventListener("click", () => {
    if (typeof (window as any).performLogout === "function") {
      (window as any).performLogout();
    } else {
      localStorage.removeItem("auth_civitas");
      localStorage.removeItem("auth_role");
      sessionStorage.removeItem("auth_active");
      sessionStorage.removeItem("bypass_login");
      document.cookie =
        "auth_session=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax";
      fetch("/api/auth/logout", { method: "POST" })
        .catch(() => {})
        .finally(() => {
          window.location.replace("/login");
        });
    }
  });

  btnSave?.addEventListener("click", saveSettings);
  btnReset?.addEventListener("click", resetSettings);
  window.addEventListener("attendance-updated", (ev: any) => {
    const t = ev?.detail?.type;
    if (!t || t === "settings_updated" || t === "focus") loadSettings();
  });
  loadSettings();
}
