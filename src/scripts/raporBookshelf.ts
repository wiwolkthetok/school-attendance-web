/**
 * @file src/scripts/raporBookshelf.ts
 * @description Interactive 3D Bookshelf & Smooth Book Opening Animation for Rapor Kedisiplinan
 * Zero external libraries, hardware-accelerated CSS 3D transforms, full mobile touch support.
 */

export interface AttendanceRecord {
  date: string;
  time?: string;
  type?: string;
  status?: string;
  note?: string;
  [key: string]: any;
}

export interface RaporData {
  civitas: any;
  logs: AttendanceRecord[];
  permissions: any[];
  points?: number;
  isGuru?: boolean;
}

interface BookDefinition {
  id: string;
  category: "hadir" | "terlambat" | "izin" | "alpa";
  spineTitle: string;
  spineSubtitle: string;
  badgeLabel: string;
  count: number;
  unit: string;
  heightClass: string;
  tiltDesktop: string;
  spineGradient: string;
  spineBorder: string;
  accentBg: string;
  textColor: string;
  icon: string;
  evaluationNote: string;
  logs: AttendanceRecord[];
}

function escapeHtml(str: any): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function dedupeLogsByDate(logs: AttendanceRecord[], preferMasuk = true): AttendanceRecord[] {
  const byDate = new Map<string, AttendanceRecord>();
  for (const log of logs) {
    const key = log.date || String(Math.random());
    const prev = byDate.get(key);
    if (!prev || (preferMasuk && prev.type === "pulang" && log.type !== "pulang")) {
      byDate.set(key, log);
    }
  }
  return Array.from(byDate.values());
}

export function partitionRaporLogs(civLogs: AttendanceRecord[], civPerms: any[]) {
  const logs = civLogs || [];
  const perms = civPerms || [];

  const hadirLogs = dedupeLogsByDate(logs.filter((l) => l.status === "Hadir" && l.type !== "pulang"));
  const terlambatLogs = dedupeLogsByDate(logs.filter((l) => l.status === "Terlambat" && l.type !== "pulang"));
  const izinLogs: AttendanceRecord[] =
    perms.length > 0
      ? perms.map((p) => ({
          date: p.startDate || p.date || "-",
          time: p.endDate ? `${p.startDate} s/d ${p.endDate}` : "-",
          type: "Izin",
          status: p.category || "Izin Sah",
          note: p.title || p.reason || "Surat Izin Resmi",
        }))
      : dedupeLogsByDate(logs.filter((l) => l.status === "Izin" || l.status === "Dispensasi" || l.status === "Sakit"));
  const alpaLogs = dedupeLogsByDate(logs.filter((l) => l.status === "Alpa" || l.status === "Bolos"));

  const totalEvaluated = hadirLogs.length + terlambatLogs.length + alpaLogs.length;
  const ratio = totalEvaluated > 0 ? Math.round((hadirLogs.length / totalEvaluated) * 100) : 100;

  return { hadirLogs, terlambatLogs, izinLogs, alpaLogs, ratio };
}

export function buildHadirEvaluationNote(hadirCount: number, ratio: number): string {
  if (hadirCount === 0) {
    return "Belum ada rekam kehadiran masuk tepat waktu untuk semester berjalan.";
  }
  if (ratio >= 85) {
    return "Tingkat kehadiran siswa memenuhi standar minimal KBM (≥ 85%) dengan rekam kehadiran tepat waktu.";
  }
  return `Tercatat ${hadirCount} hari hadir tepat waktu (${ratio}%). Rasio kehadiran masih di bawah standar minimal KBM (≥ 85%).`;
}

