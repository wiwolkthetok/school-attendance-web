export function initJadwalPage() {
    let allSchedules: any[] = [];
    const activeCategories = new Set(["kbm", "rapat", "lsp", "khusus"]);

    // State tanggal aktif (default tanggal sistem hari ini)
    let viewingDate = new Date();
    let selectedDateForBox = new Date();
    let miniCalYear = viewingDate.getFullYear();
    let miniCalMonth = viewingDate.getMonth();

    const daysList = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"];
    const monthNames = [
      "Januari",
      "Februari",
      "Maret",
      "April",
      "Mei",
      "Juni",
      "Juli",
      "Agustus",
      "September",
      "Oktober",
      "November",
      "Desember",
    ];

    // DOM Elements
    const modal = document.getElementById("agenda-modal");
    const detailModal = document.getElementById("agenda-detail-modal");
    const btnOpenModal = document.getElementById("btn-open-agenda-modal");
    const btnCloseModal = document.getElementById("btn-close-agenda-modal");
    const agendaForm = document.getElementById(
      "agenda-form",
    ) as HTMLFormElement | null;
    const formError = document.getElementById("agenda-form-error");
    const modalTitle = document.getElementById("modal-agenda-title");

    const idInput = document.getElementById(
      "agenda-id-input",
    ) as HTMLInputElement | null;
    const visibilityInput = document.getElementById(
      "agenda-visibility-input",
    ) as HTMLInputElement | null;
    const leadDaysInput = document.getElementById(
      "agenda-lead-days",
    ) as HTMLInputElement | null;
    const durationModeInput = document.getElementById(
      "agenda-duration-mode",
    ) as HTMLInputElement | null;
    const categoryInput = document.getElementById(
      "agenda-category-input",
    ) as HTMLInputElement | null;
    const titleInput = document.getElementById(
      "agenda-title-input",
    ) as HTMLInputElement | null;
    const dateInput = document.getElementById(
      "agenda-date-input",
    ) as HTMLInputElement | null;
    const startDateInput = document.getElementById(
      "agenda-start-date",
    ) as HTMLInputElement | null;
    const endDateInput = document.getElementById(
      "agenda-end-date",
    ) as HTMLInputElement | null;
    const timeStartInput = document.getElementById(
      "agenda-time-start",
    ) as HTMLInputElement | null;
    const timeEndInput = document.getElementById(
      "agenda-time-end",
    ) as HTMLInputElement | null;
    const roomInput = document.getElementById(
      "agenda-room-input",
    ) as HTMLInputElement | null;
    const classInput = document.getElementById(
      "agenda-class-input",
    ) as HTMLInputElement | null;
    const instInput = document.getElementById(
      "agenda-instructor-input",
    ) as HTMLInputElement | null;

    const btnAgendaPrev = document.getElementById("btn-agenda-prev");
    const btnAgendaNext = document.getElementById("btn-agenda-next");
    const btnSubmitAgendaFinal = document.getElementById(
      "btn-submit-agenda-final",
    );

    let currentStep = 1;
    let selectedDetailItem: any = null;

    // Helper: cari tanggal Senin dari minggu yang sedang dilihat
    function getMondayOfWeek(d: Date) {
      const date = new Date(d);
      const day = date.getDay();
      const diff = date.getDate() - day + (day === 0 ? -6 : 1);
      return new Date(date.setDate(diff));
    }

    // Helper: format YYYY-MM-DD
    function toDateString(d: Date) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }

    // Helper: format tanggal Indonesia
    function formatIndoDate(d: Date) {
      const days = [
        "Minggu",
        "Senin",
        "Selasa",
        "Rabu",
        "Kamis",
        "Jumat",
        "Sabtu",
      ];
      const months = [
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
      return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
    }

    // Hitung 5 hari kerja (Senin s/d Jumat) untuk minggu aktif
    function getWeekDays(startDate: Date) {
      const monday = getMondayOfWeek(startDate);
      const days = [];
      for (let i = 0; i < 5; i++) {
        const next = new Date(monday);
        next.setDate(monday.getDate() + i);
        days.push(next);
      }
      return days;
    }

    // 0ms Cache First: Render agenda & jadwal instan dari cache lokal
    function loadCachedSchedules() {
      try {
        const raw = localStorage.getItem("schedules_cache");
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list) && list.length > 0) {
            allSchedules = list;
            renderWeekView();
            renderMiniCalendar();
            renderUpcoming();
            updateCountBadge();
          }
        }
      } catch (e) {}
    }
    loadCachedSchedules();

    async function loadSchedules() {
      try {
        const res = await fetch("/api/schedules");
        if (!res.ok) return;
        const data = await res.json();
        if (!Array.isArray(data)) return;
        allSchedules = data;
        try {
          localStorage.setItem("schedules_cache", JSON.stringify(allSchedules));
        } catch (e) {}
        renderWeekView();
        renderMiniCalendar();
        renderUpcoming();
        updateCountBadge();
      } catch (e) {
        console.error("Gagal memuat jadwal:", e);
      }
    }

    function updateCountBadge() {
      const badge = document.getElementById("total-schedules-badge");
      if (badge) badge.textContent = `${allSchedules.length} Agenda`;
    }

    let cachedHolidays: Array<{
      id: string;
      startDate: string;
      endDate: string;
      label: string;
      category?: string;
      isActive?: boolean;
    }> = [];

    function getHolidayForDate(
      dateStr: string,
    ): { isSunday: boolean; label: string } | null {
      const matched = cachedHolidays.find(
        (h) =>
          h.isActive !== false &&
          dateStr >= h.startDate &&
          dateStr <= h.endDate,
      );
      if (matched) {
        return {
          isSunday: new Date(dateStr + "T12:00:00+07:00").getDay() === 0,
          label: matched.label,
        };
      }
      if (new Date(dateStr + "T12:00:00+07:00").getDay() === 0) {
        return { isSunday: true, label: "Hari Minggu (Akhir Pekan)" };
      }
      return null;
    }

    function renderWeekView() {
      const weekDays = getWeekDays(viewingDate);
      const headerContainer = document.getElementById("timeline-day-headers");
      const weekLabel = document.getElementById("week-date-range");

      const firstDay = weekDays[0];
      const lastDay = weekDays[4];

      if (weekLabel) {
        if (firstDay.getMonth() === lastDay.getMonth()) {
          weekLabel.textContent = `${firstDay.getDate()} - ${lastDay.getDate()} ${monthNames[firstDay.getMonth()]} ${lastDay.getFullYear()}`;
        } else {
          weekLabel.textContent = `${firstDay.getDate()} ${monthNames[firstDay.getMonth()].slice(0, 3)} - ${lastDay.getDate()} ${monthNames[lastDay.getMonth()].slice(0, 3)} ${lastDay.getFullYear()}`;
        }
      }

      const today = new Date();
      const todayStr = toDateString(today);

      // Render Header Hari + Tanggal Nyata
      if (headerContainer) {
        headerContainer.innerHTML = weekDays
          .map((d, idx) => {
            const dStr = toDateString(d);
            const isToday = dStr === todayStr;
            const hol = getHolidayForDate(dStr);
            const dayName = daysList[idx];
            const shortDay = dayName.slice(0, 3);
            const pillStyle = isToday
              ? "bg-blue-50 text-blue-700 border border-blue-200/80 shadow-2xs"
              : hol
                ? "bg-rose-50/80 border border-rose-200/80 hover:bg-rose-100/70"
                : "bg-slate-50/80 border border-slate-200/70 hover:bg-slate-100/70";

            return `
            <div
              data-day="${dayName.toLowerCase()}"
              data-date="${dStr}"
              class="day-header-pill cursor-pointer p-1.5 sm:p-2 rounded-lg ${pillStyle} text-center transition-colors select-none active:scale-95 flex flex-col justify-between min-h-[58px] sm:min-h-[64px]"
              title="${hol ? `Libur: ${escapeHolidayHtml(hol.label)}` : `Pilih hari ${dayName}`}"
            >
              <span class="text-[10px] sm:text-[11px] font-medium ${isToday ? "text-blue-600" : hol ? "text-rose-600" : "text-slate-500"} block truncate">
                <span class="sm:hidden">${shortDay}</span>
                <span class="hidden sm:inline">${dayName}</span>
              </span>
              <div class="flex items-center justify-center gap-1 my-0.5">
                <span class="text-xs sm:base font-semibold font-mono ${isToday ? "text-blue-800" : hol ? "text-rose-700" : "text-slate-900"}">${d.getDate()}</span>
                <span class="text-[10px] font-mono ${hol ? "text-rose-400" : "text-slate-400"} hidden md:inline">${monthNames[d.getMonth()].slice(0, 3)}</span>
              </div>
              <div class="h-3 flex items-center justify-center gap-1">
                ${isToday ? '<span class="px-1 py-0.2 rounded text-[7px] font-mono font-bold uppercase tracking-wider bg-blue-600 text-white">Hari Ini</span>' : ""}
                ${hol ? '<span class="px-1 py-0.2 rounded text-[7px] font-mono font-bold uppercase tracking-wider bg-rose-600 text-white">Libur</span>' : !isToday ? '<span class="text-[9px] font-mono text-slate-400 hidden xs:inline leading-none">' + monthNames[d.getMonth()].slice(0, 3) + "</span>" : ""}
              </div>
            </div>
          `;
          })
          .join("");

        headerContainer.querySelectorAll(".day-header-pill").forEach((pill) => {
          pill.addEventListener("click", () => {
            const dayTarget = (pill as HTMLElement).dataset.day;
            const dateTarget = (pill as HTMLElement).dataset.date;
            if (dateTarget) {
              const parts = dateTarget.split("-");
              if (parts.length === 3) {
                selectedDateForBox = new Date(
                  parseInt(parts[0], 10),
                  parseInt(parts[1], 10) - 1,
                  parseInt(parts[2], 10),
                );
                renderMiniCalendar();
                renderUpcoming();
              }
            }
            if (dayTarget) {
              const targetCol = document.getElementById(`day-col-${dayTarget}`);
              const container = document.getElementById(
                "timeline-columns-container",
              );
              if (targetCol && container) {
                const scrollLeft = targetCol.offsetLeft - container.offsetLeft;
                container.scrollTo({ left: scrollLeft, behavior: "smooth" });
              }

              // Visual highlight for tapped day
              headerContainer
                .querySelectorAll(".day-header-pill")
                .forEach((p) => {
                  p.classList.remove("ring-2", "ring-blue-600");
                });
              pill.classList.add("ring-2", "ring-blue-600");
            }
          });
        });
      }

      // Auto-scroll ke kolom hari ini pada layar mobile (< 640px)
      if (typeof window !== "undefined" && window.innerWidth < 640) {
        const todayIdx = weekDays.findIndex(
          (d) => toDateString(d) === todayStr,
        );
        if (todayIdx !== -1) {
          const todayCol = document.getElementById(
            `day-col-${daysList[todayIdx].toLowerCase()}`,
          );
          const container = document.getElementById(
            "timeline-columns-container",
          );
          if (todayCol && container) {
            setTimeout(() => {
              const scrollLeft = todayCol.offsetLeft - container.offsetLeft;
              container.scrollTo({ left: scrollLeft, behavior: "smooth" });
            }, 100);
          }
        }
      }

      // Render Kolom Agenda Ringkas & Bersih per Hari
      const filtered = allSchedules.filter((s) =>
        activeCategories.has(s.category),
      );

      weekDays.forEach((d, idx) => {
        const dayName = daysList[idx];
        const dayStr = toDateString(d);
        const colContainer = document.getElementById(
          `day-items-${dayName.toLowerCase()}`,
        );
        if (!colContainer) return;

        // Cocokkan agenda: berdasarkan rentang tanggal (multi-hari) atau tanggal tunggal
        const items = filtered.filter((s) => {
          const sStart = s.startDate || s.date || "";
          const sEnd = s.endDate || sStart;
          if (sStart && sEnd) {
            return dayStr >= sStart && dayStr <= sEnd;
          }
          if (s.date) return s.date === dayStr;
          return s.day && s.day.toLowerCase() === dayName.toLowerCase();
        });

        items.sort((a, b) =>
          (a.timeStart || "").localeCompare(b.timeStart || ""),
        );

        const isToday = dayStr === todayStr;
        const mobileColHeader = `
          <div class="sm:hidden flex items-center justify-between pb-2 mb-1.5 border-b border-slate-200/80">
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-semibold text-slate-800">${dayName}, ${d.getDate()} ${monthNames[d.getMonth()].slice(0, 3)}</span>
              ${isToday ? '<span class="text-blue-700 font-mono font-bold text-[10px] uppercase">• Hari Ini</span>' : ""}
            </div>
            <span class="text-[10px] font-mono text-slate-400">${items.length} Agenda</span>
          </div>
        `;

        if (items.length === 0) {
          colContainer.innerHTML = `
            ${mobileColHeader}
            <div class="py-8 text-center text-slate-300 font-medium text-xs flex flex-col items-center justify-center">
              <span class="material-symbols-outlined text-base block mb-0.5 opacity-60">calendar_today</span>
              <span class="text-slate-400">Kosong</span>
              <button
                type="button"
                data-date="${dayStr}"
                class="btn-quick-add-col mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200/70 rounded-lg px-2.5 py-1 transition-all active:scale-95 cursor-pointer shadow-2xs"
                title="Tandai agenda pada ${dayName}, ${d.getDate()} ${monthNames[d.getMonth()].slice(0, 3)}"
              >
                <span class="material-symbols-outlined text-[13px]">add</span>
                <span>Tandai</span>
              </button>
            </div>
          `;
        } else {
          colContainer.innerHTML =
            mobileColHeader +
            items
              .map((item) => {
                // Styling ringkas per kategori
                let borderAccent =
                  "border-l-4 border-l-teal-500 bg-teal-50/40 border-teal-200/80";

                if (item.category === "rapat") {
                  borderAccent =
                    "border-l-4 border-l-rose-500 bg-rose-50/40 border-rose-200/80";
                } else if (item.category === "lsp") {
                  borderAccent =
                    "border-l-4 border-l-purple-500 bg-purple-50/40 border-purple-200/80";
                } else if (item.category === "khusus") {
                  borderAccent =
                    "border-l-4 border-l-amber-500 bg-amber-50/40 border-amber-200/80";
                }

                const isMultiDay =
                  item.startDate &&
                  item.endDate &&
                  item.startDate !== item.endDate;
                const isGuruVis = item.visibility === "guru";

                return `
              <div
                data-item="${escapeHolidayHtml(JSON.stringify(item))}"
                class="agenda-card-item cursor-pointer group relative p-2.5 rounded-lg bg-white border ${borderAccent} hover:shadow-2xs transition-all space-y-1"
                title="Klik untuk melihat detail agenda"
              >
                <!-- Baris 1: Waktu & Ikon Penanda Ringkas -->
                <div class="flex items-center justify-between gap-1 text-[10px] font-mono font-medium text-slate-500">
                  <span class="truncate">${item.timeStart} - ${item.timeEnd}</span>
                  <div class="flex items-center gap-1 shrink-0">
                    ${isGuruVis ? '<span class="material-symbols-outlined text-xs text-amber-600" title="Khusus Guru">lock</span>' : ""}
                    ${isMultiDay ? '<span class="text-[8px] font-mono font-bold uppercase text-purple-700 bg-purple-50 px-1 py-0.2 rounded border border-purple-200/60">Multi</span>' : ""}
                    ${!isGuruVis && item.notifyLeadDays > 0 ? `<span class="text-[8px] font-mono font-bold uppercase text-slate-600 bg-slate-100 px-1 py-0.2 rounded border border-slate-200/60" title="Tampil ke siswa H-${item.notifyLeadDays}">H-${item.notifyLeadDays}</span>` : ""}
                  </div>
                </div>

                <!-- Baris 2: Judul Agenda Inti -->
                <h5 class="text-xs font-semibold text-slate-900 leading-snug line-clamp-2 group-hover:text-blue-600 transition-colors">
                  ${escapeHolidayHtml(item.title || "")}
                </h5>

                <!-- Baris 3: Lokasi & Teks Bantuan Klik -->
                <div class="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100">
                  <span class="truncate max-w-[85px] font-mono text-slate-500">${escapeHolidayHtml(item.room || "Ruang KBM")}</span>
                  <span class="text-blue-600 font-medium group-hover:underline flex items-center gap-0.5 shrink-0">
                    <span>Detail</span>
                    <span class="material-symbols-outlined text-[11px]">arrow_forward</span>
                  </span>
                </div>
              </div>
            `;
              })
              .join("");
        }
      });

      // Wire click card agenda untuk membuka popup detail lengkap
      document.querySelectorAll(".agenda-card-item").forEach((card) => {
        card.addEventListener("click", (e) => {
          if (
            (e.target as HTMLElement).closest(".btn-edit-agenda") ||
            (e.target as HTMLElement).closest(".btn-delete-agenda")
          )
            return;
          const item = JSON.parse((card as HTMLElement).dataset.item || "{}");
          openDetailModal(item);
        });
      });

      // Wire edit and delete
      document.querySelectorAll(".btn-edit-agenda").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const item = JSON.parse((btn as HTMLElement).dataset.item || "{}");
          openEditModal(item);
        });
      });

      document.querySelectorAll(".btn-delete-agenda").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = (btn as HTMLElement).dataset.id;
          const title = (btn as HTMLElement).dataset.title;
          if (id && confirm(`Hapus rencana agenda "${title}"?`)) {
            deleteScheduleItem(id);
          }
        });
      });

      // Wire quick-add button in empty columns
      document.querySelectorAll(".btn-quick-add-col").forEach((btn) => {
        btn.addEventListener("click", () => {
          const dt = (btn as HTMLElement).dataset.date;
          if (dt) openAddModalWithDate(dt);
        });
      });

      // Auto-focus kolom hari ini pada layar mobile (< 640px)
      if (window.innerWidth < 640) {
        const todayDayCol = weekDays.find((d) => toDateString(d) === todayStr);
        if (todayDayCol) {
          const idx = weekDays.indexOf(todayDayCol);
          const dayName = daysList[idx].toLowerCase();
          const targetCol = document.getElementById(`day-col-${dayName}`);
          if (targetCol) {
            setTimeout(() => {
              targetCol.scrollIntoView({
                behavior: "smooth",
                inline: "center",
                block: "nearest",
              });
            }, 100);
          }
        }
      }
    }

    // Mini Kalender dengan Dot Penanda Agenda & Klik Interaktif
    function renderMiniCalendar() {
      const grid = document.getElementById("mini-calendar-grid");
      const title = document.getElementById("mini-calendar-title");
      if (!grid) return;

      if (title)
        title.textContent = `${monthNames[miniCalMonth]} ${miniCalYear}`;

      const today = new Date();
      const todayDate = today.getDate();
      const isCurrentMonth =
        today.getFullYear() === miniCalYear &&
        today.getMonth() === miniCalMonth;

      const firstDay = new Date(miniCalYear, miniCalMonth, 1).getDay();
      const daysInMonth = new Date(miniCalYear, miniCalMonth + 1, 0).getDate();

      // Kumpulan tanggal yang memiliki agenda di bulan ini (termasuk rentang multi-hari)
      const agendaDates = new Set();
      allSchedules.forEach((s) => {
        const sStart = s.startDate || s.date || "";
        const sEnd = s.endDate || sStart;
        if (sStart && sEnd) {
          for (let d = 1; d <= daysInMonth; d++) {
            const checkStr = `${miniCalYear}-${String(miniCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            if (checkStr >= sStart && checkStr <= sEnd) {
              agendaDates.add(d);
            }
          }
        } else if (s.date) {
          const parts = s.date.split("-");
          if (
            parts.length === 3 &&
            parseInt(parts[0], 10) === miniCalYear &&
            parseInt(parts[1], 10) === miniCalMonth + 1
          ) {
            agendaDates.add(parseInt(parts[2], 10));
          }
        }
      });

      let html = "";
      for (let i = 0; i < firstDay; i++) {
        html += `<span class="text-slate-300 py-1.5">-</span>`;
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const isToday = isCurrentMonth && d === todayDate;
        const hasAgenda = agendaDates.has(d);
        const dateObjStr = `${miniCalYear}-${String(miniCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const isSelected = toDateString(selectedDateForBox) === dateObjStr;
        const hol = getHolidayForDate(dateObjStr);

        let activeClasses = hol
          ? "text-rose-600 font-bold hover:bg-rose-50"
          : "text-slate-700 hover:bg-blue-50";
        if (isToday) {
          activeClasses =
            "bg-blue-600 text-white font-black shadow-md shadow-blue-500/30";
        } else if (isSelected) {
          activeClasses = hol
            ? "bg-rose-100 text-rose-800 font-bold ring-2 ring-rose-500"
            : "bg-blue-100 text-blue-800 font-bold ring-2 ring-blue-500";
        }

        const dotsHtml =
          hasAgenda || hol
            ? `<div class="flex items-center justify-center gap-0.5 mt-0.5">${hol ? '<span class="w-1 h-1 rounded-full bg-rose-500"></span>' : ""}${hasAgenda ? '<span class="w-1 h-1 rounded-full bg-blue-600"></span>' : ""}</div>`
            : '<span class="w-1 h-1 mt-0.5"></span>';

        html += `
          <div
            data-date="${dateObjStr}"
            class="mini-cal-day relative flex flex-col items-center justify-center py-1 rounded-lg cursor-pointer transition-colors group"
            title="${hol ? `Libur: ${escapeHolidayHtml(hol.label)}` : `Klik untuk melihat / tandai agenda tanggal ${d} ${monthNames[miniCalMonth]}`}"
          >
            <span class="w-6 h-6 flex items-center justify-center rounded-full text-xs font-semibold ${activeClasses}">
              ${d}
            </span>
            ${dotsHtml}
          </div>
        `;
      }

      grid.innerHTML = html;

      // Klik tanggal di mini kalender -> perbarui kotak info tanggal terpilih & sinkronkan tampilan mingguan
      grid.querySelectorAll(".mini-cal-day").forEach((el) => {
        el.addEventListener("click", () => {
          const dStr = (el as HTMLElement).dataset.date;
          if (dStr) {
            const parts = dStr.split("-");
            selectedDateForBox = new Date(
              parseInt(parts[0], 10),
              parseInt(parts[1], 10) - 1,
              parseInt(parts[2], 10),
            );
            viewingDate = new Date(selectedDateForBox);
            renderWeekView();
            renderMiniCalendar();
            renderUpcoming();
          }
        });
      });
    }

    function renderUpcoming() {
      const badgeEl = document.getElementById("upcoming-badge");
      const dateLabelEl = document.getElementById("upcoming-date-label");
      const dotEl = document.getElementById("upcoming-pulse-dot");
      const titleEl = document.getElementById("upcoming-title");
      const timeRowEl = document.getElementById("upcoming-time-row");
      const timeEl = document.getElementById("upcoming-time");
      const infoEl = document.getElementById("upcoming-info");

      const today = new Date();
      const todayStr = toDateString(today);
      const chosenStr = toDateString(selectedDateForBox);
      const isToday = chosenStr === todayStr;

      if (badgeEl) {
        badgeEl.textContent = isToday ? "Agenda Hari Ini" : "Agenda Terpilih";
      }
      if (dateLabelEl) {
        dateLabelEl.textContent = formatIndoDate(selectedDateForBox);
      }

      // Cocokkan agenda yang benar-benar terencana pada tanggal ini (termasuk multi-hari)
      const matched = allSchedules.filter((s) => {
        const sStart = s.startDate || s.date || "";
        const sEnd = s.endDate || sStart;
        if (sStart && sEnd) {
          return chosenStr >= sStart && chosenStr <= sEnd;
        }
        return s.date === chosenStr;
      });

      const hol = getHolidayForDate(chosenStr);

      if (matched.length === 0) {
        // Tidak ada agenda pada tanggal ini
        if (hol) {
          if (dotEl) {
            dotEl.className =
              "w-2 h-2 rounded-full bg-rose-500 ring-2 ring-rose-500/20";
          }
          if (titleEl) {
            titleEl.textContent = isToday ? "Hari Ini Libur" : "Hari Libur";
          }
          if (timeRowEl) {
            timeRowEl.classList.add("hidden");
          }
          if (infoEl) {
            infoEl.innerHTML = `
              <p class="text-xs font-medium text-rose-600 leading-snug pt-0.5">
                ${escapeHolidayHtml(hol.label)}
              </p>
            `;
          }
        } else {
          if (dotEl) {
            dotEl.className = "w-2 h-2 rounded-full bg-slate-300";
          }
          if (titleEl) {
            titleEl.textContent = isToday
              ? "Tidak Ada Agenda Hari Ini"
              : "Tidak Ada Agenda";
          }
          if (timeRowEl) {
            timeRowEl.classList.add("hidden");
          }
          if (infoEl) {
            infoEl.innerHTML = `
              <p class="text-xs text-slate-400 leading-snug pt-0.5">
                Belum ada agenda kegiatan yang ditandai untuk tanggal ini.
              </p>
            `;
          }
        }
      } else {
        // Ada agenda terencana pada tanggal ini
        const first = matched[0];
        if (dotEl) {
          dotEl.className =
            "w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20";
        }
        if (titleEl) {
          titleEl.textContent = first.title;
        }
        if (timeRowEl) {
          timeRowEl.classList.remove("hidden");
        }
        if (timeEl) {
          timeEl.textContent = `${first.timeStart} - ${first.timeEnd} WIB`;
        }
        if (infoEl) {
          const extraCount =
            matched.length > 1
              ? `<span class="block text-[10px] text-blue-600 mt-0.5 font-medium">(+${matched.length - 1} agenda lainnya di tanggal ini)</span>`
              : "";
          const visLabel =
            first.visibility === "guru" ? "Khusus Guru" : "Publik";
          infoEl.innerHTML = `
            <div class="flex items-center justify-between gap-1 text-xs text-slate-600">
              <span class="truncate font-mono">${escapeHolidayHtml(first.room || "SMK")} • ${escapeHolidayHtml(first.classTarget || "Semua")} • ${visLabel}</span>
              <button
                type="button"
                id="btn-box-add-more"
                class="text-slate-400 hover:text-blue-600 transition-colors shrink-0 p-1"
                title="Tambah agenda lain di tanggal ini"
              >
                <span class="material-symbols-outlined text-sm">add</span>
              </button>
            </div>
            ${extraCount}
          `;
          document
            .getElementById("btn-box-add-more")
            ?.addEventListener("click", () => {
              openAddModalWithDate(chosenStr);
            });
        }
      }
    }

    // Stepper UI Management (Gaya Desain Konsisten dengan Pendaftaran Civitas)
    function updateStepUI(targetStep: number) {
      currentStep = targetStep;

      // Toggle Panels
      const p1 = document.getElementById("agenda-step-panel-1");
      const p2 = document.getElementById("agenda-step-panel-2");
      const p3 = document.getElementById("agenda-step-panel-3");
      const p4 = document.getElementById("agenda-step-panel-4");
      p1?.classList.toggle("hidden", currentStep !== 1);
      p2?.classList.toggle("hidden", currentStep !== 2);
      p3?.classList.toggle("hidden", currentStep !== 3);
      p4?.classList.toggle("hidden", currentStep !== 4);

      // Update Stepper Progress Line
      const stepperLine = document.getElementById(
        "agenda-stepper-progress-line",
      );
      if (stepperLine) {
        stepperLine.style.width =
          currentStep === 1
            ? "0%"
            : currentStep === 2
              ? "33.3%"
              : currentStep === 3
                ? "66.6%"
                : "100%";
      }

      // Update Stepper Indicators (1 - 2 - 3 - 4)
      for (let s = 1; s <= 4; s++) {
        const badge = document.getElementById(`agenda-step-badge-${s}`);
        const label = document.getElementById(`agenda-step-label-${s}`);
        if (!badge || !label) continue;

        if (s < currentStep) {
          badge.className =
            "w-6 h-6 rounded-full bg-slate-900 text-white font-mono font-bold text-xs flex items-center justify-center transition-all";
          badge.innerHTML =
            '<span class="material-symbols-outlined text-xs">check</span>';
          label.className =
            "text-[10px] font-medium text-slate-800 whitespace-nowrap";
        } else if (s === currentStep) {
          badge.className =
            "w-6 h-6 rounded-full bg-blue-600 text-white font-mono font-bold text-xs flex items-center justify-center ring-2 ring-blue-100 transition-all";
          badge.textContent = String(s);
          label.className =
            "text-[10px] font-semibold text-blue-700 whitespace-nowrap";
        } else {
          badge.className =
            "w-6 h-6 rounded-full bg-slate-100 text-slate-400 font-mono font-medium text-xs flex items-center justify-center border border-slate-200 transition-all";
          badge.textContent = String(s);
          label.className =
            "text-[10px] font-medium text-slate-400 whitespace-nowrap";
        }
      }

      // Update Action Buttons
      if (currentStep === 1) {
        btnAgendaPrev?.classList.add("hidden");
        btnAgendaNext?.classList.remove("hidden");
        if (btnAgendaNext) btnAgendaNext.textContent = "Lanjut ke Privasi →";
        btnSubmitAgendaFinal?.classList.add("hidden");
      } else if (currentStep === 2) {
        btnAgendaPrev?.classList.remove("hidden");
        if (btnAgendaPrev) btnAgendaPrev.textContent = "← Kategori";
        btnAgendaNext?.classList.remove("hidden");
        if (btnAgendaNext) btnAgendaNext.textContent = "Lanjut ke Waktu →";
        btnSubmitAgendaFinal?.classList.add("hidden");
      } else if (currentStep === 3) {
        btnAgendaPrev?.classList.remove("hidden");
        if (btnAgendaPrev) btnAgendaPrev.textContent = "← Privasi";
        btnAgendaNext?.classList.remove("hidden");
        if (btnAgendaNext) btnAgendaNext.textContent = "Lanjut ke Detail →";
        btnSubmitAgendaFinal?.classList.add("hidden");
      } else if (currentStep === 4) {
        btnAgendaPrev?.classList.remove("hidden");
        if (btnAgendaPrev) btnAgendaPrev.textContent = "← Waktu";
        btnAgendaNext?.classList.add("hidden");
        btnSubmitAgendaFinal?.classList.remove("hidden");

        // Populate Ringkasan Data
        const sumName = document.getElementById("summary-agenda-name");
        const sumVis = document.getElementById("summary-agenda-vis");
        const sumLead = document.getElementById("summary-agenda-lead");
        const sumDate = document.getElementById("summary-agenda-date");
        const sumTime = document.getElementById("summary-agenda-time");

        if (sumName) sumName.textContent = titleInput?.value.trim() || "-";
        if (sumVis) {
          const cat = categoryInput?.value || "kbm";
          const catNames: Record<string, string> = {
            kbm: "KBM Reguler",
            rapat: "Rapat & Staf",
            lsp: "UKK / LSP",
            khusus: "Agenda Khusus",
          };
          const visName =
            visibilityInput?.value === "guru" ? "Khusus Guru" : "Publik";
          sumVis.textContent = `${catNames[cat] || "KBM"} • ${visName}`;
        }
        if (sumLead) {
          const isGuru = visibilityInput?.value === "guru";
          if (isGuru) {
            sumLead.textContent = "Khusus Guru (Tidak tampil)";
          } else {
            const ld = parseInt(leadDaysInput?.value || "0", 10);
            sumLead.textContent =
              ld === 0 ? "Langsung Tampil" : `H-${ld} Sebelum Mulai`;
          }
        }
        if (sumDate) {
          if (
            durationModeInput?.value === "range" &&
            startDateInput?.value &&
            endDateInput?.value
          ) {
            sumDate.textContent = `${startDateInput.value} s/d ${endDateInput.value}`;
          } else {
            sumDate.textContent = dateInput?.value || "-";
          }
        }
        if (sumTime) {
          sumTime.textContent = `${timeStartInput?.value || "08:00"} - ${timeEndInput?.value || "09:30"} WIB`;
        }
      }
    }

    function validateStep(step: number): boolean {
      if (formError) formError.classList.add("hidden");
      if (step === 1) {
        if (!titleInput?.value.trim()) {
          if (formError) {
            formError.textContent = "Nama agenda wajib diisi terlebih dahulu.";
            formError.classList.remove("hidden");
          }
          titleInput?.focus();
          return false;
        }
      } else if (step === 3) {
        const isRange = durationModeInput?.value === "range";
        if (isRange) {
          if (!startDateInput?.value || !endDateInput?.value) {
            if (formError) {
              formError.textContent =
                "Tanggal mulai dan selesai wajib dipilih.";
              formError.classList.remove("hidden");
            }
            return false;
          }
          if (startDateInput.value > endDateInput.value) {
            if (formError) {
              formError.textContent =
                "Tanggal mulai tidak boleh melebihi tanggal selesai.";
              formError.classList.remove("hidden");
            }
            return false;
          }
        } else {
          if (!dateInput?.value) {
            if (formError) {
              formError.textContent = "Tanggal pelaksanaan agenda wajib diisi.";
              formError.classList.remove("hidden");
            }
            return false;
          }
        }
        if (timeStartInput?.value && timeEndInput?.value && timeStartInput.value >= timeEndInput.value) {
          if (formError) {
            formError.textContent = "Jam selesai harus lebih akhir dari jam mulai.";
            formError.classList.remove("hidden");
          }
          return false;
        }
      }
      return true;
    }

    function setCategory(cat: string) {
      if (categoryInput) categoryInput.value = cat;
      const cats = ["kbm", "rapat", "lsp", "khusus"];
      cats.forEach((c) => {
        const card = document.getElementById(`cat-card-${c}`);
        const radio = document.getElementById(`cat-radio-${c}`);
        if (c === cat) {
          card?.classList.remove("border-slate-200", "bg-white");
          card?.classList.add(
            "border-blue-600",
            "bg-blue-50/40",
            "ring-1",
            "ring-blue-600/30",
          );
          radio?.classList.remove(
            "border-slate-300",
            "bg-white",
            "text-transparent",
          );
          radio?.classList.add("border-blue-600", "bg-blue-600", "text-white");
        } else {
          card?.classList.remove(
            "border-blue-600",
            "bg-blue-50/40",
            "ring-1",
            "ring-blue-600/30",
          );
          card?.classList.add("border-slate-200", "bg-white");
          radio?.classList.remove(
            "border-blue-600",
            "bg-blue-600",
            "text-white",
          );
          radio?.classList.add(
            "border-slate-300",
            "bg-white",
            "text-transparent",
          );
        }
      });
    }

    function setVisibility(v: string) {
      if (visibilityInput) visibilityInput.value = v;
      const cardPub = document.getElementById("agenda-vis-card-public");
      const cardGuru = document.getElementById("agenda-vis-card-guru");
      const radPub = document.getElementById("agenda-radio-public");
      const radGuru = document.getElementById("agenda-radio-guru");
      const boxLead = document.getElementById("box-lead-days");

      if (v === "public") {
        boxLead?.classList.remove("hidden");
        cardPub?.classList.remove("border-slate-200", "bg-white");
        cardPub?.classList.add(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        radPub?.classList.remove(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );
        radPub?.classList.add("border-blue-600", "bg-blue-600", "text-white");

        cardGuru?.classList.remove(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        cardGuru?.classList.add("border-slate-200", "bg-white");
        radGuru?.classList.remove(
          "border-blue-600",
          "bg-blue-600",
          "text-white",
        );
        radGuru?.classList.add(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );
      } else {
        boxLead?.classList.add("hidden");
        cardGuru?.classList.remove("border-slate-200", "bg-white");
        cardGuru?.classList.add(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        radGuru?.classList.remove(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );
        radGuru?.classList.add("border-blue-600", "bg-blue-600", "text-white");

        cardPub?.classList.remove(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        cardPub?.classList.add("border-slate-200", "bg-white");
        radPub?.classList.remove(
          "border-blue-600",
          "bg-blue-600",
          "text-white",
        );
        radPub?.classList.add(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );
      }
    }

    function setLeadDays(days: number) {
      if (leadDaysInput) leadDaysInput.value = String(days);
      document.querySelectorAll(".btn-lead-day").forEach((btn) => {
        const d = parseInt((btn as HTMLElement).dataset.days || "0", 10);
        if (d === days) {
          btn.className =
            "btn-lead-day py-1.5 px-2.5 rounded-lg border border-blue-600 bg-blue-50 text-blue-800 text-xs font-semibold text-center transition-colors flex flex-col items-center gap-0.5 cursor-pointer";
        } else {
          btn.className =
            "btn-lead-day py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-slate-300 text-xs font-medium text-center transition-colors flex flex-col items-center gap-0.5 cursor-pointer";
        }
      });
    }

    function setDurationMode(mode: string) {
      if (durationModeInput) durationModeInput.value = mode;
      const cardSingle = document.getElementById("mode-card-single");
      const cardRange = document.getElementById("mode-card-range");
      const radSingle = document.getElementById("mode-radio-single");
      const radRange = document.getElementById("mode-radio-range");
      const boxSingle = document.getElementById("box-single-date");
      const boxRange = document.getElementById("box-range-date");

      if (mode === "single") {
        cardSingle?.classList.remove("border-slate-200", "bg-white");
        cardSingle?.classList.add(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        radSingle?.classList.remove(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );
        radSingle?.classList.add(
          "border-blue-600",
          "bg-blue-600",
          "text-white",
        );

        cardRange?.classList.remove(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        cardRange?.classList.add("border-slate-200", "bg-white");
        radRange?.classList.remove(
          "border-blue-600",
          "bg-blue-600",
          "text-white",
        );
        radRange?.classList.add(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );

        boxSingle?.classList.remove("hidden");
        boxRange?.classList.add("hidden");
      } else {
        cardRange?.classList.remove("border-slate-200", "bg-white");
        cardRange?.classList.add(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        radRange?.classList.remove(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );
        radRange?.classList.add("border-blue-600", "bg-blue-600", "text-white");

        cardSingle?.classList.remove(
          "border-blue-600",
          "bg-blue-50/40",
          "ring-1",
          "ring-blue-600/30",
        );
        cardSingle?.classList.add("border-slate-200", "bg-white");
        radSingle?.classList.remove(
          "border-blue-600",
          "bg-blue-600",
          "text-white",
        );
        radSingle?.classList.add(
          "border-slate-300",
          "bg-white",
          "text-transparent",
        );

        boxSingle?.classList.add("hidden");
        boxRange?.classList.remove("hidden");
      }
    }

    // Step Nav Buttons & Indicators
    btnAgendaNext?.addEventListener("click", () => {
      if (validateStep(currentStep)) {
        updateStepUI(currentStep + 1);
      }
    });

    btnAgendaPrev?.addEventListener("click", () => {
      if (currentStep > 1) {
        if (formError) formError.classList.add("hidden");
        updateStepUI(currentStep - 1);
      }
    });

    document.querySelectorAll(".agenda-step-indicator").forEach((ind) => {
      ind.addEventListener("click", () => {
        const target = parseInt((ind as HTMLElement).dataset.step || "1", 10);
        if (target === currentStep) return;
        if (target > currentStep) {
          for (let s = currentStep; s < target; s++) {
            if (!validateStep(s)) return;
          }
        }
        if (formError) formError.classList.add("hidden");
        updateStepUI(target);
      });
    });

    // Wire Card Click Selections
    ["kbm", "rapat", "lsp", "khusus"].forEach((cat) => {
      document
        .getElementById(`cat-card-${cat}`)
        ?.addEventListener("click", () => setCategory(cat));
    });

    document
      .getElementById("agenda-vis-card-public")
      ?.addEventListener("click", () => setVisibility("public"));
    document
      .getElementById("agenda-vis-card-guru")
      ?.addEventListener("click", () => setVisibility("guru"));

    document
      .getElementById("mode-card-single")
      ?.addEventListener("click", () => setDurationMode("single"));
    document
      .getElementById("mode-card-range")
      ?.addEventListener("click", () => setDurationMode("range"));

    document.querySelectorAll(".btn-lead-day").forEach((btn) => {
      btn.addEventListener("click", () => {
        const d = parseInt((btn as HTMLElement).dataset.days || "0", 10);
        setLeadDays(d);
      });
    });

    // Modal Detail Control
    function openDetailModal(item: any) {
      selectedDetailItem = item;
      const catBadge = document.getElementById("detail-category-badge");
      const visBadge = document.getElementById("detail-vis-badge");
      const rangeBadge = document.getElementById("detail-range-badge");
      const title = document.getElementById("detail-agenda-title");
      const date = document.getElementById("detail-agenda-date");
      const time = document.getElementById("detail-agenda-time");
      const room = document.getElementById("detail-agenda-room");
      const cls = document.getElementById("detail-agenda-class");
      const inst = document.getElementById("detail-agenda-instructor");

      if (catBadge) {
        const catMap: Record<string, { label: string; cls: string }> = {
          kbm: {
            label: "KBM Reguler",
            cls: "text-teal-700",
          },
          rapat: {
            label: "Rapat & Staf",
            cls: "text-rose-700",
          },
          lsp: {
            label: "UKK / LSP",
            cls: "text-purple-700",
          },
          khusus: {
            label: "Agenda Khusus",
            cls: "text-amber-700",
          },
        };
        const c = catMap[item.category] || catMap.kbm;
        catBadge.textContent = c.label;
        catBadge.className = `text-xs font-bold ${c.cls}`;
      }

      if (visBadge) {
        const isGuru = item.visibility === "guru";
        visBadge.textContent = isGuru ? "Khusus Guru" : "Publik";
        visBadge.className = isGuru
          ? "text-xs font-bold text-amber-700"
          : "text-xs font-bold text-blue-700";
      }

      if (rangeBadge) {
        const isMultiDay =
          item.startDate && item.endDate && item.startDate !== item.endDate;
        if (isMultiDay) {
          rangeBadge.classList.remove("hidden");
        } else {
          rangeBadge.classList.add("hidden");
        }
      }

      if (title) title.textContent = item.title || "-";
      if (date) {
        if (item.startDate && item.endDate && item.startDate !== item.endDate) {
          date.textContent = `${item.startDate} s/d ${item.endDate}`;
        } else {
          date.textContent = item.date || item.startDate || "-";
        }
      }
      if (time)
        time.textContent = `${item.timeStart || "08:00"} - ${item.timeEnd || "09:30"} WIB`;
      if (room) room.textContent = item.room || "Ruang KBM";
      if (cls) cls.textContent = item.classTarget || "Semua Kelas";
      if (inst) inst.textContent = item.instructor || "Guru Pengampu";

      const leadEl = document.getElementById("detail-agenda-lead");
      const leadRow = document.getElementById("detail-lead-row");
      if (leadEl && leadRow) {
        if (item.visibility === "guru") {
          leadRow.classList.add("hidden");
        } else {
          leadRow.classList.remove("hidden");
          const ld = Number(item.notifyLeadDays ?? 0);
          leadEl.textContent =
            ld === 0 ? "Langsung Tampil" : `Mulai H-${ld} Pelaksanaan`;
        }
      }

      if (detailModal) {
        detailModal.classList.remove("hidden");
        detailModal.classList.add("flex");
      }
    }

    function closeDetailModal() {
      if (detailModal) {
        detailModal.classList.add("hidden");
        detailModal.classList.remove("flex");
      }
    }

    document
      .getElementById("btn-close-detail-modal")
      ?.addEventListener("click", closeDetailModal);
    document
      .getElementById("btn-detail-close-action")
      ?.addEventListener("click", closeDetailModal);

    document
      .getElementById("btn-detail-edit")
      ?.addEventListener("click", () => {
        if (selectedDetailItem) {
          closeDetailModal();
          openEditModal(selectedDetailItem);
        }
      });

    document
      .getElementById("btn-detail-delete")
      ?.addEventListener("click", () => {
        if (
          selectedDetailItem &&
          confirm(`Hapus rencana agenda "${selectedDetailItem.title}"?`)
        ) {
          closeDetailModal();
          deleteScheduleItem(selectedDetailItem.id);
        }
      });

    // Modal Agenda Control
    function openAddModalWithDate(specificDate?: string) {
      if (modalTitle) modalTitle.textContent = "Perencanaan Agenda Baru";
      if (agendaForm) agendaForm.reset();
      if (idInput) idInput.value = "";

      const targetDate = specificDate || toDateString(selectedDateForBox);
      if (dateInput) dateInput.value = targetDate;
      if (startDateInput) startDateInput.value = targetDate;
      if (endDateInput) endDateInput.value = targetDate;

      setCategory("kbm");
      setVisibility("public");
      setLeadDays(0);
      setDurationMode("single");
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

    function openEditModal(item: any) {
      if (modalTitle) modalTitle.textContent = "Edit Rencana Agenda";
      if (idInput) idInput.value = item.id || "";
      if (titleInput) titleInput.value = item.title || "";
      if (timeStartInput) timeStartInput.value = item.timeStart || "08:00";
      if (timeEndInput) timeEndInput.value = item.timeEnd || "09:30";
      if (roomInput) roomInput.value = item.room || "";
      if (classInput) classInput.value = item.classTarget || "";
      if (instInput) instInput.value = item.instructor || "";

      setCategory(item.category || "kbm");
      setVisibility(item.visibility === "guru" ? "guru" : "public");
      setLeadDays(Number(item.notifyLeadDays ?? 0));

      if (item.startDate && item.endDate && item.startDate !== item.endDate) {
        setDurationMode("range");
        if (startDateInput) startDateInput.value = item.startDate;
        if (endDateInput) endDateInput.value = item.endDate;
        if (dateInput) dateInput.value = item.startDate;
      } else {
        setDurationMode("single");
        const fallbackDate =
          item.date || item.startDate || toDateString(viewingDate);
        if (dateInput) dateInput.value = fallbackDate;
        if (startDateInput) startDateInput.value = fallbackDate;
        if (endDateInput) endDateInput.value = fallbackDate;
      }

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

    btnOpenModal?.addEventListener("click", () => openAddModalWithDate());
    btnCloseModal?.addEventListener("click", closeModal);

    // Save Form
    agendaForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (currentStep < 4) {
        if (validateStep(currentStep)) {
          updateStepUI(currentStep + 1);
        }
        return;
      }
      if (!validateStep(1) || !validateStep(3)) {
        return;
      }
      if (formError) formError.classList.add("hidden");

      const submitBtn = btnSubmitAgendaFinal as HTMLButtonElement | null;
      if (submitBtn?.disabled) return;
      const origBtnHtml = submitBtn?.innerHTML || "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span>Menyimpan...</span>';
      }

      const isRange = durationModeInput?.value === "range";
      const startDateStr = isRange
        ? startDateInput?.value || toDateString(viewingDate)
        : dateInput?.value || toDateString(viewingDate);
      const endDateStr = isRange
        ? endDateInput?.value || startDateStr
        : startDateStr;
      const dateParts = startDateStr.split("-");
      const chosenDate =
        dateParts.length === 3
          ? new Date(
              parseInt(dateParts[0], 10),
              parseInt(dateParts[1], 10) - 1,
              parseInt(dateParts[2], 10),
            )
          : new Date(startDateStr + "T00:00:00");
      const dayName =
        ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"][
          chosenDate.getDay()
        ] || "Senin";

      const payload = {
        id: idInput?.value || undefined,
        title: titleInput?.value?.trim() || "",
        category: categoryInput?.value || "kbm",
        day: dayName,
        date: startDateStr,
        startDate: startDateStr,
        endDate: endDateStr,
        visibility: visibilityInput?.value === "guru" ? "guru" : "public",
        notifyLeadDays: Number(leadDaysInput?.value || 0),
        timeStart: timeStartInput?.value || "08:00",
        timeEnd: timeEndInput?.value || "09:30",
        room: roomInput?.value?.trim() || "Ruang KBM",
        classTarget: classInput?.value?.trim() || "Semua Kelas",
        instructor: instInput?.value?.trim() || "Guru Pengampu",
      };

      try {
        const res = await fetch("/api/schedules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await res.json();
        if (!res.ok) {
          if (formError) {
            formError.textContent = result.message || "Gagal menyimpan agenda";
            formError.classList.remove("hidden");
          }
          return;
        }
        closeModal();
        const parts = startDateStr.split("-");
        if (parts.length === 3) {
          selectedDateForBox = new Date(
            parseInt(parts[0], 10),
            parseInt(parts[1], 10) - 1,
            parseInt(parts[2], 10),
          );
          viewingDate = new Date(selectedDateForBox);
          miniCalYear = selectedDateForBox.getFullYear();
          miniCalMonth = selectedDateForBox.getMonth();
        }
        await loadSchedules();
      } catch (err: any) {
        if (formError) {
          formError.textContent = err.message || "Terjadi kesalahan sistem";
          formError.classList.remove("hidden");
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = origBtnHtml;
        }
      }
    });

    async function deleteScheduleItem(id: string) {
      try {
        const res = await fetch(`/api/schedules?id=${id}`, {
          method: "DELETE",
        });
        if (res.ok) {
          await loadSchedules();
        }
      } catch (e) {
        console.error("Gagal menghapus agenda:", e);
      }
    }

    // Week navigation controls
    document.getElementById("btn-prev-week")?.addEventListener("click", () => {
      viewingDate.setDate(viewingDate.getDate() - 7);
      renderWeekView();
    });

    document.getElementById("btn-next-week")?.addEventListener("click", () => {
      viewingDate.setDate(viewingDate.getDate() + 7);
      renderWeekView();
    });

    document.getElementById("btn-today-week")?.addEventListener("click", () => {
      viewingDate = new Date();
      selectedDateForBox = new Date();
      miniCalYear = viewingDate.getFullYear();
      miniCalMonth = viewingDate.getMonth();
      renderWeekView();
      renderMiniCalendar();
      renderUpcoming();
    });

    // Month navigation controls
    document.getElementById("btn-prev-month")?.addEventListener("click", () => {
      miniCalMonth--;
      if (miniCalMonth < 0) {
        miniCalMonth = 11;
        miniCalYear--;
      }
      renderMiniCalendar();
    });

    document.getElementById("btn-next-month")?.addEventListener("click", () => {
      miniCalMonth++;
      if (miniCalMonth > 11) {
        miniCalMonth = 0;
        miniCalYear++;
      }
      renderMiniCalendar();
    });

    // Horizontal Category Tab Filters
    const catTabButtons = document.querySelectorAll(".cat-tab-btn");
    catTabButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const cat = (btn as HTMLElement).dataset.cat;
        if (!cat) return;

        catTabButtons.forEach((b) => {
          b.className =
            "cat-tab-btn shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium transition-colors bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 border border-slate-200/60 cursor-pointer flex items-center gap-1.5 active:scale-95";
        });

        if (cat === "all") {
          activeCategories.clear();
          activeCategories.add("kbm");
          activeCategories.add("rapat");
          activeCategories.add("lsp");
          activeCategories.add("khusus");
          btn.className =
            "cat-tab-btn shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-semibold transition-colors bg-slate-900 text-white shadow-2xs cursor-pointer active:scale-95";
        } else {
          activeCategories.clear();
          activeCategories.add(cat);
          btn.className =
            "cat-tab-btn shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-semibold transition-colors bg-blue-600 text-white shadow-2xs cursor-pointer flex items-center gap-1.5 active:scale-95";
        }

        renderWeekView();
      });
    });

    // Realtime Listener
    window.addEventListener("attendance-updated", loadSchedules);

    // Dynamic Autocomplete Guru Pengampu dari Data Terdaftar
    fetch("/api/students")
      .then((r) => r.json())
      .then((civitasList) => {
        const instDatalist = document.getElementById("datalist-instructors");
        if (!instDatalist || !Array.isArray(civitasList)) return;
        const teachers = civitasList.filter(
          (c: any) => c.role === "guru" || c.role === "admin",
        );
        const teacherOptions = teachers
          .map((t: any) => `<option value="${escapeHolidayHtml(t.name)}">`)
          .join("");
        instDatalist.innerHTML = teacherOptions + instDatalist.innerHTML;
      })
      .catch(() => {});

    // Mobile Sidebar Toggle (Kalender & Filter Kategori)
    const btnToggleSidebarMobile = document.getElementById(
      "btn-toggle-sidebar-mobile",
    );
    const sidebarCollapsibleWrapper = document.getElementById(
      "sidebar-collapsible-wrapper",
    );
    const labelToggleSidebar = document.getElementById("label-toggle-sidebar");
    const iconToggleSidebar = document.getElementById("icon-toggle-sidebar");

    if (btnToggleSidebarMobile && sidebarCollapsibleWrapper) {
      btnToggleSidebarMobile.addEventListener("click", () => {
        const isHidden = sidebarCollapsibleWrapper.classList.contains("hidden");
        if (isHidden) {
          sidebarCollapsibleWrapper.classList.remove("hidden");
          if (labelToggleSidebar) labelToggleSidebar.textContent = "Tutup";
          if (iconToggleSidebar) iconToggleSidebar.classList.add("rotate-180");
        } else {
          sidebarCollapsibleWrapper.classList.add("hidden");
          if (labelToggleSidebar) labelToggleSidebar.textContent = "Tampilkan";
          if (iconToggleSidebar)
            iconToggleSidebar.classList.remove("rotate-180");
        }
      });
    }

    // === KELOLA HARI LIBUR SEKOLAH ===
    const holidayListContainer = document.getElementById(
      "holiday-list-container",
    );
    const holidayCountBadge = document.getElementById("holiday-count-badge");
    const formAddHoliday = document.getElementById(
      "form-add-holiday",
    ) as HTMLFormElement | null;
    const holidayEditIdInput = document.getElementById(
      "holiday-edit-id",
    ) as HTMLInputElement | null;
    const holidayStartInput = document.getElementById(
      "holiday-start-date",
    ) as HTMLInputElement | null;
    const holidayEndInput = document.getElementById(
      "holiday-end-date",
    ) as HTMLInputElement | null;
    const holidayLabelInput = document.getElementById(
      "holiday-label-input",
    ) as HTMLInputElement | null;
    const btnSaveHoliday = document.getElementById(
      "btn-save-holiday",
    ) as HTMLButtonElement | null;
    const btnCancelHolidayEdit = document.getElementById(
      "btn-cancel-holiday-edit",
    ) as HTMLButtonElement | null;

    function resetHolidayForm() {
      formAddHoliday?.reset();
      if (holidayEditIdInput) holidayEditIdInput.value = "";
      if (btnSaveHoliday) {
        btnSaveHoliday.innerHTML =
          '<span class="material-symbols-outlined text-sm">add</span><span>Tambah</span>';
      }
      btnCancelHolidayEdit?.classList.add("hidden");
    }

    if (btnCancelHolidayEdit) {
      btnCancelHolidayEdit.addEventListener("click", resetHolidayForm);
    }

    function formatShortDate(dateStr: string): string {
      try {
        return new Date(dateStr + "T12:00:00+07:00").toLocaleDateString(
          "id-ID",
          {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Jakarta",
          },
        );
      } catch {
        return dateStr;
      }
    }

    function escapeHolidayHtml(str: string): string {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function getCategoryBadgeHtml(cat: string): string {
      if (cat === "nasional")
        return '<span class="text-[11px] font-semibold text-blue-700">Nasional</span>';
      if (cat === "cuti_bersama")
        return '<span class="text-[11px] font-semibold text-amber-700">Cuti Bersama</span>';
      return '<span class="text-[11px] font-semibold text-slate-600">Sekolah</span>';
    }

    let lastHolidayLoadAt = 0;
    async function loadHolidays() {
      if (!holidayListContainer) return;
      lastHolidayLoadAt = Date.now();
      try {
        const res = await fetch("/api/holidays", { cache: "no-store" });
        const data = await res.json();
        const holidays = Array.isArray(data.holidays) ? data.holidays : [];
        cachedHolidays = holidays;
        renderWeekView();
        renderMiniCalendar();
        renderUpcoming();
        const activeCount = holidays.filter(
          (h: any) => h.isActive !== false,
        ).length;
        if (holidayCountBadge) {
          holidayCountBadge.textContent = `${activeCount} Aktif`;
        }
        if (holidays.length === 0) {
          holidayListContainer.innerHTML =
            '<div class="p-4 text-center text-xs text-slate-400">Belum ada hari libur tambahan. Hari Minggu otomatis libur.</div>';
          return;
        }
        holidayListContainer.innerHTML = holidays
          .map((h: any) => {
            const isActive = h.isActive !== false;
            const rangeText =
              h.startDate === h.endDate
                ? formatShortDate(h.startDate)
                : `${formatShortDate(h.startDate)} – ${formatShortDate(h.endDate)}`;
            return `
              <div class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 ${isActive ? "bg-white hover:bg-slate-50/70" : "bg-slate-50/80 opacity-65"} transition-colors">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-semibold ${isActive ? "text-slate-900" : "text-slate-500 line-through"} truncate">${escapeHolidayHtml(h.label)}</span>
                    ${getCategoryBadgeHtml(h.category)}
                    <span class="text-[10px] font-bold ${isActive ? "text-emerald-700" : "text-slate-500"}">${isActive ? "Aktif" : "Nonaktif"}</span>
                  </div>
                  <div class="text-[11px] font-mono text-slate-500 mt-0.5">${escapeHolidayHtml(rangeText)}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0" data-holiday-actions="${escapeHolidayHtml(h.id)}">
                  ${document.getElementById("btn-open-import-holidays")?.classList.contains("hidden") ? "" : `
                  <button
                    type="button"
                    data-holiday-id="${escapeHolidayHtml(h.id)}"
                    data-next-active="${isActive ? "0" : "1"}"
                    title="${isActive ? "Klik jika sekolah tetap masuk pada tanggal ini" : "Klik untuk mengaktifkan kembali hari libur ini"}"
                    class="btn-toggle-holiday px-2.5 py-1 rounded-lg text-xs font-medium ${isActive ? "text-amber-700 bg-amber-50 hover:bg-amber-100" : "text-emerald-700 bg-emerald-50 hover:bg-emerald-100"} transition-colors cursor-pointer"
                  >
                    ${isActive ? "Matikan" : "Aktifkan"}
                  </button>
                  <button
                    type="button"
                    data-holiday-id="${escapeHolidayHtml(h.id)}"
                    class="btn-edit-holiday px-2.5 py-1 rounded-lg text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    data-holiday-id="${escapeHolidayHtml(h.id)}"
                    class="btn-delete-holiday px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
                  >
                    Hapus
                  </button>
                  `}
                </div>
              </div>
            `;
          })
          .join("");
      } catch {
        holidayListContainer.innerHTML =
          '<div class="p-4 text-center text-xs text-rose-500">Gagal memuat daftar hari libur.</div>';
      }
    }

    if (formAddHoliday) {
      formAddHoliday.addEventListener("submit", async (e) => {
        e.preventDefault();
        const editId = holidayEditIdInput?.value?.trim() || "";
        const startDate = holidayStartInput?.value?.trim() || "";
        const endDate = holidayEndInput?.value?.trim() || startDate;
        const label = holidayLabelInput?.value?.trim() || "";
        if (!startDate || !label) return;
        if (endDate < startDate) {
          alert("Tanggal selesai libur tidak boleh lebih awal dari tanggal mulai.");
          return;
        }

        if (btnSaveHoliday) {
          btnSaveHoliday.disabled = true;
          btnSaveHoliday.textContent = "Menyimpan...";
        }
        try {
          const res = await fetch("/api/holidays", {
            method: editId ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              editId
                ? { id: editId, startDate, endDate, label }
                : { startDate, endDate, label, category: "sekolah" },
            ),
          });
          const data = await res.json();
          if (!res.ok) {
            (window as any).showToast?.(
              data.error || "Gagal menyimpan hari libur",
              "error",
            );
          } else {
            (window as any).showToast?.(
              editId ? "Hari libur diperbarui" : "Hari libur ditambahkan",
              "success",
            );
            resetHolidayForm();
            await loadHolidays();
            (window as any).reloadSchoolHolidays?.();
          }
        } catch {
          (window as any).showToast?.("Gagal menghubungi server", "error");
        } finally {
          if (btnSaveHoliday) {
            btnSaveHoliday.disabled = false;
            if (!holidayEditIdInput?.value) {
              btnSaveHoliday.innerHTML =
                '<span class="material-symbols-outlined text-sm">add</span><span>Tambah</span>';
            }
          }
        }
      });
    }

    if (holidayListContainer) {
      holidayListContainer.addEventListener("click", async (e) => {
        const targetEl = e.target as HTMLElement;
        const toggleBtn = targetEl?.closest(
          ".btn-toggle-holiday",
        ) as HTMLButtonElement | null;
        if (toggleBtn) {
          const id = toggleBtn.dataset.holidayId;
          const nextActive = toggleBtn.dataset.nextActive === "1";
          if (!id) return;
          toggleBtn.disabled = true;
          try {
            const res = await fetch("/api/holidays", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id, isActive: nextActive }),
            });
            if (res.ok) {
              (window as any).showToast?.(
                nextActive
                  ? "Hari libur diaktifkan"
                  : "Hari libur dinonaktifkan",
                "info",
              );
              await loadHolidays();
              (window as any).reloadSchoolHolidays?.();
            } else {
              (window as any).showToast?.(
                "Gagal mengubah status libur",
                "error",
              );
              toggleBtn.disabled = false;
            }
          } catch {
            (window as any).showToast?.("Gagal menghubungi server", "error");
            toggleBtn.disabled = false;
          }
          return;
        }

        const editBtn = targetEl?.closest(
          ".btn-edit-holiday",
        ) as HTMLButtonElement | null;
        if (editBtn) {
          const id = editBtn.dataset.holidayId;
          const item = cachedHolidays.find((h) => h.id === id);
          if (!item) return;
          if (holidayEditIdInput) holidayEditIdInput.value = item.id;
          if (holidayStartInput) holidayStartInput.value = item.startDate;
          if (holidayEndInput) holidayEndInput.value = item.endDate;
          if (holidayLabelInput) holidayLabelInput.value = item.label;
          if (btnSaveHoliday) btnSaveHoliday.textContent = "Simpan";
          btnCancelHolidayEdit?.classList.remove("hidden");
          holidayLabelInput?.focus();
          return;
        }

        const delBtn = targetEl?.closest(
          ".btn-delete-holiday",
        ) as HTMLButtonElement | null;
        if (!delBtn) return;
        const id = delBtn.dataset.holidayId;
        if (!id) return;

        delBtn.disabled = true;
        delBtn.textContent = "...";
        try {
          const res = await fetch(
            `/api/holidays?id=${encodeURIComponent(id)}`,
            { method: "DELETE" },
          );
          if (res.ok) {
            (window as any).showToast?.("Hari libur dihapus", "info");
            await loadHolidays();
            (window as any).reloadSchoolHolidays?.();
          } else {
            (window as any).showToast?.("Gagal menghapus hari libur", "error");
            delBtn.disabled = false;
            delBtn.textContent = "Hapus";
          }
        } catch {
          (window as any).showToast?.("Gagal menghubungi server", "error");
          delBtn.disabled = false;
          delBtn.textContent = "Hapus";
        }
      });
    }

    // === MODAL IMPOR LIBUR NASIONAL ===
    const importModal = document.getElementById("import-holidays-modal");
    const btnOpenImport = document.getElementById("btn-open-import-holidays");
    const btnCloseImport = document.getElementById("btn-close-import-holidays");
    const btnCancelImport = document.getElementById(
      "btn-cancel-import-holidays",
    );
    const importYearInput = document.getElementById(
      "import-holiday-year",
    ) as HTMLInputElement | null;
    const btnFetchNational = document.getElementById(
      "btn-fetch-national-holidays",
    ) as HTMLButtonElement | null;
    const importToggleCuti = document.getElementById(
      "import-toggle-cuti",
    ) as HTMLInputElement | null;
    const importListEl = document.getElementById("import-holidays-list");
    const importSelectedCount = document.getElementById(
      "import-selected-count",
    );
    const btnConfirmImport = document.getElementById(
      "btn-confirm-import-holidays",
    ) as HTMLButtonElement | null;

    if (importYearInput) {
      importYearInput.value = String(new Date().getFullYear());
    }

    function updateImportSelectedCount() {
      if (!importListEl || !importSelectedCount) return;
      const checked = importListEl.querySelectorAll(
        ".import-row-check:checked",
      ).length;
      importSelectedCount.textContent = `${checked} dipilih`;
    }

    async function fetchNationalPreview() {
      if (!importListEl) return;
      const year = Number(importYearInput?.value) || new Date().getFullYear();
      importListEl.innerHTML =
        '<div class="p-6 text-center text-xs text-slate-400">Mengambil data kalender Indonesia...</div>';
      if (btnFetchNational) btnFetchNational.disabled = true;

      try {
        const res = await fetch(`/api/holidays/national?year=${year}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok || !Array.isArray(data.holidays)) {
          importListEl.innerHTML = `<div class="p-6 text-center text-xs text-rose-500">${escapeHolidayHtml(data.error || "Gagal memuat data libur nasional.")}</div>`;
          updateImportSelectedCount();
          return;
        }
        if (data.holidays.length === 0) {
          importListEl.innerHTML =
            '<div class="p-6 text-center text-xs text-slate-400">Tidak ada data libur untuk tahun ini.</div>';
          updateImportSelectedCount();
          return;
        }

        const includeCuti = Boolean(importToggleCuti?.checked);
        importListEl.innerHTML = data.holidays
          .map((item: any, idx: number) => {
            const isCuti = item.category === "cuti_bersama";
            const existingMatch = cachedHolidays.find(
              (h) =>
                h.startDate === item.date &&
                h.label.toLowerCase() === String(item.label || "").toLowerCase(),
            );
            const shouldCheck = existingMatch
              ? existingMatch.isActive !== false
              : !isCuti || includeCuti;
            const checkedAttr = shouldCheck ? "checked" : "";
            const existingBadge = existingMatch
              ? '<span class="text-[10px] font-bold text-emerald-700 shrink-0">Sudah Ada</span>'
              : "";
            return `
              <div class="import-holiday-row p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 bg-white hover:bg-slate-50/70" data-idx="${idx}" data-category="${escapeHolidayHtml(item.category)}">
                <div class="flex items-center gap-2.5 flex-1 min-w-0">
                  <input type="checkbox" class="import-row-check rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer" ${checkedAttr} />
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex items-center gap-1.5">
                      ${getCategoryBadgeHtml(item.category)}
                      ${existingBadge}
                      <input type="text" class="import-row-label w-full text-xs font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-blue-400 focus:outline-none" value="${escapeHolidayHtml(item.label)}" />
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                  <input type="date" class="import-row-start px-2 py-1 text-[11px] font-mono rounded-lg border border-slate-200 bg-white" value="${escapeHolidayHtml(item.date)}" />
                  <span class="text-slate-400 text-xs">–</span>
                  <input type="date" class="import-row-end px-2 py-1 text-[11px] font-mono rounded-lg border border-slate-200 bg-white" value="${escapeHolidayHtml(item.date)}" />
                </div>
              </div>
            `;
          })
          .join("");
        updateImportSelectedCount();
      } catch {
        importListEl.innerHTML =
          '<div class="p-6 text-center text-xs text-rose-500">Gagal menghubungi server.</div>';
      } finally {
        if (btnFetchNational) btnFetchNational.disabled = false;
      }
    }

    function openImportModal() {
      importModal?.classList.remove("hidden");
      importModal?.classList.add("flex");
      fetchNationalPreview();
    }

    function closeImportModal() {
      importModal?.classList.add("hidden");
      importModal?.classList.remove("flex");
    }

    btnOpenImport?.addEventListener("click", openImportModal);
    btnCloseImport?.addEventListener("click", closeImportModal);
    btnCancelImport?.addEventListener("click", closeImportModal);
    btnFetchNational?.addEventListener("click", fetchNationalPreview);
    importYearInput?.addEventListener("change", fetchNationalPreview);

    document.getElementById("btn-import-select-all")?.addEventListener("click", () => {
      importListEl?.querySelectorAll(".import-row-check").forEach((cb) => {
        (cb as HTMLInputElement).checked = true;
      });
      updateImportSelectedCount();
    });

    document.getElementById("btn-import-clear-all")?.addEventListener("click", () => {
      importListEl?.querySelectorAll(".import-row-check").forEach((cb) => {
        (cb as HTMLInputElement).checked = false;
      });
      updateImportSelectedCount();
    });

    importToggleCuti?.addEventListener("change", () => {
      if (!importListEl) return;
      const checked = importToggleCuti.checked;
      importListEl
        .querySelectorAll(
          '.import-holiday-row[data-category="cuti_bersama"] .import-row-check',
        )
        .forEach((cb) => {
          (cb as HTMLInputElement).checked = checked;
        });
      updateImportSelectedCount();
    });

    importListEl?.addEventListener("change", (e) => {
      if ((e.target as HTMLElement)?.classList.contains("import-row-check")) {
        updateImportSelectedCount();
      }
    });

    btnConfirmImport?.addEventListener("click", async () => {
      if (!importListEl) return;
      const selected: any[] = [];
      importListEl.querySelectorAll(".import-holiday-row").forEach((row) => {
        const cb = row.querySelector(
          ".import-row-check",
        ) as HTMLInputElement | null;
        if (!cb?.checked) return;
        const startDate =
          (
            row.querySelector(".import-row-start") as HTMLInputElement | null
          )?.value?.trim() || "";
        const endDate =
          (
            row.querySelector(".import-row-end") as HTMLInputElement | null
          )?.value?.trim() || startDate;
        const label =
          (
            row.querySelector(".import-row-label") as HTMLInputElement | null
          )?.value?.trim() || "";
        const category = (row as HTMLElement).dataset.category || "nasional";
        if (startDate && label) {
          selected.push({
            startDate,
            endDate,
            label,
            category,
            isActive: true,
          });
        }
      });

      if (selected.length === 0) {
        (window as any).showToast?.("Pilih minimal 1 hari libur", "warning");
        return;
      }

      if (btnConfirmImport) {
        btnConfirmImport.disabled = true;
        btnConfirmImport.textContent = "Menyimpan...";
      }
      try {
        const res = await fetch("/api/holidays", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ holidays: selected }),
        });
        const data = await res.json();
        if (res.ok) {
          (window as any).showToast?.(
            `${data.count || selected.length} hari libur berhasil disimpan`,
            "success",
          );
          closeImportModal();
          await loadHolidays();
          (window as any).reloadSchoolHolidays?.();
        } else {
          (window as any).showToast?.(
            data.error || "Gagal menyimpan impor libur",
            "error",
          );
        }
      } catch {
        (window as any).showToast?.("Gagal menghubungi server", "error");
      } finally {
        if (btnConfirmImport) {
          btnConfirmImport.disabled = false;
          btnConfirmImport.textContent = "Simpan Terpilih";
        }
      }
    });

    window.addEventListener("holidays-updated", () => {
      if (Date.now() - lastHolidayLoadAt < 400) return;
      loadHolidays();
    });

    // Initial Load
    loadSchedules();
    loadHolidays();
}
