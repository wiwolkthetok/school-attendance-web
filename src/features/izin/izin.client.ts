import { renderRectStamp, renderRoundStamp } from "../../utils/statusStamp";
import {
  findCivitasByRef,
  renderDefaultAvatarHtml,
  resolveDefaultAvatar,
} from "../../utils/studentProfile";
import type { PermissionItem, PermissionStudent } from "./izin.types";

export function initIzinPage() {
  let permissionsData: PermissionItem[] = [];
  let studentsData: PermissionStudent[] = [];
  let activeCategory = "all";
  let searchQuery = "";

  const authRole =
    typeof window !== "undefined"
      ? document.body.dataset.sessionRole || localStorage.getItem("auth_role") || "guru"
      : "guru";
  const isGuruOrAdmin =
    (typeof window !== "undefined" && document.body.dataset.sessionIsStaff === "true") ||
    authRole === "guru" ||
    authRole === "admin";

  function escapeHtml(str: unknown): string {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  const listContainer = document.getElementById("permissions-list");
  const modal = document.getElementById("perm-modal");
  const btnOpenModal = document.getElementById("btn-open-modal");
  const btnCloseModal = document.getElementById("btn-close-modal");
  const btnCancelModal = document.getElementById("btn-cancel-modal");
  const permForm = document.getElementById("perm-form") as HTMLFormElement | null;
  const studentSelect = document.getElementById(
    "perm-student-select",
  ) as HTMLSelectElement | null;
  const searchInput = document.getElementById("search-izin-input") as HTMLInputElement | null;
  const btnCleanupTotal = document.getElementById("btn-cleanup-total");

  (window as any).cleanupPermissions = async function (e?: Event) {
    if (e) e.preventDefault();
    const btn = document.getElementById("btn-cleanup-total") as HTMLButtonElement | null;
    const btnText = document.getElementById("btn-cleanup-text");

    const confirmCleanup = window.confirm(
      "Jalankan Pembersihan Riwayat Izin Terfilter?\n\n" +
        "• Menghapus berkas berstatus Ditolak dan Menunggu yang sudah lewat tanggalnya.\n" +
        "• Mengarsipkan izin Disetujui yang telah selesai.\n" +
        "• Permohonan aktif (hari ini / masa depan) tetap aman dipertahankan.",
    );
    if (!confirmCleanup) return;

    if (btn) btn.disabled = true;
    if (btnText) btnText.textContent = "Membersihkan...";

    try {
      const res = await fetch("/api/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cleanup" }),
      });
      const result = await res.json();
      if (res.ok) {
        if (typeof (window as any).showToast === "function") {
          (window as any).showToast(
            result.message || "Riwayat permohonan izin berhasil dibersihkan!",
            "success",
          );
        } else {
          alert(result.message || "Riwayat permohonan izin berhasil dibersihkan!");
        }
        await loadData();
      } else {
        alert("Gagal membersihkan data: " + (result.message || "Error"));
      }
    } catch (err) {
      console.error("Error saat pembersihan izin:", err);
      alert("Terjadi kesalahan koneksi ke server.");
    } finally {
      if (btn) btn.disabled = false;
      if (btnText) btnText.textContent = "Bersihkan";
    }
  };

  btnCleanupTotal?.addEventListener("click", (e) => (window as any).cleanupPermissions(e));

  function loadCachedData() {
    try {
      const raw = localStorage.getItem("permissions_cache");
      if (raw) {
        const { permissions, students } = JSON.parse(raw);
        if (Array.isArray(permissions) && permissions.length > 0) {
          permissionsData = permissions;
          studentsData = students || [];
          populateStudentSelect();
          updateStats();
          renderList();
        }
      }
    } catch {}
  }
  loadCachedData();

  async function loadData() {
    try {
      const ts = Date.now();
      const [pRes, sRes] = await Promise.all([
        fetch("/api/permissions?t=" + ts),
        fetch("/api/students?t=" + ts),
      ]);
      const pData = pRes.ok ? await pRes.json().catch(() => null) : null;
      const sData = sRes.ok ? await sRes.json().catch(() => null) : null;
      if (Array.isArray(pData)) permissionsData = pData;
      if (Array.isArray(sData)) studentsData = sData;

      if (Array.isArray(pData) && Array.isArray(sData)) {
        try {
          localStorage.setItem(
            "permissions_cache",
            JSON.stringify({ permissions: permissionsData, students: studentsData }),
          );
        } catch {}
      }

      populateStudentSelect();
      updateStats();
      renderList();
    } catch (e) {
      console.error("Gagal memuat data perizinan:", e);
    }
  }

  function populateStudentSelect() {
    if (!studentSelect) return;
    const activeCivitas = studentsData.filter(
      (s) =>
        s.role !== "admin" &&
        s.category !== "admin" &&
        !s.className?.toLowerCase().includes("alumni") &&
        !s.className?.toLowerCase().includes("lulus"),
    );
    studentSelect.innerHTML =
      '<option value="">-- Pilih Siswa atau Guru --</option>' +
      activeCivitas
        .map(
          (s) =>
            `<option value="${escapeHtml(s.id)}" data-name="${escapeHtml(s.name)}" data-class="${escapeHtml(s.className)}">${escapeHtml(s.name)} (${escapeHtml(s.className || "Belum Pilih Kelas")})</option>`,
        )
        .join("");
  }

  function updateStats() {
    const menunggu = permissionsData.filter((p) => p.status === "Menunggu").length;
    const disetujui = permissionsData.filter((p) => p.status === "Disetujui").length;
    const selesai = permissionsData.filter((p) => p.status === "Selesai").length;
    const ditolak = permissionsData.filter((p) => p.status === "Ditolak").length;

    const setEl = (id: string, val: string | number) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };

    setEl("perm-stat-menunggu", menunggu);
    setEl("perm-stat-disetujui", disetujui + selesai);
    setEl("perm-stat-ditolak", ditolak);

    setEl("count-all", permissionsData.length);
    setEl("count-sakit", permissionsData.filter((p) => p.category === "sakit").length);
    setEl("count-dispensasi", permissionsData.filter((p) => p.category === "dispensasi").length);
    setEl("count-keluarga", permissionsData.filter((p) => p.category === "keluarga").length);
  }

  function renderList() {
    if (!listContainer) return;

    const filtered = permissionsData.filter((p) => {
      const matchCategory = activeCategory === "all" || p.category === activeCategory;
      const q = searchQuery.toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.title || "").toLowerCase().includes(q) ||
        (p.className || "").toLowerCase().includes(q);
      return matchCategory && matchSearch;
    });

    if (filtered.length === 0) {
      listContainer.innerHTML = `
        <div class="bg-white rounded-xl p-10 text-center text-slate-400 border border-slate-200/80">
          <span class="material-symbols-outlined text-3xl mb-1.5 text-slate-300">inbox</span>
          <p class="text-xs font-medium text-slate-500">Belum ada surat izin</p>
        </div>
      `;
      return;
    }

    listContainer.innerHTML = filtered
      .map((item) => {
        const isMenunggu = item.status === "Menunggu";
        const isDisetujui = item.status === "Disetujui";
        const isSelesai = item.status === "Selesai";
        const isDitolak = item.status === "Ditolak";

        const statusLabel = isMenunggu
          ? "MENUNGGU"
          : isDisetujui
            ? "DISETUJUI"
            : isSelesai
              ? "ARSIP"
              : "DITOLAK";
        const statusBadge = renderRectStamp(statusLabel, item.status || "Menunggu");

        const isSakit = item.category === "sakit";
        const isKeluarga = item.category === "keluarga";
        const badgeTag = isSakit ? "MEDIS" : isKeluarga ? "IZIN" : "LKS/PKL";

        let actionHtml = "";
        if (isGuruOrAdmin) {
          if (isMenunggu) {
            actionHtml = `
              <div class="flex items-center gap-1.5 sm:gap-2">
                <button data-action="reject" data-id="${item.id}" class="btn-action-reject px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-semibold transition active:scale-95 flex items-center gap-1 cursor-pointer">
                  <span class="material-symbols-outlined text-sm">cancel</span>
                  <span>Tolak</span>
                </button>
                <button data-action="approve" data-id="${item.id}" class="btn-action-approve px-3 sm:px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-xs active:scale-95 flex items-center gap-1 cursor-pointer">
                  <span class="material-symbols-outlined text-sm">check_circle</span>
                  <span>Setujui</span>
                </button>
              </div>
            `;
          } else if (isDisetujui) {
            actionHtml = `
              <button data-action="reject" data-id="${item.id}" class="btn-action-reject px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 border border-slate-200 text-xs font-medium transition active:scale-95 flex items-center gap-1 cursor-pointer" title="Batalkan dan ubah status ke Ditolak">
                <span class="material-symbols-outlined text-xs">close</span>
                <span>Tolak</span>
              </button>
            `;
          } else if (isDitolak) {
            actionHtml = `
              <button data-action="approve" data-id="${item.id}" class="btn-action-approve px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200 text-slate-600 border border-slate-200 text-xs font-medium transition active:scale-95 flex items-center gap-1 cursor-pointer" title="Ubah status ke Disetujui">
                <span class="material-symbols-outlined text-xs">check_circle</span>
                <span>Setujui</span>
              </button>
            `;
          } else {
            actionHtml = `
              <button data-action="approve" data-id="${item.id}" class="btn-action-approve px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 text-xs font-medium transition active:scale-95 flex items-center gap-1 cursor-pointer" title="Buka kembali dan setujui izin ini">
                <span class="material-symbols-outlined text-xs">check</span>
                <span>Setujui</span>
              </button>
            `;
          }
        } else {
          actionHtml = `
            <span class="text-slate-600 text-xs font-semibold">
              ${item.status}
            </span>
          `;
        }

        const matchedStudent = findCivitasByRef(
          { studentId: item.studentId, name: item.name },
          studentsData as any[],
        );
        return `
          <article class="bg-white rounded-xl p-3.5 sm:p-4.5 shadow-xs hover:border-slate-300 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 border border-slate-200/80">
            <div class="flex items-start sm:items-center gap-3 sm:gap-3.5">
              ${renderDefaultAvatarHtml(item.name, matchedStudent?.gender || item.gender, "w-11 h-11 sm:w-12 sm:h-12 rounded-lg")}
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <h4 class="text-xs sm:text-sm font-semibold text-slate-900 truncate">${escapeHtml(item.name)}</h4>
                  <span class="text-[11px] font-mono text-slate-600">${escapeHtml(item.className || "-")}</span>
                  <span class="text-[10px] font-mono font-semibold text-slate-500">${escapeHtml(badgeTag)} • ${item.daysCount || 1}H</span>
                  ${statusBadge}
                </div>
                <p class="text-xs text-slate-700 mt-1 flex flex-wrap items-center gap-1 sm:gap-1.5">
                  <span class="material-symbols-outlined text-sm text-slate-400 shrink-0">article</span>
                  <span class="font-medium break-words">${escapeHtml(item.title)}</span>
                  <span class="text-slate-300 hidden sm:inline">•</span>
                  <span class="text-slate-500 font-mono text-[11px] w-full sm:w-auto mt-0.5 sm:mt-0">${escapeHtml(item.startDate)} s/d ${escapeHtml(item.endDate)}</span>
                </p>
                <div class="flex flex-wrap items-center gap-2 sm:gap-3 mt-1.5 text-[11px] text-slate-400">
                  <span class="flex items-center gap-1 truncate max-w-full">
                    <span class="material-symbols-outlined text-sm text-slate-400 shrink-0">task</span>
                    <span class="truncate">Lampiran: ${escapeHtml(item.attachmentNote || "Surat Permohonan")}</span>
                  </span>
                  ${
                    item.photoProof
                      ? `
                    <span class="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-blue-700">
                      <span class="material-symbols-outlined text-xs text-blue-600">photo_library</span>
                      <span>Foto Bukti</span>
                    </span>
                  `
                      : ""
                  }
                </div>
              </div>
            </div>
            <div class="w-full lg:w-auto flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 pt-2.5 sm:pt-0 border-t border-slate-100 lg:border-0 shrink-0">
              <button
                type="button"
                data-id="${item.id}"
                class="btn-view-detail px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 text-xs font-medium transition active:scale-95 flex items-center gap-1 cursor-pointer"
                title="Lihat foto bukti surat & rincian permohonan siswa"
              >
                <span class="material-symbols-outlined text-sm text-slate-500">visibility</span>
                <span class="whitespace-nowrap">Detail</span>
              </button>
              <div class="flex items-center gap-1.5 sm:gap-2">
                ${actionHtml}
                <button
                  type="button"
                  data-id="${item.id}"
                  data-name="${item.name}"
                  class="btn-action-delete p-1.5 rounded-lg bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200/80 hover:border-rose-200 text-xs transition active:scale-95 flex items-center justify-center cursor-pointer"
                  title="Hapus permohonan ini secara permanen"
                >
                  <span class="material-symbols-outlined text-base">delete</span>
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    listContainer.querySelectorAll(".btn-action-approve").forEach((btn) => {
      btn.addEventListener("click", () =>
        updateStatus((btn as HTMLElement).dataset.id!, "Disetujui", btn as HTMLButtonElement),
      );
    });
    listContainer.querySelectorAll(".btn-action-reject").forEach((btn) => {
      btn.addEventListener("click", () =>
        updateStatus((btn as HTMLElement).dataset.id!, "Ditolak", btn as HTMLButtonElement),
      );
    });
    listContainer.querySelectorAll(".btn-action-delete").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const btnEl = btn as HTMLButtonElement;
        if (btnEl.disabled) return;
        const id = btnEl.dataset.id;
        const name = btnEl.dataset.name || "siswa";
        if (!id) return;
        if (!confirm(`Hapus permohonan izin dari ${name} secara permanen?`)) return;
        const origHtml = btnEl.innerHTML;
        btnEl.disabled = true;
        btnEl.textContent = "Menghapus...";
        try {
          const res = await fetch(`/api/permissions?id=${id}`, { method: "DELETE" });
          if (res.ok) {
            if (typeof (window as any).showToast === "function") {
              (window as any).showToast("Permohonan berhasil dihapus!", "success");
            }
            await loadData();
          } else {
            const errData = await res.json().catch(() => ({}));
            alert(errData?.message || "Gagal menghapus permohonan izin.");
          }
        } catch (e) {
          console.error("Gagal menghapus izin:", e);
          alert("Terjadi kesalahan koneksi saat menghapus permohonan.");
        } finally {
          btnEl.disabled = false;
          btnEl.innerHTML = origHtml;
        }
      });
    });
    listContainer.querySelectorAll(".btn-view-detail").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = (btn as HTMLElement).dataset.id;
        const item = permissionsData.find((p) => p.id === id);
        if (item) openDetailModal(item);
      });
    });
  }

  const detailModal = document.getElementById("detail-perm-modal");
  const btnCloseDetailModal = document.getElementById("btn-close-detail-modal");
  const btnCloseDetailModalFooter = document.getElementById("btn-close-detail-modal-footer");

  const closeDetailModal = () => {
    if (detailModal) {
      detailModal.classList.add("hidden");
      detailModal.classList.remove("flex");
    }
  };

  btnCloseDetailModal?.addEventListener("click", closeDetailModal);
  btnCloseDetailModalFooter?.addEventListener("click", closeDetailModal);
  detailModal?.addEventListener("click", (e) => {
    if (e.target === detailModal) closeDetailModal();
  });

  function openDetailModal(item: PermissionItem) {
    if (!detailModal) return;

    const setEl = (id: string, text: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const matchedStudent = findCivitasByRef(
      { studentId: item.studentId, name: item.name },
      studentsData as any[],
    );
    const detailAvatarEl = document.getElementById(
      "detail-student-avatar",
    ) as HTMLImageElement | null;
    if (detailAvatarEl) {
      detailAvatarEl.src = resolveDefaultAvatar(matchedStudent?.gender || item.gender);
      detailAvatarEl.alt = `Foto ${item.name || "Siswa"}`;
    }
    setEl("detail-student-name", item.name || "-");
    setEl("detail-student-class", item.className || "-");
    setEl("detail-student-id", item.studentId || "-");
    setEl("detail-perm-category", item.categoryLabel || item.category || "Izin");
    setEl(
      "detail-perm-dates",
      `${item.startDate} s/d ${item.endDate || item.startDate} (${item.daysCount || 1} Hari)`,
    );
    setEl("detail-perm-reason", item.title || "-");
    setEl("detail-perm-attach", item.attachmentNote || "Surat Permohonan");

    const statusBadgeContainer = document.getElementById("detail-status-badge");
    if (statusBadgeContainer) {
      const stampLabel =
        item.status === "Menunggu"
          ? "MENUNGGU"
          : item.status === "Disetujui"
            ? "DISETUJUI"
            : item.status === "Ditolak"
              ? "DITOLAK"
              : "ARSIP";
      statusBadgeContainer.innerHTML = renderRoundStamp(
        stampLabel,
        item.status || "Menunggu",
      );
    }

    const photoContainer = document.getElementById("detail-photo-container");
    const noPhotoAlert = document.getElementById("detail-no-photo");
    const photoImg = document.getElementById("detail-photo-img") as HTMLImageElement | null;
    const photoLink = document.getElementById("detail-photo-link") as HTMLAnchorElement | null;
    const photoDownload = document.getElementById(
      "detail-photo-download",
    ) as HTMLAnchorElement | null;
    const photoTag = document.getElementById("detail-photo-tag");

    if (item.photoProof && item.photoProof.trim() !== "") {
      if (photoContainer) photoContainer.classList.remove("hidden");
      if (noPhotoAlert) noPhotoAlert.classList.add("hidden");
      if (photoImg) photoImg.src = item.photoProof;
      if (photoLink) photoLink.href = item.photoProof;
      if (photoDownload) photoDownload.href = item.photoProof;
      if (photoTag) photoTag.textContent = "Terlampir";
    } else {
      if (photoContainer) photoContainer.classList.add("hidden");
      if (noPhotoAlert) noPhotoAlert.classList.remove("hidden");
      if (photoTag) photoTag.textContent = "Tidak Ada";
    }

    const actionGroup = document.getElementById("detail-action-buttons-group");
    if (actionGroup) {
      if (isGuruOrAdmin) {
        if (item.status === "Menunggu") {
          actionGroup.innerHTML = `
            <button type="button" class="btn-modal-reject px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-semibold transition flex items-center gap-1 active:scale-95 cursor-pointer">
              <span class="material-symbols-outlined text-sm">cancel</span>
              <span>Tolak</span>
            </button>
            <button type="button" class="btn-modal-approve px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-xs active:scale-95 flex items-center gap-1 cursor-pointer">
              <span class="material-symbols-outlined text-sm">check_circle</span>
              <span>Setujui</span>
            </button>
          `;
        } else if (item.status === "Disetujui") {
          actionGroup.innerHTML = `
            <span class="text-emerald-700 text-xs font-semibold flex items-center gap-1">
              <span class="material-symbols-outlined text-sm text-emerald-700">check_circle</span>
              <span>Disetujui</span>
            </span>
            <button type="button" class="btn-modal-reject px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 border border-slate-200 text-xs font-medium transition active:scale-95 cursor-pointer">
              <span>Tolak</span>
            </button>
          `;
        } else {
          actionGroup.innerHTML = `
            <button type="button" class="btn-modal-approve px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200 text-slate-600 border border-slate-200 text-xs font-medium transition active:scale-95 flex items-center gap-1 cursor-pointer">
              <span class="material-symbols-outlined text-sm text-slate-500">check_circle</span>
              <span>Setujui</span>
            </button>
          `;
        }

        actionGroup.querySelector(".btn-modal-approve")?.addEventListener("click", async (ev) => {
          await updateStatus(item.id, "Disetujui", ev.currentTarget as HTMLButtonElement);
          closeDetailModal();
        });
        actionGroup.querySelector(".btn-modal-reject")?.addEventListener("click", async (ev) => {
          await updateStatus(item.id, "Ditolak", ev.currentTarget as HTMLButtonElement);
          closeDetailModal();
        });
      } else {
        actionGroup.innerHTML = "";
      }
    }

    detailModal.classList.remove("hidden");
    detailModal.classList.add("flex");
  }

  async function updateStatus(
    id: string,
    status: "Disetujui" | "Ditolak",
    btnEl?: HTMLButtonElement | null,
  ) {
    if (btnEl?.disabled) return;
    const origHtml = btnEl?.innerHTML || "";
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Memproses...";
    }
    const notifyError = (msg: string) => {
      if (typeof (window as any).showToast === "function") {
        (window as any).showToast(msg, "error");
      } else {
        alert(msg);
      }
    };
    try {
      const res = await fetch("/api/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", id, status }),
      });
      if (res.ok) {
        await loadData();
      } else {
        const errData = await res.json().catch(() => ({}));
        notifyError(errData.message || "Gagal memperbarui status permohonan.");
      }
    } catch (e) {
      console.error("Gagal memperbarui status:", e);
      notifyError("Terjadi kesalahan koneksi saat memperbarui status.");
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = origHtml;
      }
    }
  }

  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const startInput = document.getElementById("perm-start-input") as HTMLInputElement | null;
  const endInput = document.getElementById("perm-end-input") as HTMLInputElement | null;
  if (startInput) startInput.value = todayStr;
  if (endInput) endInput.value = todayStr;

  const step1El = document.getElementById("form-step-1");
  const step2El = document.getElementById("form-step-2");
  const stepBtn1 = document.getElementById("step-btn-1");
  const stepBtn2 = document.getElementById("step-btn-2");
  const stepBadge1 = document.getElementById("step-badge-1");
  const stepBadge2 = document.getElementById("step-badge-2");
  const btnStepNext = document.getElementById("btn-step-next");
  const btnStepPrev = document.getElementById("btn-step-prev");
  const studentError = document.getElementById("perm-student-error");

  function setFormStep(step: number) {
    if (step === 2) {
      if (!studentSelect || !studentSelect.value) {
        if (studentError) studentError.classList.remove("hidden");
        studentSelect?.focus();
        return false;
      }
      if (studentError) studentError.classList.add("hidden");
    }

    if (step === 1) {
      step1El?.classList.remove("hidden");
      step2El?.classList.add("hidden");

      stepBtn1?.classList.add("bg-white", "text-slate-800", "shadow-xs", "font-semibold");
      stepBtn1?.classList.remove("text-slate-500", "font-medium");
      stepBadge1?.classList.add("bg-blue-600", "text-white");
      stepBadge1?.classList.remove("bg-slate-200", "text-slate-600");

      stepBtn2?.classList.remove("bg-white", "text-slate-800", "shadow-xs", "font-semibold");
      stepBtn2?.classList.add("text-slate-500", "font-medium");
      stepBadge2?.classList.remove("bg-blue-600", "text-white");
      stepBadge2?.classList.add("bg-slate-200", "text-slate-600");
    } else {
      step1El?.classList.add("hidden");
      step2El?.classList.remove("hidden");

      stepBtn2?.classList.add("bg-white", "text-slate-800", "shadow-xs", "font-semibold");
      stepBtn2?.classList.remove("text-slate-500", "font-medium");
      stepBadge2?.classList.add("bg-blue-600", "text-white");
      stepBadge2?.classList.remove("bg-slate-200", "text-slate-600");

      stepBtn1?.classList.remove("bg-white", "text-slate-800", "shadow-xs", "font-semibold");
      stepBtn1?.classList.add("text-slate-500", "font-medium");
      stepBadge1?.classList.remove("bg-blue-600", "text-white");
      stepBadge1?.classList.add("bg-slate-200", "text-slate-600");

      const titleInput = document.getElementById("perm-title-input");
      titleInput?.focus();
    }
    return true;
  }

  btnStepNext?.addEventListener("click", () => setFormStep(2));
  btnStepPrev?.addEventListener("click", () => setFormStep(1));
  stepBtn1?.addEventListener("click", () => setFormStep(1));
  stepBtn2?.addEventListener("click", () => setFormStep(2));

  studentSelect?.addEventListener("change", () => {
    if (studentSelect.value && studentError) {
      studentError.classList.add("hidden");
    }
  });

  btnOpenModal?.addEventListener("click", () => {
    setFormStep(1);
    if (modal) {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }
  });

  const closeModal = () => {
    if (modal) {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }
    setFormStep(1);
  };
  btnCloseModal?.addEventListener("click", closeModal);
  btnCancelModal?.addEventListener("click", closeModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (modal && !modal.classList.contains("hidden")) closeModal();
    if (detailModal && !detailModal.classList.contains("hidden")) closeDetailModal();
  });

  permForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const selectedOption = studentSelect?.options[studentSelect.selectedIndex];
    const studentId = studentSelect?.value || "";
    const name = selectedOption?.getAttribute("data-name") || "";
    const className = selectedOption?.getAttribute("data-class") || "";
    const category =
      (document.getElementById("perm-category-select") as HTMLSelectElement)?.value || "dispensasi";
    const status =
      (document.getElementById("perm-status-select") as HTMLSelectElement)?.value || "Disetujui";
    const title = (document.getElementById("perm-title-input") as HTMLInputElement)?.value || "";
    const startDate = startInput?.value || todayStr;
    const endDate = endInput?.value || todayStr;
    if (endDate < startDate) {
      alert("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
      return;
    }
    const attachmentNote =
      (document.getElementById("perm-attach-input") as HTMLInputElement)?.value ||
      "Surat Pengantar";

    const sTime = new Date(startDate).getTime();
    const eTime = new Date(endDate).getTime();
    const daysCount = Math.max(1, Math.round((eTime - sTime) / (1000 * 60 * 60 * 24)) + 1);

    const categoryLabels: Record<string, string> = {
      sakit: "Sakit",
      dispensasi: "Dispensasi",
      keluarga: "Urusan Keluarga",
    };
    const payload = {
      studentId,
      name,
      className,
      category,
      categoryLabel: categoryLabels[category] || "Dispensasi",
      title,
      startDate,
      endDate,
      daysCount,
      status,
      attachmentNote,
    };

    const submitBtn = document.getElementById("btn-submit-perm") as HTMLButtonElement | null;
    const origSubmitHtml = submitBtn?.innerHTML || "";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Menyimpan...";
    }

    try {
      const res = await fetch("/api/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        closeModal();
        permForm.reset();
        setFormStep(1);
        if (startInput) startInput.value = todayStr;
        if (endInput) endInput.value = todayStr;
        await loadData();
      } else {
        alert(data?.message || "Gagal menyimpan permohonan izin.");
      }
    } catch (err) {
      console.error("Gagal mengirim formulir:", err);
      alert("Terjadi kesalahan koneksi saat menyimpan permohonan.");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origSubmitHtml;
      }
    }
  });

  document.querySelectorAll(".tab-category").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab-category").forEach((t) => {
        t.className =
          "tab-category tab-notch-inactive whitespace-nowrap shrink-0 min-h-[44px] px-3.5 sm:px-5 py-2 sm:py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200 transition-all duration-200 flex items-center gap-1.5 sm:gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1";
      });
      tab.className =
        "tab-category tab-notch-active whitespace-nowrap shrink-0 min-h-[44px] px-3.5 sm:px-5 py-2 sm:py-2.5 text-xs font-bold text-slate-900 transition-all duration-200 flex items-center gap-1.5 sm:gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1";
      activeCategory = (tab as HTMLElement).dataset.category || "all";
      renderList();
    });
  });

  searchInput?.addEventListener("input", (e) => {
    searchQuery = (e.target as HTMLInputElement).value;
    renderList();
  });

  window.addEventListener("attendance-updated", loadData);

  loadData();
}