export function renderRaporBookshelf(data: RaporData): void {
  const container = document.getElementById("rapor-stats-container");
  if (!container) return;

  const { civitas, logs, permissions, points = 100, isGuru } = data;
  const isStaffRole = Boolean(isGuru || civitas?.role === "guru" || civitas?.role === "admin");
  const idLabel = civitas?.role === "admin" ? "NIP Admin" : isStaffRole ? "NUPTK" : "NISN";
  const { hadirLogs, terlambatLogs, izinLogs, alpaLogs, ratio } = partitionRaporLogs(logs || [], permissions || []);
  
  // Predikat Kedisiplinan
  let predikat = "A (Sangat Disiplin)";
  let predikatBadge = "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (points < 60 || ratio < 75) {
    predikat = "C (Perlu Pembinaan)";
    predikatBadge = "bg-rose-50 text-rose-700 border-rose-200";
  } else if (points < 85 || ratio < 85) {
    predikat = "B (Cukup Baik)";
    predikatBadge = "bg-amber-50 text-amber-700 border-amber-200";
  }

  // Definisi 4 Buku Berkarakter Fisik
  const books: BookDefinition[] = [
    {
      id: "book-hadir",
      category: "hadir",
      spineTitle: "KEHADIRAN TEPAT",
      spineSubtitle: "Presensi Masuk KBM",
      badgeLabel: "TEPAT WAKTU",
      count: hadirLogs.length,
      unit: "Hari",
      heightClass: "h-56 sm:h-64",
      tiltDesktop: "-rotate-2",
      spineGradient: "from-emerald-700 via-emerald-800 to-emerald-950",
      spineBorder: "border-emerald-500/40 shadow-emerald-900/30",
      accentBg: "bg-emerald-500",
      textColor: "text-emerald-100",
      icon: "verified",
      evaluationNote: buildHadirEvaluationNote(hadirLogs.length, ratio),
      logs: hadirLogs,
    },
    {
      id: "book-terlambat",
      category: "terlambat",
      spineTitle: "KETERLAMBATAN",
      spineSubtitle: "Evaluasi Jam Tiba",
      badgeLabel: "TERLAMBAT",
      count: terlambatLogs.length,
      unit: "Kali",
      heightClass: "h-52 sm:h-60",
      tiltDesktop: "rotate-0",
      spineGradient: "from-amber-600 via-amber-700 to-amber-950",
      spineBorder: "border-amber-400/40 shadow-amber-900/30",
      accentBg: "bg-amber-500",
      textColor: "text-amber-100",
      icon: "schedule",
      evaluationNote: terlambatLogs.length === 0 
        ? "Sempurna! Tidak ada rekam keterlambatan hadir selama semester berjalan."
        : `Terdapat ${terlambatLogs.length} kali keterlambatan hadir melewati batas jam gerbang. Perlu pembiasaan disiplin waktu pagi.`,
      logs: terlambatLogs,
    },
    {
      id: "book-izin",
      category: "izin",
      spineTitle: "IZIN & DISPENSASI",
      spineSubtitle: "Arsip Surat Sah",
      badgeLabel: "DISPENSASI",
      count: izinLogs.length,
      unit: "Berkas",
      heightClass: "h-54 sm:h-62",
      tiltDesktop: "rotate-2",
      spineGradient: "from-indigo-700 via-indigo-800 to-indigo-950",
      spineBorder: "border-indigo-400/40 shadow-indigo-900/30",
      accentBg: "bg-indigo-500",
      textColor: "text-indigo-100",
      icon: "description",
      evaluationNote: izinLogs.length === 0
        ? "Tidak ada permohonan izin atau dispensasi tercatat pada periode ini."
        : `Tercatat ${izinLogs.length} surat permohonan izin/dispensasi resmi yang telah diverifikasi pihak sekolah.`,
      logs: izinLogs,
    },
    {
      id: "book-alpa",
      category: "alpa",
      spineTitle: "ALPA & BOLOS",
      spineSubtitle: "Alpa & Sanksi",
      badgeLabel: "POIN DISIPLIN",
      count: alpaLogs.length,
      unit: "Alpa",
      heightClass: "h-50 sm:h-58",
      tiltDesktop: "rotate-3",
      spineGradient: "from-rose-800 via-rose-900 to-slate-950",
      spineBorder: "border-rose-400/40 shadow-rose-900/30",
      accentBg: "bg-rose-500",
      textColor: "text-rose-100",
      icon: "gavel",
      evaluationNote: alpaLogs.length === 0
        ? `Nihil Alpa/Bolos. Sisa poin disiplin siswa tetap terjaga pada skor ${points}/100 poin.`
        : `Tercatat ${alpaLogs.length} kali ketidakhadiran tanpa keterangan resmi. Sisa poin disiplin saat ini: ${points}/100.`,
      logs: alpaLogs,
    },
  ];

  // Susun Template HTML Bookshelf 2 Kolom (Desktop) & Swipe Carousel (Mobile)
  container.innerHTML = `
    <div class="col-span-full">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        
        <!-- KOLOM KIRI: OVERVIEW IDENTITAS & STATS POKOK -->
        <div class="lg:col-span-5 space-y-4">
          <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3.5 shadow-2xs">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                Portofolio Kedisiplinan
              </span>
              <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${predikatBadge}">
                ${predikat}
              </span>
            </div>

            <div class="flex items-center gap-3">
              <!-- Radial Mini Progress Ring Kehadiran -->
              <div class="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <svg class="w-14 h-14 transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    class="text-slate-200"
                    stroke-width="3.5"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    class="text-blue-600 transition-all duration-1000 ease-out"
                    stroke-dasharray="${ratio}, 100"
                    stroke-width="3.5"
                    stroke-linecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <span class="absolute font-mono text-xs font-black text-slate-800">${ratio}%</span>
              </div>
              <div class="min-w-0">
                <h4 class="font-bold text-sm text-slate-900 truncate">${escapeHtml(civitas?.name || "Siswa")}</h4>
                <p class="text-xs text-slate-500 font-medium">${escapeHtml(civitas?.className || "Kelas")} • ${idLabel}: ${escapeHtml(civitas?.identifier || civitas?.id || "-")}</p>
                <p class="text-[11px] font-mono font-semibold ${isStaffRole || points >= 85 ? "text-emerald-600" : points >= 60 ? "text-amber-600" : "text-rose-600"} mt-0.5">${isStaffRole ? "Rekam Kehadiran Aktif" : `Sisa Poin: ${points}/100 Poin`}</p>
              </div>
            </div>

            <!-- Panduan Interaksi Ringkas -->
            <div class="pt-2 border-t border-slate-200/60 flex items-center gap-2 text-[11px] text-slate-500">
              <span class="material-symbols-outlined text-sm text-amber-500 animate-bounce">touch_app</span>
              <span>Ketuk/pilih salah satu <strong>buku di rak</strong> untuk membuka lembar catatan fisik.</span>
            </div>
          </div>
        </div>

        <!-- KOLOM KANAN: RAK BUKU FISIK INTERAKTIF (BOOKSHELF) -->
        <div class="lg:col-span-7 relative">
          <!-- Area Rak Buku Berdiri -->
          <div class="relative pt-6 pb-3">
            <!-- Background Bayangan Lemari / Rak -->
            <div class="absolute inset-x-2 bottom-3 h-28 bg-gradient-to-t from-slate-200/60 to-transparent rounded-b-xl pointer-events-none -z-10"></div>

            <!-- Deretan Jilid Buku Berdiri -->
            <div 
              id="rapor-books-shelf"
              class="flex items-end justify-center gap-2.5 sm:gap-4 overflow-x-auto pb-2 pt-4 px-2 select-none scrollbar-none snap-x"
            >
              ${books
                .map(
                  (b, idx) => `
                <button
                  type="button"
                  data-book-index="${idx}"
                  class="rapor-book-spine group relative flex flex-col justify-between w-14 sm:w-18 ${b.heightClass} ${b.tiltDesktop} rounded-t-lg bg-gradient-to-b ${b.spineGradient} border-t-2 border-x border-b-0 ${b.spineBorder} text-white shadow-lg cursor-pointer transform-gpu transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-4 hover:shadow-2xl hover:scale-105 active:scale-95 shrink-0 focus:outline-none"
                  title="Klik untuk membuka lembar ${b.spineTitle}"
                >
                  <!-- Jahitan / Garis Foil Emas Atas -->
                  <div class="pt-2 px-1 text-center border-b border-white/20">
                    <span class="material-symbols-outlined text-xs sm:text-sm text-amber-300 opacity-90 group-hover:scale-110 transition-transform">
                      ${b.icon}
                    </span>
                    <span class="block text-[8px] sm:text-[9px] font-mono font-bold text-amber-300 tracking-tighter truncate mt-0.5">
                      ${b.count} ${b.unit}
                    </span>
                  </div>

                  <!-- Judul Jilid Punggung Buku (Teks Vertikal Elegan) -->
                  <div class="flex-1 flex items-center justify-center py-2 px-1 overflow-hidden">
                    <span class="text-[9px] sm:text-[10.5px] font-black tracking-widest uppercase writing-vertical-lr rotate-180 text-white/90 group-hover:text-amber-200 transition-colors drop-shadow-xs">
                      ${b.spineTitle}
                    </span>
                  </div>

                  <!-- Aksen Jahitan Bawah & Tombol Panah Buka -->
                  <div class="pb-2 px-1 text-center border-t border-white/20">
                    <div class="w-5 h-5 mx-auto rounded-full bg-white/10 group-hover:bg-amber-400 group-hover:text-slate-900 flex items-center justify-center transition-all shadow-inner">
                      <span class="material-symbols-outlined text-[11px]">arrow_upward</span>
                    </div>
                  </div>
                </button>
              `,
                )
                .join("")}
            </div>

            <!-- Papan Kayu Dasar Rak Buku (Solid Wooden Shelf Ledge) -->
            <div class="h-3.5 bg-gradient-to-r from-amber-800 via-amber-700 to-amber-900 rounded-md shadow-md border-t border-amber-500/30 flex items-center justify-between px-3">
              <span class="w-1.5 h-1.5 rounded-full bg-amber-400/50"></span>
              <span class="text-[8px] font-mono text-amber-200/80 tracking-widest uppercase">SMK MA'ARIF 1 ARCHIVE</span>
              <span class="w-1.5 h-1.5 rounded-full bg-amber-400/50"></span>
            </div>
          </div>
        </div>

      </div>
    </div>
  `;

  // Hubungkan Event Listener Interaksi Buku
  const civitasId = civitas?.id || civitas?.identifier || "";
  initBookshelfEvents(books, civitasId);
}

