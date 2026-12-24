    import { needsStudentProfileCompletion, renderDefaultAvatarHtml } from "../../utils/studentProfile";
    import { renderRectStamp } from "../../utils/statusStamp";

export function initCivitasPage() {
    let allStudents: any[] = [];
    let currentLogs: any[] = [];
    let currentPermissions: any[] = [];
    let activeFilter = "all";
    let searchQuery = "";

    const tbody = document.getElementById("studentsTableBody");
    const mobileContainer = document.getElementById("studentsMobileList");
    const modal = document.getElementById("student-modal");
    const btnOpenModal = document.getElementById("btn-open-student-modal");
    const btnCloseModal = document.getElementById("btn-close-student-modal");
    const studentForm = document.getElementById(
      "student-form",
    ) as HTMLFormElement | null;
    const formError = document.getElementById("student-form-error");
    const modalTitle = document.getElementById("modal-student-title");

    const idInput = document.getElementById(
      "student-id-input",
    ) as HTMLInputElement | null;
    const nameInput = document.getElementById(
      "student-name-input",
    ) as HTMLInputElement | null;
    const identInput = document.getElementById(
      "student-identifier-input",
    ) as HTMLInputElement | null;
    const catSelect = document.getElementById(
      "student-category-select",
    ) as HTMLSelectElement | null;
    const classInput = document.getElementById(
      "student-class-input",
    ) as HTMLInputElement | null;
    const uidInput = document.getElementById(
      "student-uid-input",
    ) as HTMLInputElement | null;
    const addressInput = document.getElementById(
      "student-address-input",
    ) as HTMLInputElement | null;
    const birthInput = document.getElementById(
      "student-birth-input",
    ) as HTMLInputElement | null;
    const emailInput = document.getElementById(
      "student-email-input",
    ) as HTMLInputElement | null;
    const phoneInput = document.getElementById(
      "student-parent-phone",
    ) as HTMLInputElement | null;
    const btnGenUid = document.getElementById("btn-gen-uid");
    const searchInput = document.getElementById(
      "search-civitas-input",
    ) as HTMLInputElement | null;

    function filterVisibleCivitas(list: any[]): any[] {
      return list.filter(
        (s: any) => s?.role !== "admin" && s?.category !== "admin",
      );
    }

    function loadCachedData() {
      try {
        const cached = localStorage.getItem("civitas_data_cache");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed.students)) {
            allStudents = filterVisibleCivitas(parsed.students);
            currentLogs = parsed.logs || [];
            currentPermissions = parsed.permissions || [];
            updateCategoryCounts();
            renderTable();
          }
        }
      } catch (e) {}
    }

    function saveCivitasLocalCache() {
      try {
        localStorage.setItem(
          "civitas_data_cache",
          JSON.stringify({
            students: allStudents,
            logs: currentLogs,
            permissions: currentPermissions,
          }),
        );
      } catch (e) {}
    }

    let loadSeq = 0;

    async function loadData(forceFresh = false) {
      const seq = ++loadSeq;
      try {
        const ts = Date.now();
        const [sRes, lRes, pRes] = await Promise.all([
          fetch("/api/students?" + (forceFresh ? "fresh=1&" : "") + "t=" + ts, { cache: "no-store" }),
          fetch("/api/attendance?t=" + ts, { cache: "no-store" }),
          fetch("/api/permissions?t=" + ts, { cache: "no-store" }),
        ]);
        const sData = sRes.ok ? await sRes.json().catch(() => null) : null;
        const lData = lRes.ok ? await lRes.json().catch(() => null) : null;
        const pData = pRes.ok ? await pRes.json().catch(() => null) : null;
        if (seq !== loadSeq) return;

        if (Array.isArray(sData)) allStudents = filterVisibleCivitas(sData);
        if (Array.isArray(lData)) currentLogs = lData;
        if (Array.isArray(pData)) currentPermissions = pData;

        if (Array.isArray(sData)) {
          saveCivitasLocalCache();
        }

        updateCategoryCounts();
        renderTable();
      } catch (e) {
        console.error("Gagal memuat civitas:", e);
      }
    }

    function updateCategoryCounts() {
      const isAlumni = (s: any) =>
        s.category === "alumni" ||
        (s.className || "").toLowerCase().includes("alumni") ||
        (s.className || "").toLowerCase().includes("lulus");
      const akl = allStudents.filter(
        (s) => s.category === "akl" && !isAlumni(s),
      ).length;
      const rpl = allStudents.filter(
        (s) => s.category === "rpl" && !isAlumni(s),
      ).length;
      const guru = allStudents.filter(
        (s) => s.role === "guru" || s.category === "guru",
      ).length;

      const setEl = (id: string, val: number) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
      };

      setEl("stat-count-akl", akl);
      setEl("stat-count-rpl", rpl);
      setEl("stat-count-guru", guru);

      const headerTotal = document.getElementById("header-total-count");
      if (headerTotal)
        headerTotal.textContent = `${allStudents.length} Terdaftar`;
    }

    function escapeHtml(str: any): string {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function renderTable() {
      if (!tbody && !mobileContainer) return;

      const q = searchQuery.toLowerCase().trim();
      const filtered = allStudents.filter((s) => {
        const isAlumniStudent =
          s.category === "alumni" ||
          (s.className || "").toLowerCase().includes("alumni") ||
          (s.className || "").toLowerCase().includes("lulus");

        const matchFilter =
          activeFilter === "all" ||
          (activeFilter === "incomplete" &&
            s.role === "siswa" &&
            needsStudentProfileCompletion(s)) ||
          (activeFilter === "alumni" && isAlumniStudent) ||
          (activeFilter === "guru" &&
            (s.role === "guru" || s.category === "guru")) ||
          (s.category === activeFilter && !isAlumniStudent);

        const matchQuery =
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.identifier || "").toLowerCase().includes(q) ||
          (s.rfidUid || "").toLowerCase().includes(q) ||
          (s.className || "").toLowerCase().includes(q);

        return matchFilter && matchQuery;
      });

      if (!filtered.length) {
        if (tbody) {
          tbody.innerHTML = `
            <tr>
              <td colspan="5" class="py-10 text-center text-[#a1a1aa] font-normal">
                Tidak ada siswa yang sesuai dengan filter pencarian.
              </td>
            </tr>
          `;
        }
        if (mobileContainer) {
          mobileContainer.innerHTML = `
            <div class="py-10 text-center text-[#a1a1aa] font-normal text-xs">
              Tidak ada siswa yang sesuai dengan filter pencarian.
            </div>
          `;
        }
        return;
      }

      let tableHtml = "";
      let mobileHtml = "";

      filtered.forEach((item) => {
        const tingkat =
          item.role === "admin"
            ? "ADMIN"
            : item.role === "guru"
              ? "GURU"
              : item.className
                ? item.className.split(" ")[0]
                : "-";

        // Normalisasi pencocokan log ke siswa (kebal leading zero, huruf besar/kecil, atau kecocokan ID/Nama)
        const itemCleanUid = (item.rfidUid || "")
          .trim()
          .toUpperCase()
          .replace(/^0+/, "");
        const itemName = (item.name || "").trim().toLowerCase();
        const itemId = (item.id || "").trim().toUpperCase();

        const studentLogs = currentLogs.filter((l: any) => {
          const lCleanUid = (l.rfidUid || "")
            .trim()
            .toUpperCase()
            .replace(/^0+/, "");
          const lName = (l.name || "").trim().toLowerCase();
          const lId = (l.id || "").trim().toUpperCase();
          return (
            (itemCleanUid && lCleanUid && itemCleanUid === lCleanUid) ||
            (itemId && lId.includes(itemId)) ||
            (itemName && lName === itemName)
          );
        });

        // Prioritas presensi masuk: Utamakan log 'Hadir' atau 'Terlambat' asli di atas tiket 'Alpa' otomatis
        const masukLogs = studentLogs.filter((l: any) => l.type === "masuk");
        const masukLog =
          masukLogs.find(
            (l: any) => l.status === "Hadir" || l.status === "Terlambat",
          ) || masukLogs[0];
        const pulangLog = studentLogs.find((l: any) => l.type === "pulang");

        // Cek apakah civitas memiliki izin resmi yang disetujui untuk hari ini
        const todayStr = new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Jakarta",
        });
        const activePerm = currentPermissions.find((p: any) => {
          const match =
            p.studentId === item.id ||
            (p.name &&
              item.name &&
              p.name.toLowerCase() === item.name.toLowerCase());
          return (
            match &&
            p.status === "Disetujui" &&
            todayStr >= p.startDate &&
            todayStr <= (p.endDate || p.startDate)
          );
        });

        const masukTimeStr = masukLog?.time
          ? masukLog.time.substring(0, 5)
          : "";
        const pulangTimeStr = pulangLog?.time
          ? pulangLog.time.substring(0, 5)
          : "";

        let statusBadgeHtml = "";

        if (activePerm) {
          statusBadgeHtml = `
            <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
              ${renderRectStamp("IZIN", activePerm.category || "izin")}
              <span class="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                ${activePerm.categoryLabel || "Sah"}
              </span>
            </div>
          `;
        } else if (pulangLog && pulangLog.status === "Bolos") {
          statusBadgeHtml = `
            <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
              ${renderRectStamp("BOLOS", "bolos")}
              <span class="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                ${masukTimeStr ? `Masuk ${masukTimeStr} • ` : ""}Tanpa Pulang
              </span>
            </div>
          `;
        } else if (masukLog && pulangLog) {
          const isLate = masukLog.status === "Terlambat";
          const isAlpa =
            masukLog.status === "Alpa" || pulangLog.status === "Alpa";
          if (isAlpa) {
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp("ALPA", "alpa")}
                <span class="text-[11px] text-slate-500 whitespace-nowrap">
                  Tanpa Keterangan
                </span>
              </div>
            `;
          } else {
            const stText = isLate ? "TERLAMBAT" : "HADIR";
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp(stText, stText)}
                <span class="text-[11px] font-mono text-slate-600 whitespace-nowrap">
                  ${masukTimeStr} → ${pulangTimeStr}
                </span>
              </div>
            `;
          }
        } else if (masukLog) {
          const isLate = masukLog.status === "Terlambat";
          const isAlpa = masukLog.status === "Alpa";
          if (isAlpa) {
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp("ALPA", "alpa")}
                <span class="text-[11px] text-slate-500 whitespace-nowrap">
                  Tanpa Keterangan
                </span>
              </div>
            `;
          } else {
            const stText = isLate ? "TERLAMBAT" : "HADIR";
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp(stText, stText)}
                <span class="text-[11px] font-mono text-slate-600 whitespace-nowrap">
                  Masuk ${masukTimeStr}
                </span>
              </div>
            `;
          }
        } else if (pulangLog) {
          const isAlpa = pulangLog.status === "Alpa";
          if (isAlpa) {
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp("ALPA", "alpa")}
                <span class="text-[11px] text-slate-500 whitespace-nowrap">
                  Tanpa Hadir Pagi
                </span>
              </div>
            `;
          } else {
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp("PULANG", "pulang")}
                <span class="text-[11px] font-mono text-slate-600 whitespace-nowrap">
                  Tap ${pulangTimeStr}
                </span>
              </div>
            `;
          }
        } else {
          const isAlumni =
            item.category === "alumni" ||
            (item.className || "").toLowerCase().includes("alumni") ||
            (item.className || "").toLowerCase().includes("lulus");

          if (isAlumni) {
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp("ALUMNI", "alumni")}
                <span class="text-[11px] text-slate-500 whitespace-nowrap">
                  Lulus
                </span>
              </div>
            `;
          } else {
            const isSundayHol = typeof (window as any).isSchoolHoliday === "function" ? (window as any).isSchoolHoliday() : (new Date().getDay() === 0);
            const stLabel = isSundayHol ? "LIBUR" : "BELUM";
            statusBadgeHtml = `
              <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 justify-end sm:justify-start">
                ${renderRectStamp(stLabel, stLabel)}
                <span class="text-[11px] text-slate-500 whitespace-nowrap">
                  ${isSundayHol ? "Libur Sekolah" : "Belum Hadir"}
                </span>
              </div>
            `;
          }
        }

        const roleLabel =
          item.role === "admin"
            ? "Admin"
            : item.role === "guru"
              ? "Guru"
              : "Siswa";

        const tagBadge =
          item.tag === "kepsek"
            ? '<span class="ml-1.5 text-[11px] font-semibold text-purple-700">• Kepala Sekolah</span>'
            : item.tag === "waka"
              ? '<span class="ml-1.5 text-[11px] font-semibold text-blue-700">• Waka Kesiswaan</span>'
              : item.tag === "bendahara"
                ? '<span class="ml-1.5 text-[11px] font-semibold text-emerald-700">• Bendahara</span>'
                : "";

        const authRole =
          document.body.dataset.sessionRole ||
          localStorage.getItem("auth_role") ||
          "";
        const isAdminLoggedIn =
          document.body.dataset.sessionIsAdmin === "true" || authRole === "admin";
        const isItemAdmin = item.role === "admin";

        let rfidBadgeHtml = "";
        if (isItemAdmin) {
          rfidBadgeHtml =
            '<span class="text-slate-400 font-bold">RFID: Terkunci</span>';
        } else if (isAdminLoggedIn) {
          rfidBadgeHtml = `<span class="text-blue-600 font-bold">RFID: ${item.rfidUid || "-"}</span>`;
        } else {
          rfidBadgeHtml =
            '<span class="text-slate-400 font-medium">RFID: Aktif</span>';
        }

        const isItemAlumni =
          item.category === "alumni" ||
          (item.className || "").toLowerCase().includes("alumni") ||
          (item.className || "").toLowerCase().includes("lulus")
            ? "true"
            : "false";

        const isIncompleteSiswa =
          item.role === "siswa" && needsStudentProfileCompletion(item);
        const incompleteBadge = isIncompleteSiswa
          ? '<span class="ml-1.5 text-[11px] font-semibold text-amber-700">• Belum Lengkap</span>'
          : "";

        const isDesktop = window.innerWidth >= 768;

        // Desktop Table Row (hanya dibangun saat viewport desktop)
        if (isDesktop) {
          tableHtml += `
          <tr class="bg-[#18181b] hover:bg-[#27272a]/50 transition-colors group">
            <td class="py-3 px-4">
              <div class="flex items-center gap-3">
                ${renderDefaultAvatarHtml(item.name, item.gender, "w-8 h-8 rounded-[6px]")}
                <div class="truncate">
                  <a href="/profil-siswa?id=${item.id}" class="font-semibold text-xs text-[#fafafa] group-hover:underline truncate block" title="Buka Profil ${roleLabel}">
                    ${escapeHtml(item.name)}
                  </a>
                  <p class="text-[10px] text-[#a1a1aa] font-mono mt-0.5">
                    ID: ${escapeHtml(item.identifier || "-")} • ${rfidBadgeHtml}
                  </p>
                </div>
              </div>
            </td>
            <td class="py-3 px-3">
              <span class="font-mono text-xs font-medium text-[#d4d4d8]">${tingkat}</span>
            </td>
            <td class="py-3 px-3 truncate">
              <span class="text-xs font-medium text-[#fafafa]">${escapeHtml(item.className || (item.category ? item.category.toUpperCase() : "Belum Diisi"))}</span>
              ${tagBadge}${incompleteBadge}
            </td>
            <td class="py-3 px-3">${statusBadgeHtml}</td>
            <td class="py-3 px-3 text-center">
              <div class="flex items-center justify-center gap-1">
                <a
                  href="/profil-siswa?id=${item.id}"
                  class="w-8 h-8 rounded-[8px] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] active:scale-95 transition-colors inline-flex items-center justify-center"
                  title="Buka Halaman Profil ${roleLabel}"
                  aria-label="Buka profil ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">badge</span>
                </a>
                <button
                  type="button"
                  data-uid="${isItemAdmin ? "" : item.rfidUid}"
                  data-is-alumni="${isItemAlumni}"
                  class="btn-row-tap w-8 h-8 rounded-[8px] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] active:scale-95 transition-colors cursor-pointer inline-flex items-center justify-center"
                  title="Simulasi Tap RFID"
                  aria-label="Simulasi tap RFID ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">contactless</span>
                </button>
                <button
                  type="button"
                  data-id="${item.id}"
                  class="btn-row-edit w-8 h-8 rounded-[8px] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] active:scale-95 transition-colors cursor-pointer inline-flex items-center justify-center"
                  title="Edit Data & Pairing Kartu"
                  aria-label="Edit data ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                </button>
                <button
                  type="button"
                  data-id="${item.id}"
                  data-name="${escapeHtml(item.name)}"
                  class="btn-row-delete w-8 h-8 rounded-[8px] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#f87171] active:scale-95 transition-colors cursor-pointer inline-flex items-center justify-center"
                  title="Hapus ${roleLabel}"
                  aria-label="Hapus ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                </button>
              </div>
            </td>
          </tr>
        `;
        } else {
          // Mobile Card Item (hanya dibangun saat viewport mobile)
          mobileHtml += `
          <div class="p-3.5 rounded-[8px] bg-[#18181b] border border-[#27272a] space-y-2.5">
            <div class="flex items-start justify-between gap-2.5">
              <div class="flex items-center gap-2.5 min-w-0">
                ${renderDefaultAvatarHtml(item.name, item.gender, "w-8 h-8 rounded-[6px]")}
                <div class="min-w-0">
                  <a href="/profil-siswa?id=${item.id}" class="font-semibold text-[#fafafa] hover:underline block truncate text-xs" title="Buka Profil ${roleLabel}">
                    ${escapeHtml(item.name)}
                  </a>
                  <p class="text-[10px] text-[#a1a1aa] font-mono mt-0.5">
                    ID: ${escapeHtml(item.identifier || "-")} • ${rfidBadgeHtml}
                  </p>
                </div>
              </div>
              <div class="shrink-0">
                ${statusBadgeHtml}
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between pt-2 border-t border-[#27272a] gap-2">
              <div class="flex items-center gap-1.5 flex-wrap min-w-0 text-[11px]">
                <span class="font-mono font-semibold text-[#d4d4d8]">${tingkat}</span>
                <span class="text-[#52525b]">•</span>
                <span class="text-[#fafafa] font-semibold truncate max-w-[140px]">${escapeHtml(item.className || (item.category ? item.category.toUpperCase() : "Belum Diisi"))}</span>
                ${tagBadge}${incompleteBadge}
              </div>
              <div class="flex items-center gap-0.5 shrink-0 ml-auto">
                <a
                  href="/profil-siswa?id=${item.id}"
                  class="w-10 h-10 rounded-[8px] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] active:scale-95 transition-colors inline-flex items-center justify-center"
                  title="Buka Profil ${roleLabel}"
                  aria-label="Buka profil ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">badge</span>
                </a>
                <button
                  type="button"
                  data-uid="${isItemAdmin ? "" : item.rfidUid}"
                  data-is-alumni="${isItemAlumni}"
                  class="btn-row-tap w-10 h-10 rounded-xl hover:bg-blue-50 text-slate-500 hover:text-blue-700 active:scale-95 transition-all cursor-pointer inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-blue-600"
                  title="Simulasi Tap RFID"
                  aria-label="Simulasi tap RFID ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">contactless</span>
                </button>
                <button
                  type="button"
                  data-id="${item.id}"
                  class="btn-row-edit w-10 h-10 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-900 active:scale-95 transition-all cursor-pointer inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-blue-600"
                  title="Edit Data"
                  aria-label="Edit data ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                </button>
                <button
                  type="button"
                  data-id="${item.id}"
                  data-name="${escapeHtml(item.name)}"
                  class="btn-row-delete w-10 h-10 rounded-xl hover:bg-rose-50 text-slate-500 hover:text-rose-700 active:scale-95 transition-all cursor-pointer inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-rose-600"
                  title="Hapus ${roleLabel}"
                  aria-label="Hapus ${escapeHtml(item.name)}"
                >
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                </button>
              </div>
            </div>
          </div>
        `;
        }
      });

      const isDesktopRender = window.innerWidth >= 768;
      if (isDesktopRender && tbody) tbody.innerHTML = tableHtml;
      else if (!isDesktopRender && mobileContainer) mobileContainer.innerHTML = mobileHtml;

      attachDelegatedRowActions(tbody);
      attachDelegatedRowActions(mobileContainer);
    }

    function attachDelegatedRowActions(container: HTMLElement | null) {
      if (!container || container.dataset.delegated === "true") return;
      container.dataset.delegated = "true";
      container.addEventListener("click", (e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;

        const tapBtn = target.closest(".btn-row-tap") as HTMLElement | null;
        if (tapBtn) {
          if (tapBtn.dataset.isAlumni === "true") {
            alert(
              "Presensi ditolak: Siswa ini berstatus Alumni (Lulus). Presensi harian gerbang tidak berlaku untuk Alumni.",
            );
            return;
          }
          const uid = tapBtn.dataset.uid;
          if (uid && (window as any).tap) (window as any).tap(uid);
          return;
        }

        const editBtn = target.closest(".btn-row-edit") as HTMLElement | null;
        if (editBtn) {
          const id = editBtn.dataset.id;
          const s = allStudents.find((st) => String(st.id) === String(id));
          if (s) openEditModal(s);
          return;
        }

        const delBtn = target.closest(".btn-row-delete") as HTMLElement | null;
        if (delBtn) {
          const id = delBtn.dataset.id;
          const name = delBtn.dataset.name;
          if (id) {
            openDeleteConfirmModal(id, name || "civitas ini");
          }
        }
      });
    }

    window.matchMedia("(min-width: 768px)").addEventListener("change", () => {
      renderTable();
    });

    // Multi-Step Stepper & Avatar Elements
    let currentStep = 1;
    let selectedRole: "siswa" | "guru" | "admin" = "siswa";
    let isEditingIncompleteSiswa = false;
    let quickSelectedMajor: "" | "rpl" | "akl" = "";

    const stepPanel1 = document.getElementById("step-panel-1");
    const quickMajorSection = document.getElementById("quick-major-section");
    const quickStudentPanel = document.getElementById("quick-student-panel");
    const quickAdminPanel = document.getElementById("quick-admin-panel");
    const stepPanel2 = document.getElementById("step-panel-2");
    const stepPanel3 = document.getElementById("step-panel-3");
    const stepPanel4 = document.getElementById("step-panel-4");
    const stepperLine = document.getElementById("stepper-progress-line");
    const stepIndicator3 = document.getElementById("step-indicator-3");
    const stepIndicator4 = document.getElementById("step-indicator-4");
    const stepLabel1 = document.getElementById("step-label-1");
    const stepLabel2 = document.getElementById("step-label-2");
    const step1HintText = document.getElementById("step-1-hint-text");

    const quickUidInput = document.getElementById("quick-student-uid") as HTMLInputElement | null;
    const quickNameInput = document.getElementById("quick-student-name") as HTMLInputElement | null;
    const btnQuickGenUid = document.getElementById("btn-quick-gen-uid");
    const quickSummaryMajor = document.getElementById("quick-summary-major");
    const quickAdminUsernameInput = document.getElementById("quick-admin-username") as HTMLInputElement | null;
    const quickAdminUidInput = document.getElementById("quick-admin-uid") as HTMLInputElement | null;
    const btnQuickAdminRegen = document.getElementById("btn-quick-admin-regen");
    const btnQuickAdminCopy = document.getElementById("btn-quick-admin-copy");

    function isQuickStudentMode(): boolean {
      return !idInput?.value && selectedRole === "siswa";
    }

    function isQuickAdminMode(): boolean {
      return !idInput?.value && selectedRole === "admin";
    }

    function generateRandomAdminCredentials() {
      const letters = "abcdefghijklmnopqrstuvwxyz";
      let uname = "";
      for (let i = 0; i < 5; i++) {
        uname += letters[Math.floor(Math.random() * letters.length)];
      }
      let uid = String(1 + Math.floor(Math.random() * 9));
      for (let i = 0; i < 9; i++) {
        uid += String(Math.floor(Math.random() * 10));
      }
      if (quickAdminUsernameInput) quickAdminUsernameInput.value = uname;
      if (quickAdminUidInput) quickAdminUidInput.value = uid;
      if (btnQuickAdminCopy) btnQuickAdminCopy.textContent = "Salin Data Login";
    }

    btnQuickAdminRegen?.addEventListener("click", () => {
      if (formError) formError.classList.add("hidden");
      generateRandomAdminCredentials();
    });

    btnQuickAdminCopy?.addEventListener("click", async () => {
      const uname = quickAdminUsernameInput?.value || "";
      const uid = quickAdminUidInput?.value || "";
      if (!uname || !uid) return;
      const text = `Username: ${uname}\nID Login: ${uid}`;
      try {
        await navigator.clipboard.writeText(text);
        if (btnQuickAdminCopy) btnQuickAdminCopy.textContent = "Tersalin";
        setTimeout(() => {
          if (btnQuickAdminCopy) btnQuickAdminCopy.textContent = "Salin Data Login";
        }, 1600);
      } catch {
        if (formError) {
          formError.textContent = `Gagal menyalin otomatis. Catat manual — ${text}`;
          formError.classList.remove("hidden");
        }
      }
    });

    function setQuickMajor(major: "" | "rpl" | "akl") {
      quickSelectedMajor = major;
      document.querySelectorAll(".quick-major-card").forEach((btn) => {
        const el = btn as HTMLElement;
        const isMatch = Boolean(major) && el.dataset.major === major;
        const check = el.querySelector(".quick-major-check");
        el.className = isMatch
          ? "quick-major-card p-3.5 rounded-2xl border-2 border-blue-600 bg-blue-50/70 text-left transition-all ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer flex items-center justify-between gap-3 shadow-xs"
          : "quick-major-card p-3.5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 text-left transition-all ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer flex items-center justify-between gap-3";
        if (check) {
          check.className = isMatch
            ? "quick-major-check w-5 h-5 rounded-full border-2 border-blue-600 bg-blue-600 text-white flex items-center justify-center text-[10px] font-black shrink-0"
            : "quick-major-check w-5 h-5 rounded-full border-2 border-slate-300 bg-white text-transparent flex items-center justify-center text-[10px] font-black shrink-0";
        }
      });
      if (quickSummaryMajor) {
        quickSummaryMajor.textContent =
          major === "rpl"
            ? "Rekayasa Perangkat Lunak (RPL)"
            : major === "akl"
              ? "Akuntansi & Keuangan Lembaga (AKL)"
              : "-";
      }
      if (formError && major) formError.classList.add("hidden");
    }

    document.querySelectorAll(".quick-major-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = (btn as HTMLElement).dataset.major;
        setQuickMajor(m === "akl" ? "akl" : "rpl");
      });
    });

    const btnStepPrev = document.getElementById("btn-step-prev");
    const btnStepNext = document.getElementById("btn-step-next");
    const btnSubmitStudent = document.getElementById("btn-submit-student");

    const summaryName = document.getElementById("summary-name");
    const summaryRole = document.getElementById("summary-role");
    const summaryClass = document.getElementById("summary-class");

    const photoInput = document.getElementById(
      "student-photo-input",
    ) as HTMLInputElement | null;
    const avatarBox = document.getElementById("avatar-preview-box");
    const avatarImg = document.getElementById(
      "avatar-preview-img",
    ) as HTMLImageElement | null;
    const avatarIcon = document.getElementById("avatar-default-icon");

    function resetAvatar() {
      if (avatarImg) {
        avatarImg.src = "";
        avatarImg.classList.add("hidden");
      }
      if (avatarIcon) {
        avatarIcon.classList.remove("hidden");
      }
      if (photoInput) {
        photoInput.value = "";
      }
    }

    avatarBox?.addEventListener("click", () => {
      photoInput?.click();
    });

    function compressAvatar(file: File): Promise<string> {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            let width = img.width;
            let height = img.height;
            const maxDim = 320;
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
              resolve(canvas.toDataURL("image/jpeg", 0.7));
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

    photoInput?.addEventListener("change", async () => {
      const file = photoInput.files?.[0];
      if (file && avatarImg && avatarIcon) {
        const compressed = await compressAvatar(file);
        avatarImg.src = compressed;
        avatarImg.classList.remove("hidden");
        avatarIcon.classList.add("hidden");
      }
    });

    let selectedTag = "";
    let editingOrigRole: "siswa" | "guru" | "admin" | "" = "";
    function setRole(role: "siswa" | "guru" | "admin", tag: string = "") {
      selectedRole = role;
      selectedTag = tag;

      const roleCardSiswa = document.getElementById("role-card-siswa");
      const roleCardGuru = document.getElementById("role-card-guru");
      const roleCardWaka = document.getElementById("role-card-waka");
      const roleCardKepsek = document.getElementById("role-card-kepsek");
      const roleCardBendahara = document.getElementById("role-card-bendahara");
      const roleCardAdmin = document.getElementById("role-card-admin");

      const radioSiswa = document.getElementById("role-radio-siswa");
      const radioGuru = document.getElementById("role-radio-guru");
      const radioWaka = document.getElementById("role-radio-waka");
      const radioKepsek = document.getElementById("role-radio-kepsek");
      const radioBendahara = document.getElementById("role-radio-bendahara");
      const radioAdmin = document.getElementById("role-radio-admin");

      const allCards = [
        roleCardSiswa,
        roleCardGuru,
        roleCardWaka,
        roleCardKepsek,
        roleCardBendahara,
        roleCardAdmin,
      ];
      const allRadios = [
        radioSiswa,
        radioGuru,
        radioWaka,
        radioKepsek,
        radioBendahara,
        radioAdmin,
      ];

      // Reset all cards
      allCards.forEach((c) => {
        c?.classList.remove(
          "border-2",
          "border-blue-600",
          "bg-blue-50/60",
          "border-amber-600",
          "bg-amber-50/60",
          "border-indigo-600",
          "bg-indigo-50/60",
          "border-purple-600",
          "bg-purple-50/60",
          "border-emerald-600",
          "bg-emerald-50/60",
          "border-slate-600",
          "bg-slate-50/60",
          "border-slate-800",
          "bg-slate-100",
          "shadow-sm",
        );
        c?.classList.add("border", "border-slate-200", "bg-white");
      });

      allRadios.forEach((r) => {
        r?.classList.remove(
          "border-blue-600",
          "bg-blue-600",
          "border-amber-600",
          "bg-amber-600",
          "border-indigo-600",
          "bg-indigo-600",
          "border-purple-600",
          "bg-purple-600",
          "border-emerald-600",
          "bg-emerald-600",
          "border-slate-800",
          "bg-slate-800",
          "text-white",
        );
        r?.classList.add("border-slate-300", "bg-white", "text-transparent");
      });

      // Target active card & radio
      let activeCard = roleCardSiswa;
      let activeRadio = radioSiswa;
      let activeColor = "blue";

      if (modalTitle && !idInput?.value) {
        modalTitle.textContent =
          role === "admin"
            ? "Pendaftaran Administrator Baru"
            : role === "guru"
              ? "Pendaftaran Guru / Pejabat Baru"
              : "Pendaftaran Siswa Baru";
      }

      if (role === "siswa") {
        activeCard = roleCardSiswa;
        activeRadio = radioSiswa;
        activeColor = "blue";
      } else if (role === "guru") {
        if (tag === "waka") {
          activeCard = roleCardWaka;
          activeRadio = radioWaka;
          activeColor = "indigo";
        } else if (tag === "kepsek") {
          activeCard = roleCardKepsek;
          activeRadio = radioKepsek;
          activeColor = "purple";
        } else if (tag === "bendahara") {
          activeCard = roleCardBendahara;
          activeRadio = radioBendahara;
          activeColor = "emerald";
        } else {
          activeCard = roleCardGuru;
          activeRadio = radioGuru;
          activeColor = "amber";
        }
      } else if (role === "admin") {
        activeCard = roleCardAdmin;
        activeRadio = radioAdmin;
        activeColor = "slate";
      }

      activeCard?.classList.remove("border-slate-200", "bg-white");
      activeCard?.classList.add(
        "border-2",
        `border-${activeColor}-600`,
        `bg-${activeColor}-50/60`,
        "shadow-sm",
      );
      activeRadio?.classList.remove(
        "border-slate-300",
        "bg-white",
        "text-transparent",
      );
      activeRadio?.classList.add(
        `border-${activeColor}-600`,
        `bg-${activeColor}-600`,
        "text-white",
      );

      // Set input tag in step 3
      const tagSelect = document.getElementById(
        "student-tag-select",
      ) as HTMLSelectElement | null;
      if (tagSelect) tagSelect.value = tag;

      // Sesuaikan batas digit UID / Kode Login (Admin: 6-15 digit, Siswa/Guru: 9-10 digit)
      const isLockedExistingAdmin = Boolean(
        idInput?.value && editingOrigRole === "admin" && role === "admin",
      );
      if (uidInput) {
        if (role === "admin") {
          uidInput.maxLength = 15;
          uidInput.pattern = "[0-9]{6,15}";
          if (isLockedExistingAdmin) {
            uidInput.value = "";
            uidInput.placeholder =
              "Terkunci di Database (Hanya bisa dicek via Turso)";
            uidInput.disabled = true;
          } else {
            uidInput.disabled = false;
            uidInput.placeholder = "Kode login / UID Admin (6–15 digit)";
          }
        } else {
          uidInput.disabled = false;
          uidInput.maxLength = 10;
          uidInput.pattern = "[0-9]{9,10}";
          uidInput.placeholder = "Nomor kartu RFID (9–10 digit)";
          if (uidInput.value.length > 10) {
            uidInput.value = uidInput.value.slice(0, 10);
          }
        }
      }
      if (btnGenUid) btnGenUid.classList.toggle("hidden", role === "admin");

      // Dynamic labels
      const step2Title = document.getElementById("step-2-title");
      const step2Subtitle = document.getElementById("step-2-subtitle");
      const labelIdentifier = document.getElementById("label-identifier");
      const avatarLabel = document.getElementById("avatar-label");
      const step3Title = document.getElementById("step-3-title");
      const step3Subtitle = document.getElementById("step-3-subtitle");
      const labelCategory = document.getElementById("label-category-select");
      const labelClass = document.getElementById("label-class-input");
      const labelParentPhone = document.getElementById("label-parent-phone");
      const step4Subtitle = document.getElementById("step-4-subtitle");
      const labelUidInput = document.getElementById("label-uid-input");
      const summaryClassLabel = document.getElementById("summary-class-label");

      if (modalTitle && !idInput?.value) {
        modalTitle.textContent =
          role === "admin"
            ? "Pendaftaran Administrator Baru"
            : role === "guru"
              ? "Pendaftaran Guru / Pejabat Baru"
              : "Pendaftaran Siswa Baru";
      }

      if (role === "siswa") {
        if (step2Title) step2Title.textContent = "Identitas Siswa";
        if (step2Subtitle) step2Subtitle.textContent = "Nama dan NISN siswa.";
        if (labelIdentifier) labelIdentifier.textContent = "NISN *";
        if (identInput) {
          identInput.type = "tel";
          identInput.inputMode = "numeric";
          identInput.setAttribute("pattern", "[0-9]*");
          identInput.placeholder = "Contoh: 0068472911 (10 digit)";
        }
        if (avatarLabel) avatarLabel.textContent = "Foto Siswa";
        if (step3Title) step3Title.textContent = "Rombel & Jurusan";
        if (step3Subtitle)
          step3Subtitle.textContent = "Jurusan dan kelas aktif.";
        if (labelCategory) labelCategory.textContent = "Keahlian *";
        if (catSelect) {
          catSelect.innerHTML = `
            <option value="">-- Belum Pilih Jurusan --</option>
            <option value="rpl" ${isEditingIncompleteSiswa ? "" : "selected"}>Rekayasa Perangkat Lunak (RPL)</option>
            <option value="akl">Akuntansi & Keuangan Lembaga (AKL)</option>
            <option value="alumni">Alumni (Lulus Sekolah)</option>
          `;
        }
        if (labelClass) labelClass.textContent = "Kelas Aktif *";
        if (classInput) classInput.placeholder = "Contoh: XII RPL";
        if (labelParentPhone) labelParentPhone.textContent = "WhatsApp Siswa *";
        if (step4Subtitle)
          step4Subtitle.textContent =
            "Hubungkan kartu fisik dengan profil siswa.";
        if (labelUidInput) labelUidInput.textContent = "UID RFID *";
        if (summaryClassLabel) summaryClassLabel.textContent = "Kelas:";
      } else {
        const isAdm = role === "admin" || tag === "waka" || tag === "kepsek";
        if (step2Title)
          step2Title.textContent = isAdm
            ? "Identitas Administrator / Pejabat"
            : "Identitas Guru / Staf";
        if (step2Subtitle) step2Subtitle.textContent = "Nama dan NIP/NUPTK/ID.";
        if (labelIdentifier) labelIdentifier.textContent = "NIP / NUPTK / ID *";
        if (identInput) {
          identInput.type = "text";
          identInput.inputMode = "text";
          identInput.removeAttribute("pattern");
          identInput.placeholder = "Contoh: 198503152010011002 atau ADM-01";
        }
        if (avatarLabel)
          avatarLabel.textContent = isAdm ? "Foto Pejabat" : "Foto Guru";

        if (step3Title) step3Title.textContent = "Penugasan & Jabatan";
        if (step3Subtitle)
          step3Subtitle.textContent = "Tentukan jabatan struktural di sekolah.";
        if (labelCategory) labelCategory.textContent = "Kategori Penugasan *";
        if (catSelect) {
          catSelect.innerHTML = `
            <option value="guru" ${role === "guru" && tag === "" ? "selected" : ""}>Dewan Guru (Umum)</option>
            <option value="waka" ${tag === "waka" ? "selected" : ""}>Waka Kesiswaan (Akses Admin)</option>
            <option value="kepsek" ${tag === "kepsek" ? "selected" : ""}>Kepala Sekolah (Akses Admin)</option>
            <option value="bendahara" ${tag === "bendahara" ? "selected" : ""}>Bendahara / TU (Keuangan)</option>
            <option value="admin" ${role === "admin" ? "selected" : ""}>Administrator Sistem (Full Access)</option>
          `;
        }
        if (labelClass) labelClass.textContent = "Nama Jabatan *";
        if (classInput) {
          if (tag === "waka")
            classInput.value = "Wakil Kepala Sekolah (Kesiswaan)";
          else if (tag === "kepsek")
            classInput.value = "Kepala SMK Ma'arif Padang Ratu";
          else if (tag === "bendahara") classInput.value = "Bendahara Sekolah";
          else if (role === "admin") classInput.value = "Administrator Sekolah";
          else
            classInput.placeholder =
              "Contoh: Guru Pemrograman Web / Guru Kejuruan";
        }
        if (labelParentPhone)
          labelParentPhone.textContent = "WhatsApp Pribadi *";
        if (step4Subtitle)
          step4Subtitle.textContent =
            role === "admin"
              ? "Hubungkan kartu / kode login dengan profil administrator."
              : "Hubungkan kartu fisik dengan profil guru / pejabat.";
        if (labelUidInput)
          labelUidInput.textContent =
            role === "admin" ? "Kode Login / UID *" : "UID RFID *";
        if (summaryClassLabel) summaryClassLabel.textContent = "Jabatan:";
      }

      const guruTagBox = document.getElementById("guru-tag-container");
      if (guruTagBox) {
        guruTagBox.classList.add("hidden");
      }

      // Sinkronkan tag & jabatan saat Kategori Penugasan diubah di Tahap 3 (khusus Non-Siswa)
      if (catSelect && !(catSelect as any).dataset.syncBound) {
        (catSelect as any).dataset.syncBound = "1";
        catSelect.addEventListener("change", () => {
          if (selectedRole === "siswa") return;
          const catVal = catSelect.value;
          const newTag = catVal === "guru" ? "" : catVal;
          selectedTag = newTag;
          selectedRole = catVal === "admin" ? "admin" : "guru";
          if (modalTitle && !idInput?.value) {
            modalTitle.textContent =
              selectedRole === "admin"
                ? "Pendaftaran Administrator Baru"
                : "Pendaftaran Guru / Pejabat Baru";
          }
          const tagSel = document.getElementById("student-tag-select") as HTMLSelectElement | null;
          if (tagSel) tagSel.value = newTag;
          if (classInput) {
            if (catVal === "waka") classInput.value = "Wakil Kepala Sekolah (Kesiswaan)";
            else if (catVal === "kepsek") classInput.value = "Kepala SMK Ma'arif Padang Ratu";
            else if (catVal === "bendahara") classInput.value = "Bendahara Sekolah";
            else if (catVal === "admin") classInput.value = "Administrator Sekolah";
            else classInput.placeholder = "Contoh: Guru Pemrograman Web / Guru Kejuruan";
          }
        });
      }

      const quickMode = isQuickStudentMode();
      const quickAdmin = isQuickAdminMode();
      const twoStep = quickMode || quickAdmin;
      quickMajorSection?.classList.toggle("hidden", !quickMode);
      stepIndicator3?.classList.toggle("hidden", twoStep);
      stepIndicator4?.classList.toggle("hidden", twoStep);
      if (stepLabel1) stepLabel1.textContent = quickMode ? "Peran & Jurusan" : "Pilih Peran";
      if (stepLabel2) stepLabel2.textContent = quickMode ? "ID, RFID & Nama" : quickAdmin ? "Akun Admin" : "Data Pokok";
      if (step1HintText) {
        step1HintText.textContent = quickMode
          ? "Pilih siswa dan jurusan, lalu isi ID, RFID, dan nama."
          : quickAdmin
            ? "Username dan ID Login Admin dibuat otomatis di langkah berikutnya."
            : "Formulir akan menyesuaikan otomatis berdasarkan peran.";
      }
      if (modal?.classList.contains("flex")) {
        updateStepUI(Math.min(currentStep, quickMode ? 2 : 4));
      }
    }

    document
      .getElementById("role-card-siswa")
      ?.addEventListener("click", () => setRole("siswa", ""));
    document
      .getElementById("role-card-guru")
      ?.addEventListener("click", () => setRole("guru", ""));
    document
      .getElementById("role-card-waka")
      ?.addEventListener("click", () => setRole("guru", "waka"));
    document
      .getElementById("role-card-kepsek")
      ?.addEventListener("click", () => setRole("guru", "kepsek"));
    document
      .getElementById("role-card-bendahara")
      ?.addEventListener("click", () => setRole("guru", "bendahara"));
    document
      .getElementById("role-card-admin")
      ?.addEventListener("click", () => setRole("admin", "admin"));

    function validateWhatsApp(phone: string): {
      valid: boolean;
      message: string;
    } {
      const cleaned = phone.replace(/[\s\-\.]/g, "");
      if (!cleaned) {
        return { valid: false, message: "Nomor WhatsApp wajib diisi." };
      }
      if (!/^\+?[0-9]+$/.test(cleaned)) {
        return {
          valid: false,
          message: "Nomor WhatsApp hanya boleh berisi angka.",
        };
      }
      if (cleaned.startsWith("08")) {
        if (cleaned.length < 10) {
          return {
            valid: false,
            message: `Nomor WhatsApp kurang (${cleaned.length} digit). Wajib minimal 10 digit (contoh: 0812345678).`,
          };
        }
        if (cleaned.length > 13) {
          return {
            valid: false,
            message: `Nomor WhatsApp berlebih (${cleaned.length} digit). Maksimal 13 digit (contoh: 082177889900).`,
          };
        }
        return {
          valid: true,
          message: `Nomor WhatsApp valid (${cleaned.length} digit).`,
        };
      } else if (cleaned.startsWith("628")) {
        if (cleaned.length < 11) {
          return {
            valid: false,
            message: `Nomor WhatsApp format 628 kurang (${cleaned.length} digit). Minimal 11 digit.`,
          };
        }
        if (cleaned.length > 14) {
          return {
            valid: false,
            message: `Nomor WhatsApp format 628 berlebih (${cleaned.length} digit). Maksimal 14 digit.`,
          };
        }
        return {
          valid: true,
          message: `Nomor WhatsApp valid (${cleaned.length} digit).`,
        };
      } else if (cleaned.startsWith("+628")) {
        if (cleaned.length < 12) {
          return {
            valid: false,
            message: `Nomor WhatsApp format +628 kurang (${cleaned.length - 1} digit). Minimal 11 digit.`,
          };
        }
        if (cleaned.length > 15) {
          return {
            valid: false,
            message: `Nomor WhatsApp format +628 berlebih (${cleaned.length - 1} digit). Maksimal 14 digit.`,
          };
        }
        return {
          valid: true,
          message: `Nomor WhatsApp valid (${cleaned.length - 1} digit).`,
        };
      } else {
        return {
          valid: false,
          message:
            "Nomor WhatsApp harus diawali 08 atau 628 (contoh: 082177889900).",
        };
      }
    }

    const phoneCounterAdmin = document.getElementById("phone-counter-admin");
    const phoneFeedbackAdmin = document.getElementById("phone-feedback-admin");

    phoneInput?.addEventListener("input", () => {
      const val = phoneInput.value.trim();
      const digitsOnly = val.replace(/[^0-9]/g, "");
      const res = validateWhatsApp(val);

      if (phoneCounterAdmin) {
        phoneCounterAdmin.textContent = `${digitsOnly.length} / 10–13 digit`;
        if (res.valid) {
          phoneCounterAdmin.className =
            "text-[10px] font-mono font-bold text-emerald-600";
        } else if (digitsOnly.length === 0) {
          phoneCounterAdmin.className =
            "text-[10px] font-mono font-bold text-slate-400";
        } else {
          phoneCounterAdmin.className =
            "text-[10px] font-mono font-bold text-rose-500";
        }
      }

      if (phoneFeedbackAdmin) {
        if (!val) {
          phoneFeedbackAdmin.textContent =
            "Wajib diisi nomor WhatsApp aktif (diawali 08 atau 628, panjang 10–13 digit).";
          phoneFeedbackAdmin.className = "text-[10px] text-slate-500 mt-1";
        } else if (res.valid) {
          phoneFeedbackAdmin.textContent = `✓ ${res.message}`;
          phoneFeedbackAdmin.className =
            "text-[10px] text-emerald-600 font-bold mt-1";
        } else {
          phoneFeedbackAdmin.textContent = `⚠ ${res.message}`;
          phoneFeedbackAdmin.className =
            "text-[10px] text-rose-600 font-medium mt-1";
        }
      }
    });

    function validateStep(step: number): boolean {
      if (formError) formError.classList.add("hidden");
      const quickMode = isQuickStudentMode();
      if (step === 1) {
        if (quickMode && !quickSelectedMajor) {
          if (formError) {
            formError.textContent = "Pilih jurusan siswa (RPL atau AKL) terlebih dahulu.";
            formError.classList.remove("hidden");
          }
          return false;
        }
        return true;
      }
      if (step === 2 && quickMode) {
        const qUid = quickUidInput?.value?.trim().toUpperCase() || "";
        const qName = quickNameInput?.value?.trim() || "";
        if (!/^[0-9]{9,10}$/.test(qUid)) {
          if (formError) {
            formError.textContent = !qUid
              ? "Nomor UID RFID siswa wajib diisi (scan kartu atau klik Acak UID)."
              : "Nomor UID Kartu RFID harus terdiri dari 9–10 digit angka.";
            formError.classList.remove("hidden");
          }
          quickUidInput?.focus();
          return false;
        }
        if (!qName) {
          if (formError) {
            formError.textContent = "Mohon isi nama lengkap siswa terlebih dahulu.";
            formError.classList.remove("hidden");
          }
          quickNameInput?.focus();
          return false;
        }
        return true;
      }
      if (step === 2) {
        if (!nameInput?.value.trim()) {
          if (formError) {
            formError.textContent =
              selectedRole === "siswa"
                ? "Mohon isi nama lengkap siswa terlebih dahulu."
                : "Mohon isi nama lengkap terlebih dahulu.";
            formError.classList.remove("hidden");
          }
          nameInput?.focus();
          return false;
        }
        if (!(isEditingIncompleteSiswa && selectedRole === "siswa") && !identInput?.value.trim()) {
          if (formError) {
            formError.textContent =
              selectedRole === "admin"
                ? "Mohon isi NIP / ID Administrator."
                : selectedRole === "guru"
                  ? "Mohon isi Nomor Induk Pegawai (NIP / NUPTK)."
                  : "Mohon isi Nomor Induk Siswa Nasional (NISN).";
            formError.classList.remove("hidden");
          }
          identInput?.focus();
          return false;
        }
      } else if (step === 3) {
        const allowBlankStudentFields = isEditingIncompleteSiswa && selectedRole === "siswa";
        if (!allowBlankStudentFields && !classInput?.value.trim()) {
          if (formError) {
            formError.textContent =
              selectedRole === "admin"
                ? "Mohon isi jabatan struktural administrator (contoh: Kepala Sekolah / Waka Kesiswaan)."
                : selectedRole === "guru"
                  ? "Mohon isi jabatan / tugas mengajar dewan guru."
                  : "Mohon isi rombel / kelas siswa (contoh: XII RPL).";
            formError.classList.remove("hidden");
          }
          classInput?.focus();
          return false;
        }

        const phoneVal = phoneInput?.value?.trim() || "";
        if (!allowBlankStudentFields || phoneVal) {
          const phoneCheck = validateWhatsApp(phoneVal);
          if (!phoneCheck.valid) {
            if (formError) {
              formError.textContent = phoneCheck.message;
              formError.classList.remove("hidden");
            }
            phoneInput?.focus();
            return false;
          }
        }
      }
      return true;
    }

    function updateStepUI(targetStep: number) {
      const quickMode = isQuickStudentMode();
      const quickAdmin = isQuickAdminMode();
      const twoStep = quickMode || quickAdmin;
      currentStep = twoStep ? Math.min(2, Math.max(1, targetStep)) : targetStep;

      if (quickAdmin && currentStep === 2) {
        if (!quickAdminUsernameInput?.value || !quickAdminUidInput?.value) {
          generateRandomAdminCredentials();
        }
      }

      // Toggle Panels
      stepPanel1?.classList.toggle("hidden", currentStep !== 1);
      quickStudentPanel?.classList.toggle("hidden", !(quickMode && currentStep === 2));
      quickAdminPanel?.classList.toggle("hidden", !(quickAdmin && currentStep === 2));
      stepPanel2?.classList.toggle("hidden", twoStep || currentStep !== 2);
      stepPanel3?.classList.toggle("hidden", twoStep || currentStep !== 3);
      stepPanel4?.classList.toggle("hidden", twoStep || currentStep !== 4);

      // Update Stepper Progress Line
      if (stepperLine) {
        stepperLine.style.width = twoStep
          ? currentStep === 1
            ? "0%"
            : "100%"
          : currentStep === 1
            ? "0%"
            : currentStep === 2
              ? "33.3%"
              : currentStep === 3
                ? "66.6%"
                : "100%";
      }

      // Update Stepper Indicators
      const maxSteps = twoStep ? 2 : 4;
      for (let s = 1; s <= 4; s++) {
        const badge = document.getElementById(`step-badge-${s}`);
        const label = document.getElementById(`step-label-${s}`);
        if (!badge || !label) continue;
        if (s > maxSteps) continue;

        if (s < currentStep) {
          // Selesai
          badge.className =
            "w-7 h-7 rounded-full bg-emerald-500 text-white font-black text-xs flex items-center justify-center shadow-md shadow-emerald-500/20 transition-all";
          badge.innerHTML =
            '<span class="material-symbols-outlined text-sm font-bold">check</span>';
          label.className =
            "text-[10px] font-bold text-emerald-700 whitespace-nowrap";
        } else if (s === currentStep) {
          // Sedang Aktif
          badge.className =
            "w-7 h-7 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black text-xs flex items-center justify-center shadow-md shadow-blue-500/30 ring-4 ring-blue-100 transition-all";
          badge.textContent = String(s);
          label.className =
            "text-[10px] font-bold text-blue-700 whitespace-nowrap";
        } else {
          // Belum Aktif
          badge.className =
            "w-7 h-7 rounded-full bg-slate-100 text-slate-400 font-bold text-xs flex items-center justify-center transition-all";
          badge.textContent = String(s);
          label.className =
            "text-[10px] font-semibold text-slate-400 whitespace-nowrap";
        }
      }

      // Update Tombol Navigasi Kapsul
      if (currentStep === 1) {
        btnStepPrev?.classList.add("hidden");
        btnStepNext?.classList.remove("hidden");
        if (btnStepNext) btnStepNext.textContent = "Lanjut →";
        btnSubmitStudent?.classList.add("hidden");
      } else if (twoStep && currentStep === 2) {
        btnStepPrev?.classList.remove("hidden");
        if (btnStepPrev) btnStepPrev.textContent = "← Kembali";
        btnStepNext?.classList.add("hidden");
        btnSubmitStudent?.classList.remove("hidden");
        if (quickMode) setTimeout(() => quickUidInput?.focus(), 60);
      } else if (currentStep === 2) {
        btnStepPrev?.classList.remove("hidden");
        if (btnStepPrev) btnStepPrev.textContent = "← Kembali";
        btnStepNext?.classList.remove("hidden");
        if (btnStepNext) btnStepNext.textContent = "Lanjut →";
        btnSubmitStudent?.classList.add("hidden");
      } else if (currentStep === 3) {
        btnStepPrev?.classList.remove("hidden");
        if (btnStepPrev) btnStepPrev.textContent = "← Kembali";
        btnStepNext?.classList.remove("hidden");
        if (btnStepNext) btnStepNext.textContent = "Lanjut →";
        btnSubmitStudent?.classList.add("hidden");
      } else if (currentStep === 4) {
        btnStepPrev?.classList.remove("hidden");
        if (btnStepPrev) btnStepPrev.textContent = "← Kembali";
        btnStepNext?.classList.add("hidden");
        btnSubmitStudent?.classList.remove("hidden");

        // Isi Ringkasan Civitas pada Langkah 4
        if (summaryName)
          summaryName.textContent = nameInput?.value.trim() || "-";
        if (summaryRole) {
          summaryRole.textContent =
            selectedRole === "admin"
              ? "Administrator Sekolah (Hak Akses Penuh)"
              : selectedRole === "guru"
                ? "Dewan Guru / Tenaga Pendidik"
                : "Siswa Reguler";
        }
        if (summaryClass) {
          summaryClass.textContent = `${classInput?.value.trim() || "-"} (${(catSelect?.value || (selectedRole === "admin" ? "ADMIN" : "RPL")).toUpperCase()})`;
        }
      }
    }

    btnStepNext?.addEventListener("click", () => {
      if (currentStep === 1) {
        if (validateStep(1)) updateStepUI(2);
      } else if (currentStep === 2) {
        if (validateStep(2)) updateStepUI(3);
      } else if (currentStep === 3) {
        if (validateStep(3)) updateStepUI(4);
      }
    });

    btnStepPrev?.addEventListener("click", () => {
      if (currentStep > 1) {
        updateStepUI(currentStep - 1);
      }
    });

    document.querySelectorAll(".step-indicator").forEach((ind) => {
      ind.addEventListener("click", () => {
        const target = parseInt((ind as HTMLElement).dataset.step || "1", 10);
        if (target === currentStep) return;
        if (target > currentStep) {
          for (let step = currentStep; step < target; step++) {
            if (!validateStep(step)) {
              if (step !== currentStep) {
                updateStepUI(step);
                validateStep(step);
              }
              return;
            }
          }
        }
        updateStepUI(target);
      });
    });

    // Modal Control
    function openAddModal() {
      isEditingIncompleteSiswa = false;
      editingOrigRole = "";
      if (modalTitle) modalTitle.textContent = "Pendaftaran Siswa Baru";
      if (studentForm) studentForm.reset();
      if (idInput) idInput.value = "";
      if (quickUidInput) quickUidInput.value = "";
      if (quickNameInput) quickNameInput.value = "";
      if (quickAdminUsernameInput) quickAdminUsernameInput.value = "";
      if (quickAdminUidInput) quickAdminUidInput.value = "";
      if (btnQuickAdminCopy) btnQuickAdminCopy.textContent = "Salin Data Login";
      setQuickMajor("");
      if (addressInput) addressInput.value = "Padang Ratu, Lampung";
      if (birthInput) birthInput.value = "";
      if (emailInput) emailInput.value = "";
      if (phoneInput) phoneInput.value = "";
      if (uidInput) {
        uidInput.disabled = false;
        uidInput.placeholder = "Tempel kartu RFID atau klik Generate";
      }
      if (btnGenUid) btnGenUid.classList.remove("hidden");
      resetAvatar();
      const defaultGRadio = document.querySelector(
        'input[name="gender-radio"][value="L"]',
      ) as HTMLInputElement;
      if (defaultGRadio) defaultGRadio.checked = true;
      setRole("siswa", "");
      const tagSelect = document.getElementById(
        "student-tag-select",
      ) as HTMLSelectElement;
      if (tagSelect) tagSelect.value = "";
      updateStepUI(1);
      if (formError) {
        formError.classList.add("hidden");
        formError.textContent = "";
      }
      if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
      }
    }

    function openEditModal(student: any) {
      isEditingIncompleteSiswa =
        student.role === "siswa" && needsStudentProfileCompletion(student);
      setQuickMajor("");
      if (modalTitle) modalTitle.textContent = "Edit Data & Ganti Kartu RFID";
      if (idInput) idInput.value = student.id || "";
      if (nameInput) nameInput.value = student.name || "";
      if (identInput) identInput.value = student.identifier || "";
      if (addressInput)
        addressInput.value =
          student.address || (student.role === "siswa" ? "" : "Padang Ratu, Lampung");
      if (birthInput) birthInput.value = student.birthDate || "";
      if (emailInput) emailInput.value = student.email || "";
      if (phoneInput) phoneInput.value = student.phone || "";
      const genderRadios = document.querySelectorAll(
        'input[name="gender-radio"]',
      ) as NodeListOf<HTMLInputElement>;
      if (student.gender === "L" || student.gender === "P") {
        genderRadios.forEach((el) => {
          el.checked = el.value === student.gender;
        });
      } else if (student.role === "siswa") {
        genderRadios.forEach((el) => {
          el.checked = false;
        });
      } else {
        genderRadios.forEach((el) => {
          el.checked = el.value === "L";
        });
      }
      const r = (
        student.role === "admin"
          ? "admin"
          : student.role === "guru"
            ? "guru"
            : "siswa"
      ) as "siswa" | "guru" | "admin";
      editingOrigRole = r;
      setRole(r, student.tag || "");
      if (catSelect)
        catSelect.value =
          student.category ||
          (r === "admin"
            ? "admin"
            : r === "guru"
              ? "guru"
              : isEditingIncompleteSiswa
                ? ""
                : "rpl");
      if (classInput) classInput.value = student.className || "";
      if (uidInput) {
        if (r === "admin") {
          uidInput.value = "";
          uidInput.placeholder =
            "Terkunci di Database (Hanya bisa dicek via Turso)";
          uidInput.disabled = true;
        } else {
          uidInput.value = student.rfidUid || "";
          uidInput.placeholder = "Tempel kartu RFID atau klik Generate";
          uidInput.disabled = false;
        }
      }
      if (btnGenUid) btnGenUid.classList.toggle("hidden", r === "admin");
      const tagSelect = document.getElementById(
        "student-tag-select",
      ) as HTMLSelectElement;
      if (tagSelect) tagSelect.value = student.tag || "";
      resetAvatar();
      updateStepUI(1);
      if (formError) {
        formError.classList.add("hidden");
        formError.textContent = "";
      }
      if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
      }
    }

    function closeModal() {
      if (modal) {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
      }
    }

    btnOpenModal?.addEventListener("click", openAddModal);
    btnCloseModal?.addEventListener("click", closeModal);

    // Batasi ketikan UID RFID (Admin: 6–15 digit, Siswa/Guru: 9–10 digit)
    uidInput?.addEventListener("input", () => {
      const maxLen = selectedRole === "admin" ? 15 : 10;
      const cleaned = uidInput.value.replace(/[^0-9]/g, "").slice(0, maxLen);
      if (uidInput.value !== cleaned) uidInput.value = cleaned;
    });

    quickUidInput?.addEventListener("input", () => {
      const cleaned = quickUidInput.value.replace(/[^0-9]/g, "").slice(0, 10);
      if (quickUidInput.value !== cleaned) quickUidInput.value = cleaned;
    });

    btnQuickGenUid?.addEventListener("click", () => {
      const rand = Math.floor(100000000 + Math.random() * 900000000).toString();
      if (quickUidInput) quickUidInput.value = rand;
    });

    // Generate random 9-digit decimal UID helper
    btnGenUid?.addEventListener("click", () => {
      const rand = Math.floor(100000000 + Math.random() * 900000000).toString();
      if (uidInput) uidInput.value = rand;
    });

    // Submit Form (Save/Edit)
    studentForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (formError) formError.classList.add("hidden");

      const quickMode = isQuickStudentMode();
      const quickAdmin = isQuickAdminMode();
      let payload: Record<string, any>;

      if (quickAdmin) {
        const aName = quickAdminUsernameInput?.value?.trim() || "";
        const aUid = quickAdminUidInput?.value?.trim() || "";
        if (!/^[a-zA-Z]{5}$/.test(aName) || !/^[0-9]{10}$/.test(aUid)) {
          generateRandomAdminCredentials();
          if (formError) {
            formError.textContent = "Data akun dibuat ulang. Silakan salin lalu klik Simpan lagi.";
            formError.classList.remove("hidden");
          }
          return;
        }
        payload = {
          name: aName,
          rfidUid: aUid,
          role: "admin",
          category: "admin",
          className: "Administrator Sekolah",
          tag: "admin",
        };
      } else if (quickMode) {
        if (!validateStep(1)) {
          updateStepUI(1);
          validateStep(1);
          return;
        }
        if (!validateStep(2)) {
          updateStepUI(2);
          validateStep(2);
          return;
        }
        payload = {
          name: quickNameInput?.value?.trim() || "",
          rfidUid: quickUidInput?.value?.trim().toUpperCase() || "",
          role: "siswa",
          category: quickSelectedMajor,
          quickRegister: true,
        };
      } else {
        const allowBlankStudentFields =
          isEditingIncompleteSiswa && selectedRole === "siswa";
        if (!validateStep(2)) {
          updateStepUI(2);
          validateStep(2);
          return;
        }
        if (!validateStep(3)) {
          updateStepUI(3);
          validateStep(3);
          return;
        }

        const uid = uidInput?.value?.trim().toUpperCase() || "";
        const isExistingAdmin =
          selectedRole === "admin" &&
          editingOrigRole === "admin" &&
          !!idInput?.value &&
          !uid;
        const uidRegex =
          selectedRole === "admin" ? /^[0-9]{6,15}$/ : /^[0-9]{9,10}$/;
        if (!isExistingAdmin && !uidRegex.test(uid)) {
          if (formError) {
            formError.textContent = !uid
              ? "Nomor UID Kartu RFID wajib diisi (ketik manual, scan kartu, atau klik Acak UID Test)."
              : selectedRole === "admin"
                ? "Kode Login / UID Admin harus terdiri dari 6–15 digit angka."
                : "Nomor UID Kartu RFID harus terdiri dari 9–10 digit angka.";
            formError.classList.remove("hidden");
          }
          uidInput?.focus();
          return;
        }

        const selectedGender =
          (
            document.querySelector(
              'input[name="gender-radio"]:checked',
            ) as HTMLInputElement
          )?.value || (allowBlankStudentFields ? "" : "L");

        payload = {
          id: idInput?.value || undefined,
          name: nameInput?.value?.trim() || "",
          identifier: identInput?.value?.trim() || "",
          role: selectedRole,
          gender: selectedGender,
          category:
            allowBlankStudentFields && !classInput?.value?.trim() && !catSelect?.value
              ? ""
              : catSelect?.value ||
                (selectedRole === "admin"
                  ? "admin"
                  : selectedRole === "guru"
                    ? "guru"
                    : "rpl"),
          className: classInput?.value?.trim() || "",
          rfidUid: uid,
          tag:
            selectedTag ||
            (document.getElementById("student-tag-select") as HTMLSelectElement)
              ?.value ||
            "",
          address:
            addressInput?.value?.trim() ||
            (allowBlankStudentFields ? "" : "Padang Ratu, Lampung"),
          birthDate: birthInput?.value?.trim() || "",
          email: emailInput?.value?.trim() || "",
          phone: phoneInput?.value?.trim() || "",
        };
      }

      const submitBtn = btnSubmitStudent as HTMLButtonElement | null;
      if (submitBtn) submitBtn.disabled = true;

      try {
        const res = await fetch("/api/students", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await res.json();
        if (!res.ok) {
          if (formError) {
            formError.textContent = result.message || "Gagal menyimpan data";
            formError.classList.remove("hidden");
          }
          return;
        }
        closeModal();
        await loadData(true);
      } catch (err: any) {
        if (formError) {
          formError.textContent = err.message || "Terjadi kesalahan sistem";
          formError.classList.remove("hidden");
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    const deletingIds = new Set<string>();
    const deleteConfirmModal = document.getElementById("delete-confirm-modal");
    const deleteConfirmDesc = document.getElementById("delete-confirm-desc");
    const btnCancelDeleteModal = document.getElementById("btn-cancel-delete-modal");
    const btnConfirmDeleteModal = document.getElementById(
      "btn-confirm-delete-modal",
    ) as HTMLButtonElement | null;
    let pendingDeleteId: string | null = null;

    function openDeleteConfirmModal(id: string, name: string) {
      pendingDeleteId = id;
      if (deleteConfirmDesc) {
        deleteConfirmDesc.textContent = `Hapus "${name}" dari daftar siswa?`;
      }
      if (deleteConfirmModal) {
        deleteConfirmModal.classList.remove("hidden");
        deleteConfirmModal.classList.add("flex");
        btnConfirmDeleteModal?.focus();
      }
    }

    function closeDeleteConfirmModal() {
      pendingDeleteId = null;
      if (deleteConfirmModal) {
        deleteConfirmModal.classList.add("hidden");
        deleteConfirmModal.classList.remove("flex");
      }
    }

    btnCancelDeleteModal?.addEventListener("click", closeDeleteConfirmModal);
    btnConfirmDeleteModal?.addEventListener("click", () => {
      const targetId = pendingDeleteId;
      closeDeleteConfirmModal();
      if (targetId) deleteStudentItem(targetId);
    });
    deleteConfirmModal?.addEventListener("click", (e) => {
      if (e.target === deleteConfirmModal) closeDeleteConfirmModal();
    });
    document.addEventListener("keydown", (e) => {
      if (
        e.key === "Escape" &&
        deleteConfirmModal &&
        !deleteConfirmModal.classList.contains("hidden")
      ) {
        closeDeleteConfirmModal();
      }
    });

    async function deleteStudentItem(id: string) {
      if (!id || deletingIds.has(id)) return;
      deletingIds.add(id);

      const prevStudents = allStudents;
      const syncView = () => {
        updateCategoryCounts();
        renderTable();
        saveCivitasLocalCache();
      };
      const rollback = (msg: string) => {
        loadSeq += 1;
        allStudents = prevStudents;
        syncView();
        (window as any).showToast?.(msg, "error");
      };

      loadSeq += 1;
      allStudents = allStudents.filter((s: any) => String(s.id) !== String(id));
      syncView();

      const ctrl = new AbortController();
      const abortTimer = setTimeout(() => ctrl.abort(), 12_000);

      try {
        const res = await fetch("/api/students", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
          cache: "no-store",
          signal: ctrl.signal,
        });
        if (res.ok) {
          (window as any).showToast?.("Data civitas berhasil dihapus.", "success");
          await loadData(true);
        } else if (res.status === 404) {
          (window as any).showToast?.("Data sudah tidak ada di database, daftar diperbarui.", "info");
          await loadData(true);
        } else {
          const errData = await res.json().catch(() => ({}));
          const baseMsg = errData.message || "Gagal menghapus data civitas.";
          const msg =
            res.status === 403
              ? `${baseMsg} Jika login sebagai Admin, silakan login ulang di /login.`
              : baseMsg;
          rollback(msg);
        }
      } catch (e: any) {
        console.error("Gagal menghapus civitas:", e);
        const errMsg =
          e?.name === "AbortError"
            ? "Koneksi timeout saat menghapus data (coba lagi)."
            : "Koneksi gagal saat menghapus data: " + (e?.message || "Unknown error");
        rollback(errMsg);
      } finally {
        clearTimeout(abortTimer);
        deletingIds.delete(id);
      }
    }

    // Tab Filters
    document.querySelectorAll(".tab-civitas").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".tab-civitas").forEach((t) => {
          t.className =
            "tab-civitas px-3 py-1.5 rounded-[6px] text-xs font-normal text-[#a1a1aa] hover:text-[#fafafa] transition-colors whitespace-nowrap cursor-pointer";
        });
        tab.className =
          "tab-civitas px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap bg-[#fafafa] text-[#09090b] cursor-pointer";
        activeFilter = (tab as HTMLElement).dataset.filter || "all";
        renderTable();
      });
    });

    // Stat Cards Filter click
    document
      .getElementById("card-filter-akl")
      ?.addEventListener("click", () => {
        activeFilter = "akl";
        triggerTabStyle("akl");
        renderTable();
      });
    document
      .getElementById("card-filter-rpl")
      ?.addEventListener("click", () => {
        activeFilter = "rpl";
        triggerTabStyle("rpl");
        renderTable();
      });
    document
      .getElementById("card-filter-guru")
      ?.addEventListener("click", () => {
        activeFilter = "guru";
        triggerTabStyle("guru");
        renderTable();
      });

    function triggerTabStyle(filter: string) {
      document.querySelectorAll(".tab-civitas").forEach((t) => {
        const f = (t as HTMLElement).dataset.filter;
        if (f === filter) {
          t.className =
            "tab-civitas px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap bg-[#fafafa] text-[#09090b] cursor-pointer";
        } else {
          t.className =
            "tab-civitas px-3 py-1.5 rounded-[6px] text-xs font-normal text-[#a1a1aa] hover:text-[#fafafa] transition-colors whitespace-nowrap cursor-pointer";
        }
      });
    }

    // Debounced Search (150ms) agar mengetik tidak berat
    let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    searchInput?.addEventListener("input", (e) => {
      searchQuery = (e.target as HTMLInputElement).value;
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        renderTable();
      }, 150);
    });

    // ==========================================
    // FITUR KENAIKAN KELAS SISWA (KEPSEK & WAKA)
    // ==========================================
    const promoteModal = document.getElementById("promote-modal");
    const btnOpenPromoteModal = document.getElementById(
      "btn-open-promote-modal",
    ) as HTMLButtonElement | null;
    const btnClosePromoteModal = document.getElementById(
      "btn-close-promote-modal",
    );
    const btnCancelPromoteModal = document.getElementById(
      "btn-cancel-promote-modal",
    );
    const promoteSourceSelect = document.getElementById(
      "promote-source-class",
    ) as HTMLSelectElement | null;
    const promoteTargetSelect = document.getElementById(
      "promote-target-class",
    ) as HTMLSelectElement | null;
    const promoteStudentsList = document.getElementById(
      "promote-students-list",
    );
    const promoteCountBadge = document.getElementById(
      "promote-student-count-badge",
    );
    const promoteCheckAll = document.getElementById(
      "promote-check-all",
    ) as HTMLInputElement | null;
    const promoteResetPoints = document.getElementById(
      "promote-reset-points",
    ) as HTMLInputElement | null;
    const btnSubmitPromote = document.getElementById(
      "btn-submit-promote",
    ) as HTMLButtonElement | null;
    const promoteErrorMsg = document.getElementById("promote-error-msg");

    function initPromoteAuth() {
      const authRaw = localStorage.getItem("auth_civitas");
      let civ: any = null;
      try {
        if (authRaw) civ = JSON.parse(authRaw);
      } catch {}
      const authRole = localStorage.getItem("auth_role") || civ?.role || "";
      const tag = civ?.tag || "";
      const isWaka =
        tag === "waka" ||
        (civ?.className &&
          (civ.className.toLowerCase().includes("waka") ||
            civ.className.toLowerCase().includes("wakil")));
      const isKepsek =
        !isWaka &&
        (tag === "kepsek" ||
          (civ?.className &&
            civ.className.toLowerCase().includes("kepala sekolah")));
      const isAdmin = authRole === "admin";
      const canPromote =
        document.body.dataset.sessionIsAdmin === "true" ||
        isKepsek ||
        isWaka ||
        isAdmin;

      if (btnOpenPromoteModal) {
        if (!canPromote) {
          btnOpenPromoteModal.disabled = true;
          btnOpenPromoteModal.title =
            "Akses ditolak: Hanya Kepala Sekolah & Waka Kesiswaan yang berhak menaikkan kelas.";
        } else {
          btnOpenPromoteModal.disabled = false;
        }
      }
    }

    function openPromoteModal() {
      if (promoteErrorMsg) {
        promoteErrorMsg.classList.add("hidden");
        promoteErrorMsg.textContent = "";
      }

      // Isi dropdown rombel asal
      if (promoteSourceSelect) {
        promoteSourceSelect.innerHTML =
          '<option value="">Pilih Rombel Asal...</option>';
        const studentClasses = Array.from(
          new Set(
            allStudents
              .filter(
                (s) =>
                  s.role === "siswa" &&
                  s.className &&
                  !s.className.toLowerCase().includes("alumni"),
              )
              .map((s) => s.className.trim()),
          ),
        ).sort();

        studentClasses.forEach((cls) => {
          const opt = document.createElement("option");
          opt.value = cls;
          opt.textContent = cls;
          promoteSourceSelect.appendChild(opt);
        });
      }

      if (promoteStudentsList) {
        promoteStudentsList.innerHTML =
          '<p class="text-center text-xs text-slate-400 py-6">Pilih rombel asal di atas untuk memuat siswa...</p>';
      }
      if (promoteCountBadge) {
        promoteCountBadge.textContent = "0 Siswa Terdaftar";
      }

      promoteModal?.classList.remove("hidden");
      promoteModal?.classList.add("flex");
    }

    function closePromoteModal() {
      promoteModal?.classList.add("hidden");
      promoteModal?.classList.remove("flex");
    }

    function onSourceClassChange() {
      if (!promoteSourceSelect || !promoteStudentsList) return;
      const src = promoteSourceSelect.value.trim();
      if (!src) {
        promoteStudentsList.innerHTML =
          '<p class="text-center text-xs text-slate-400 py-6">Pilih rombel asal di atas untuk memuat siswa...</p>';
        if (promoteCountBadge)
          promoteCountBadge.textContent = "0 Siswa Terdaftar";
        return;
      }

      // Rekomendasi otomatis rombel tujuan
      if (promoteTargetSelect) {
        let suggestedTarget = "";
        const upper = src.toUpperCase();
        if (upper.startsWith("X ") || upper.startsWith("X-")) {
          suggestedTarget = "XI " + src.slice(2).trim();
        } else if (upper.startsWith("XI ") || upper.startsWith("XI-")) {
          suggestedTarget = "XII " + src.slice(3).trim();
        } else if (upper.startsWith("XII ") || upper.startsWith("XII-")) {
          suggestedTarget = "Alumni (Lulus)";
        }

        if (suggestedTarget) {
          let found = false;
          for (let i = 0; i < promoteTargetSelect.options.length; i++) {
            if (promoteTargetSelect.options[i].value === suggestedTarget) {
              promoteTargetSelect.selectedIndex = i;
              found = true;
              break;
            }
          }
          if (!found) {
            const opt = document.createElement("option");
            opt.value = suggestedTarget;
            opt.textContent = suggestedTarget;
            promoteTargetSelect.appendChild(opt);
            promoteTargetSelect.value = suggestedTarget;
          }
        }
      }

      // Muat daftar siswa rombel asal
      const classStudents = allStudents.filter(
        (s) => s.role === "siswa" && s.className === src,
      );
      if (!classStudents.length) {
        promoteStudentsList.innerHTML =
          '<p class="text-center text-xs text-slate-400 py-6">Tidak ada siswa terdaftar di rombel ini.</p>';
        if (promoteCountBadge)
          promoteCountBadge.textContent = "0 Siswa Terdaftar";
        return;
      }

      promoteStudentsList.innerHTML = classStudents
        .map((s) => {
          return `
          <label class="promote-student-item flex items-center justify-between p-2 rounded-xl hover:bg-white bg-white/70 transition cursor-pointer select-none">
            <div class="flex items-center gap-2.5">
              <input type="checkbox" class="promote-student-chk rounded text-blue-600 focus:ring-blue-500 cursor-pointer" data-id="${escapeHtml(s.id)}" checked />
              ${renderDefaultAvatarHtml(s.name, s.gender, "w-7 h-7 rounded-lg")}
              <div>
                <p class="text-xs font-bold text-slate-800 leading-tight">${escapeHtml(s.name)}</p>
                <p class="text-[10px] text-slate-400">NISN: ${escapeHtml(s.identifier || "-")}</p>
              </div>
            </div>
            <span class="promote-status-badge text-[11px] font-semibold text-emerald-700">Naik Kelas</span>
          </label>
        `;
        })
        .join("");

      updatePromoteCount();

      // Pasang listener pada setiap checkbox siswa
      promoteStudentsList
        .querySelectorAll(".promote-student-chk")
        .forEach((chk) => {
          chk.addEventListener("change", updatePromoteCount);
        });
    }

    function updatePromoteCount() {
      if (!promoteStudentsList || !promoteCountBadge) return;
      const allChk = promoteStudentsList.querySelectorAll(
        ".promote-student-chk",
      ) as NodeListOf<HTMLInputElement>;
      const checkedCount = Array.from(allChk).filter((c) => c.checked).length;
      const total = allChk.length;
      const tinggalCount = total - checkedCount;

      allChk.forEach((chk) => {
        const badge = chk
          .closest(".promote-student-item")
          ?.querySelector(".promote-status-badge");
        if (badge) {
          if (chk.checked) {
            badge.className =
              "promote-status-badge text-[11px] font-semibold text-emerald-700";
            badge.textContent = "Naik Kelas";
          } else {
            badge.className =
              "promote-status-badge text-[11px] font-semibold text-amber-700";
            badge.textContent = "Tinggal Kelas";
          }
        }
      });

      promoteCountBadge.textContent = `${checkedCount} dari ${total} Siswa Terpilih${tinggalCount > 0 ? ` (${tinggalCount} Tinggal Kelas)` : ""}`;
      if (promoteCheckAll) {
        promoteCheckAll.checked = checkedCount === total && total > 0;
        promoteCheckAll.indeterminate =
          checkedCount > 0 && checkedCount < total;
      }
    }

    promoteCheckAll?.addEventListener("change", () => {
      if (!promoteStudentsList) return;
      const chks = promoteStudentsList.querySelectorAll(
        ".promote-student-chk",
      ) as NodeListOf<HTMLInputElement>;
      const checked = promoteCheckAll.checked;
      chks.forEach((c) => {
        c.checked = checked;
      });
      updatePromoteCount();
    });

    promoteSourceSelect?.addEventListener("change", onSourceClassChange);

    btnOpenPromoteModal?.addEventListener("click", () => {
      openPromoteModal();
    });
    btnClosePromoteModal?.addEventListener("click", closePromoteModal);
    btnCancelPromoteModal?.addEventListener("click", closePromoteModal);

    btnSubmitPromote?.addEventListener("click", async () => {
      if (!promoteSourceSelect || !promoteTargetSelect) return;
      const sourceClass = promoteSourceSelect.value.trim();
      const targetClass = promoteTargetSelect.value.trim();

      if (!sourceClass || !targetClass) {
        if (promoteErrorMsg) {
          promoteErrorMsg.textContent =
            "Pilih rombel asal dan rombel tujuan terlebih dahulu.";
          promoteErrorMsg.classList.remove("hidden");
        }
        return;
      }

      const checkedBoxes =
        (promoteStudentsList?.querySelectorAll(
          ".promote-student-chk:checked",
        ) as NodeListOf<HTMLInputElement>) || [];
      const studentIds = Array.from(checkedBoxes)
        .map((c) => c.dataset.id || "")
        .filter(Boolean);

      if (!studentIds.length) {
        if (promoteErrorMsg) {
          promoteErrorMsg.textContent =
            "Pilih minimal 1 siswa yang akan dinaikkan kelasnya.";
          promoteErrorMsg.classList.remove("hidden");
        }
        return;
      }

      const resetPts = promoteResetPoints?.checked ?? true;
      const confirmText =
        `Apakah Anda yakin ingin menaikkan ${studentIds.length} siswa dari ${sourceClass} ke ${targetClass}?\n\n` +
        `• Siswa yang tidak dicentang akan tetap di ${sourceClass}.\n` +
        `• Poin kedisiplinan siswa yang naik kelas akan ${resetPts ? "direset ke 100 Poin penuh." : "dipertahankan."}`;

      if (!confirm(confirmText)) return;

      const origText = btnSubmitPromote.innerHTML;
      btnSubmitPromote.disabled = true;
      btnSubmitPromote.innerHTML =
        '<span class="material-symbols-outlined text-sm animate-spin">sync</span><span>Memproses...</span>';

      try {
        const res = await fetch("/api/students/promote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceClass,
            targetClass,
            studentIds,
            resetPoints: resetPts,
          }),
        });

        const result = await res.json();
        if (!res.ok) {
          if (promoteErrorMsg) {
            promoteErrorMsg.textContent =
              result.message || "Gagal memproses kenaikan kelas";
            promoteErrorMsg.classList.remove("hidden");
          }
          return;
        }

        const msg = result.message || "Kenaikan kelas berhasil diterapkan.";
        if (typeof (window as any).showToast === "function") {
          (window as any).showToast(msg, "success");
        } else {
          alert(msg);
        }
        closePromoteModal();
        await loadData(true);
      } catch (err: any) {
        if (promoteErrorMsg) {
          promoteErrorMsg.textContent =
            err.message || "Terjadi kesalahan sistem";
          promoteErrorMsg.classList.remove("hidden");
        }
      } finally {
        btnSubmitPromote.disabled = false;
        btnSubmitPromote.innerHTML = origText;
      }
    });

    // SSE Realtime Listener
    window.addEventListener("attendance-updated", (ev: Event) => {
      const payload = (ev as CustomEvent)?.detail;
      loadData(payload?.type === "students_updated");
    });
    window.addEventListener("holidays-updated", () => renderTable());

    // Initial Load: Eksekusi instan dari cache lokal (0ms), lalu sinkronisasi background
    initPromoteAuth();
    loadCachedData();
    loadData();
}