function initBookshelfEvents(books: BookDefinition[], civitasId: string): void {
  const shelf = document.getElementById("rapor-books-shelf");
  if (!shelf) return;

  if (!(window as any).__raporBookshelfResetBound) {
    (window as any).__raporBookshelfResetBound = true;
    window.addEventListener("pageshow", () => {
      document.querySelectorAll<HTMLButtonElement>(".rapor-book-spine").forEach((b) => {
        b.style.transition = "";
        b.style.transform = "";
        b.style.zIndex = "";
        b.style.boxShadow = "";
      });
    });
  }

  // Klik salah satu buku di rak: animasi terangkat keluar rak lalu pindah ke halaman buku
  shelf.querySelectorAll<HTMLButtonElement>(".rapor-book-spine").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idxStr = btn.getAttribute("data-book-index");
      if (idxStr === null) return;
      const idx = parseInt(idxStr, 10);
      const book = books[idx];
      if (!book) return;

      // Animasi fisik buku terangkat keluar rak sebelum berpindah halaman
      btn.style.transition = "transform 0.28s cubic-bezier(0.32, 0.72, 0, 1), box-shadow 0.28s ease";
      btn.style.transform = "translateY(-36px) scale(1.12)";
      btn.style.zIndex = "40";
      btn.style.boxShadow = "0 30px 60px -12px rgba(0, 0, 0, 0.65)";

      setTimeout(() => {
        const idParam = civitasId ? `?id=${encodeURIComponent(civitasId)}&kategori=${book.category}` : `?kategori=${book.category}`;
        window.location.href = `/buku-catatan${idParam}`;
      }, 190);
    });
  });
}
