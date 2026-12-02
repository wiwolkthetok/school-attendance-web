# Catatan Pengembangan & Penyempurnaan Lanjutan (Backlog)

## ~~Prioritas 1 — Kelola Poin Siswa (`src/pages/rekapitulasi.astro` — Tab `sec-kelola-poin`)~~ ✅ SELESAI

- ~~**Buka Kartu Dibekukan (0 Poin):** Hubungkan daftar siswa terkunci ke data asli (`/api/points` & `/api/students`), serta aktifkan tombol **Buka Kunci** per siswa (`DELETE /api/points?studentId=...`) dan **Buka Semua** (saat ini masih dummy & `disabled`).~~ ✅
- ~~**Reset Poin Siswa per Individu:** Hubungkan daftar siswa yang memiliki potongan poin ke data asli beserta fitur pencarian & tombol **Reset** per siswa (saat ini baru tombol massal **Reset Semua Siswa** yang aktif).~~ ✅
- ~~**Aturan Potongan Poin Dinamis:** Simpan pengaturan potongan terlambat dan bolos ke database/settings agar menggantikan angka hardcoded di `calculatePointDeduction()` (`src/utils/pointsStorage.ts`) dan `-10` poin bolos di `src/utils/attendanceStorage.ts`.~~ ✅

---

## ~~Prioritas 2 — Kalender Libur Nasional & Libur Semester~~ ✅ SELESAI

- ~~**Data Libur Berbasis Rentang Tanggal (`startDate` – `endDate` + `keterangan`):** Tabel `school_holidays` di Turso (`src/utils/tursoClient.ts`, `src/utils/holidayStorage.ts`), endpoint `/api/holidays`, dan UI manajemen hari libur di `src/pages/jadwal.astro`.~~ ✅
- ~~**Helper Pusat Backend (`isHolidayDate(dateStr)`):** Terhubung ke `src/pages/api/attendance.ts` (tolak tap siswa dengan status `HOLIDAY`), `src/utils/attendanceStorage.ts` (`checkAndApplyAlpa`, `checkAndApplyBolos`, `archiveAndResetDailyLogs`, dan _self-healing_ 7 hari terakhir), serta sinkronisasi `window.isSchoolHoliday` di `src/layouts/Layout.astro` dan `src/pages/rekapitulasi.astro`.~~ ✅

---

## ~~Prioritas 3 — Keamanan Akses & Kesiapan Produksi~~ ✅ SELESAI

- ~~Hapus/nonaktifkan jalur bypass pengembangan (`bypass_login` di `src/layouts/Layout.astro`, `src/pages/login.astro`, dan header `x-dev-bypass` di API) serta hapus backdoor kata kunci admin di `/api/auth/login`.~~ ✅
- ~~Perkuat validasi sesi server-side menggunakan `HttpOnly` signed cookie (`auth_token` HMAC-SHA256 di `src/utils/authSession.ts`, `src/middleware.ts`, dan seluruh API mutasi), serta tambahkan akun admin resmi (`admin` / `123456789`) di database.~~ ✅

---

## ~~Prioritas 4 — Perbaikan Minor & Kualitas Laporan~~ ✅ SELESAI

- ~~**Fallback Pejabat PDF/Cetak (`src/pages/rekapitulasi.astro`):** Jika belum ada civitas dengan `tag === "kepsek"`, tampilkan placeholder `(Kepala Sekolah Belum Diatur)` dan peringatan toast agar tidak otomatis memakai nama guru pertama sebagai Kepala Sekolah di dokumen resmi.~~ ✅

---

## ~~Prioritas 5 — Performa Halaman Besar & Tes Otomatis~~ ✅ SELESAI

- ~~**Audit Performa UI:** Hapus `backdrop-blur-sm` pada `<thead>` `sticky` di `src/pages/rekapitulasi.astro`, tambah debounce 150ms pada pencarian (`#bolos-student-search`, `#search-guru-perm-input` di `src/pages/profil-siswa.astro`), dan cegah double-fetch `loadHolidays()` di `src/pages/jadwal.astro`.~~ ✅
- ~~**Tes Otomatis:** Tambahkan `src/utils/apiEndpoints.test.ts` (validasi sesi `authSession.ts` & pengujian endpoint `/api/attendance`, `/api/points`, `/api/attendance/archive`, `/api/permissions`) serta script `npm test` di `package.json`.~~ ✅

---

## ~~Prioritas 6 — Skalabilitas Database & Query Jangka Panjang (1–3 Tahun)~~ ✅ SELESAI

- ~~**Indeks SQL di Turso (`src/utils/tursoClient.ts`):** Tambahkan `CREATE INDEX IF NOT EXISTS` pada `attendance_logs(date)`, `attendance_history(date)`, `point_deductions(date)`, `point_deductions(student_id)`, dan `students(rfid_uid)` agar query tetap cepat saat arsip mencapai 30.000–90.000+ baris.~~ ✅
- ~~**Batching Operasi Arsip & Self-Healing (`src/utils/attendanceStorage.ts`):** Optimasi loop `await turso.execute(...)` di `archiveAndResetDailyLogs()` dan `checkAndApplyAlpa()` memakai `turso.batch()` sehingga jauh lebih cepat dan hemat round-trip ke Turso.~~ ✅
- ~~**Optimasi `getLogs()` & Cache (`src/utils/attendanceStorage.ts`):** Tambahkan filter `targetDate` opsional pada `getLogs()` agar bisa membaca log hari spesifik secara langsung tanpa menarik hari lain.~~ ✅

---

## ~~Prioritas 7 — Konsistensi Serverless Vercel (Filesystem & Scheduler State)~~ ✅ SELESAI

- ~~**Ganti `readRawSettingsJson()` dengan `await getSettings()` (`src/utils/attendanceStorage.ts`):** Pada `checkAndApplyAlpa()`, `archiveAndResetDailyLogs()`, dan `syncDailyAttendanceAndPermissions()`, membaca pengaturan langsung dari Turso agar perubahan jam operasional dari `/pengaturan` konsisten di seluruh instance Vercel.~~ ✅
- ~~**Simpan Scheduler State di Turso (`src/utils/settingsStorage.ts`):** `saveSchedulerState()` kini menyimpan `scheduler_state` ke tabel `settings` Turso dan `getSettings()` menyinkronkannya, bukan hanya mengandalkan JSON lokal.~~ ✅
- ~~**Guard `fs.writeFileSync` di Serverless (`settingsStorage.ts`):** Membungkus penulisan JSON lokal dalam `try/catch` serta memakai `turso.batch()` untuk `saveSettings()` dan `resetSettings()`.~~ ✅

---

## ~~Prioritas 8 — Efisiensi Kuota Vercel & Hardening Keamanan Lanjutan~~ ✅ SELESAI

- ~~**Batasi SSE & Smart Polling untuk Role Siswa (`src/layouts/Layout.astro`):** Nonaktifkan koneksi SSE dan polling otomatis saat pengguna login sebagai `siswa`, sehingga hanya `admin` dan `guru` yang memakai pembaruan realtime dan kuota _Function Invocations_ Vercel tetap hemat.~~ ✅
- ~~**Hapus Kredensial Hardcoded (`src/utils/tursoClient.ts`):** Mengambil `TURSO_DATABASE_URL` dan `TURSO_AUTH_TOKEN` sepenuhnya dari environment variables (`.env` / Vercel Env Vars) tanpa token fallback di source code.~~ ✅
- ~~**Amankan Endpoint Cron (`src/pages/api/attendance/alpa.ts`, `bolos.ts`, `archive.ts`):** Menambahkan helper `isAuthorizedAdminOrCron()` di `src/utils/authSession.ts` sehingga `GET /api/attendance/alpa` tidak lagi terbuka tanpa otorisasi, dan mendukung `CRON_SECRET` secara seragam.~~ ✅

---

## ~~Prioritas 9 — Kebersihan Log Produksi & Checklist Pra-Rilis Client~~ ✅ SELESAI

- ~~**Rapikan `console.log` di API Produksi (`src/pages/api/attendance.ts`, `src/pages/api/auth/login.ts`):** Menghapus log dekoratif multi-baris serta pencatatan input RFID mentah di `/api/auth/login` agar log Vercel bersih dan aman.~~ ✅
- **Checklist Serah-Terima Client (Operasional Non-Kode):** Sebelum dipakai live oleh sekolah, pastikan di Vercel Env Vars sudah terisi (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `SESSION_SECRET`), bersihkan data uji di Turso jika masih ada, verifikasi tag `kepsek`/`waka` di `/siswa-guru`, ganti ID akun `admin` (`123456789`) ke kode rahasia sekolah bila perlu, dan uji tap kartu RFID fisik di gerbang sekolah.

---

## ~~Prioritas 10 — Optimasi Performa 3D & Perbaikan Glitch Texture (Prioritas Android, Tetap 3D)~~ ✅ SELESAI

### ~~A. Masalah Glitch Texture & Visual 3D (`profil-siswa.astro`, `daftar.astro`, `card3d.ts`)~~ ✅ SELESAI

- ~~**`backdrop-blur` & `blur-xl` di dalam Layer `preserve-3d`:** Mengganti dekorasi glow `blur-xl` di `src/pages/profil-siswa.astro` dengan radial gradient CSS murni, serta menghapus `backdrop-blur-xs` pada ikon wajah kartu 3D di `src/pages/daftar.astro`.~~ ✅
- ~~**Celah Sudut & Shadow Berat pada Cuboid 3D (`src/pages/profil-siswa.astro`):** Menyesuaikan posisi dinding samping (`top-4 bottom-4` / `left-4 right-4`) agar sejajar dengan radius `rounded-2xl` dan menghapus `box-shadow` berat pada Core Body `translateZ(0)`.~~ ✅
- ~~**Konflik Transisi Opacity pada Glare 3D (`src/scripts/card3d.ts` & `profil-siswa.astro`):** Mematikan transisi opacity CSS selama drag aktif dan mengaktifkannya kembali hanya saat auto-snap/flip/reset.~~ ✅

### ~~B. Masalah Performa GPU di HP Android (`daftar.astro`, `card3d.css`, `profil-siswa.astro`, `card3d.ts`)~~ ✅ SELESAI

- ~~**`pointermove` Memakai `requestAnimationFrame` di `/daftar` (`src/pages/daftar.astro`):** `setupCard3DOrbit()` kini menyaring pembaruan rotasi 3D dengan `requestAnimationFrame` agar sentuhan di layar Android mulus.~~ ✅
- ~~**Beban GPU Background & Blur Berlapis (`src/styles/card3d.css` & `src/pages/daftar.astro`):** Menghapus `background-attachment: fixed`, mengganti `.floating-stepper-glass` (`blur(20px)`), `.vault-case-shadow` (`backdrop-blur-md`), tombol header, dan 3 panel form (`backdrop-blur-xl`) dengan warna solid/semi-transparan bersih.~~ ✅
- ~~**`will-change` Dinamis Saat Drag (`card3d.css`, `daftar.astro`, `profil-siswa.astro`, `card3d.ts`):** Menghapus `will-change` permanen saat kartu diam, dan hanya mengaktifkan `will-change: transform` selama disentuh/animasi auto-snap selesai.~~ ✅

---

## ~~Prioritas 11 — Audit & Validasi Logika Inti + Keakuratan UI Terkait~~ ✅ SELESAI

> Setiap poin memadukan **Logika Backend/Perhitungan** ↔ **Tampilan UI Terkait** ↔ **Aturan/Logic yang Benar**.

### A. Validasi Jam Gerbang, Penentuan Label & Anti-Duplikasi

- [x] **Hapus Tiket Alpa Otomatis Saat Siswa Berhasil Tap Masuk** ✅ *(Selesai: `deleteStudentAlpaLogsForDate` di `attendanceStorage.ts` & `attendance.ts`)*
  - *Celah saat ini:* `src/pages/api/attendance.ts` membuat baris `ATT-${Date.now()}` baru tanpa menghapus tiket `ATT-ALPA-${student.id}-${dateStr}`, sehingga siswa memiliki 2 status masuk di hari yang sama.
  - *Dampak UI:* Di `rekapitulasi.astro` (`sLogs.find(l => l.type === "masuk")`), `siswa-guru.astro`, `profil-siswa.astro`, dan `buku-catatan.astro`, siswa bisa tampil ganda atau salah terbaca `Alpa` padahal sudah `Hadir`.
  - *Logic yang benar:* Saat tap masuk valid (`Hadir` / `Terlambat`) tersimpan, hapus tiket `ATT-ALPA-${student.id}-${dateStr}` di tanggal tersebut agar 1 siswa hanya punya 1 status masuk final per hari.

- [x] **Cegah Spam Baris Alpa Saat Tap Berulang di Sesi Pulang** ✅ *(Selesai: ID unik `ATT-ALPA-PULANG-${student.id}-${dateStr}` & 1× potong poin Alpa di `attendance.ts`)*
  - *Celah saat ini:* `attendance.ts` (`ALPA_DENIED_GATE`) menyimpan `ATT-${Date.now()}` (`type: 'pulang', status: 'Alpa'`) setiap kali kartu ditempel berulang oleh siswa yang belum masuk pagi.
  - *Dampak UI:* Riwayat `profil-siswa.astro`, `rekapitulasi.astro`, dan `buku-catatan.astro` penuh baris `Alpa` duplikat dalam 1 hari, sehingga counter `Alpa` di Rapor & Buku Catatan membengkak tidak sesuai jumlah hari.
  - *Logic yang benar:* Pakai ID unik per hari (mis. `ATT-ALPA-PULANG-${student.id}-${dateStr}`) atau cukup tolak gerbang tanpa membuat duplikat baris `Alpa` jika sudah ada tiket `Alpa` hari itu.

- [x] **Konsistensi Status Sesi Pulang vs Hitungan Hari di UI Rapor, Dashboard & Rekap** ✅ *(Selesai: helper `partitionRaporLogs` & `buildHadirEvaluationNote` di `raporBookshelf.ts` & `buku-catatan.astro`)*
  - *Celah saat ini:* Log pulang diberi `status: "Hadir"` atau `"Terlambat"` di `attendance.ts`, sementara `raporBookshelf.ts` & `buku-catatan.astro` memfilter langsung berdasarkan `status === "Hadir"` / `"Terlambat"` tanpa memisahkan `type === "masuk"` vs `"pulang"`, dan `buku-catatan.astro` / `raporBookshelf.ts` menampilkan teks evaluasi `"memenuhi standar minimal KBM (≥ 85%)"` meski rasio kehadirannya < 85% (misal `7%`).
  - *Dampak UI:* 1 hari hadir penuh atau 1× terlambat pagi terhitung menjadi `2 Hari Hadir` / `2 Kali Terlambat` di rak buku & lembar catatan, dan kalimat evaluasi buku `Hadir` bertentangan dengan angka `%` di kartu Portofolio.
  - *Logic yang benar:* Hitung rekap kehadiran/keterlambatan Rapor & Buku Catatan berbasis hari unik / `type === 'masuk'` (1 hari = maksimal 1 hitung), tampilkan log masuk & pulang dengan jelas di daftar riwayat, dan sesuaikan kalimat evaluasi buku `Hadir` secara dinamis terhadap `ratio` sebenarnya (`>= 85%` vs `< 85%`).

- [x] **Konsistensi Batas Tutup Malam, Simulasi Waktu & Status Izin Saat Tap Gerbang** ✅ *(Selesai: tutup `>= 23:00`, validasi format `simulatedTime`, & status `PERMIT_ACTIVE` bagi siswa izin aktif)*
  - *Celah saat ini:* `attendance.ts` mengecek `totalMinutes > 23 * 60` (tepat pukul `23:00:xx` masih lolos saat cron arsip berjalan) dan `simulatedTime` belum divalidasi format `HH:MM`; selain itu, belum ada cek apakah siswa yang sudah punya surat `Izin Disetujui` boleh tetap tap atau ditolak.
  - *Dampak UI:* Simulasi waktu atau tap dekat pukul `23:00` bisa muncul lalu langsung ter-reset/hilang di dashboard & rekap; siswa izin bisa tercatat ganda (`Izin` + `Hadir`).
  - *Logic yang benar:* Tutup gerbang pada `totalMinutes >= 23 * 60` (atau `< 05:00`), validasi regex `HH:MM` pada simulasi admin, dan tegakkan kebijakan konsisten bila siswa berstatus `Izin Disetujui` men-tap kartu.

### B. Penentuan Terlambat, Aturan Poin & Indikator SP

- [x] **Verifikasi Threshold Terlambat & Kategori Potongan Poin (`1–5`, `6–9`, `10–20`, `21–30`, `>30`)** ✅ *(Selesai: batas `> jamMasuk` & kategori menit tanpa gap terverifikasi; kartu aturan di `profil-siswa.astro` & `rekapitulasi.astro` tersinkron dari `/api/settings`)*
  - *Celah saat ini:* Cek ketepatan batas `>` `jamMasuk` (`07:30`), celah `> 5 && < 10` vs `>= 10 && <= 20` di `calculatePointDeduction()` (`src/utils/pointsStorage.ts`), serta konsistensi antara potongan poin otomatis saat tap dengan tampilan UI.
  - *Dampak UI:* Badge status (`HADIR` / `TERLAMBAT` / `KARTU TERKUNCI`), peringatan poin `< 10`, halaman `profil-siswa.astro` (tab Poin Disiplin & riwayat potongan), tab `sec-kelola-poin` di `rekapitulasi.astro`, dan kolom `Poin` pada PDF harus menampilkan angka sisa poin yang sama persis.
  - *Logic yang benar:* Satu rumus terpusat dari `getSettings()` Turso; potongan poin terhitung rapi tanpa gap menit, nilai `0` mengunci tap gerbang dan memunculkan siswa di panel `Buka Kartu Dibekukan (0 Poin)`.

- [x] **Kebijakan Poin Alpa (`poinAlpa`) & Evaluasi Aturan `spWali` / `spBk`** ✅ *(Selesai: `poinAlpa` dinamis default `10`, 1×/hari `DED-ALPA-...`, anti-dobel Bolos, refund izin spesifik tanggal, warna poin dinamis `raporBookshelf.ts`, serta helper `evaluateStudentSP` / `formatPointsWithSP` di `attendanceLogic.ts`, `rekapitulasi.astro`, & `profil-siswa.astro`)*
  - *Status:* Aturan dinamis `poinAlpa` (default `10`), 1× potong per hari (`DED-ALPA-...`), anti-dobel Bolos, dan refund poin spesifik tanggal saat Izin `Disetujui` (tanpa reset ke 100) sudah diterapkan. Tersisa evaluasi indikator otomatis `spWali` / `spBk` serta penyelarasan warna poin/predikat di UI.
  - *Dampak UI:* Di `rapor-siswa.astro` / `profil-siswa.astro`, siswa dengan banyak `Alpa` (misal 13 Alpa, rasio `7%`, predikat `C`) tetap tampil `Sisa Poin: 100/100 Poin` dengan warna hijau `text-emerald-600`, dan belum ada lencana/peringatan `SP Wali` atau `SP BK` di rekapitulasi maupun profil siswa.
  - *Logic yang benar:* Tetapkan kebijakan apakah `Alpa` memotong poin dinamis (via `/pengaturan`), warnai indikator sisa poin/predikat sesuai kondisi (`emerald` vs `amber`/`rose`), dan evaluasi aturan `spWali`/`spBk` untuk menampilkan badge status SP secara akurat di UI bila diaktifkan.

### C. Rekap Otomatis, Arsip Harian, Self-Healing & Hari Libur

- [x] **Sinkronkan Jadwal Timer `cronWorker` dari Turso** ✅ *(Selesai: `scheduleNextTarget` & `getCronStatus` async via `await getSettings()` di `cronWorker.ts` & `cron-status.ts`)*
  - *Celah saat ini:* `scheduleNextTarget()` dan `getCronStatus()` di `src/utils/cronWorker.ts` masih memanggil `readRawSettingsJson()` (file JSON lokal), bukan `await getSettings()` Turso.
  - *Dampak UI:* Jam pemicu Alpa/Bolos di `/rekapitulasi` (status scheduler & countdown) bisa tidak cocok dengan jam operasional yang baru disimpan admin di `/pengaturan`.
  - *Logic yang benar:* Gunakan `await getSettings()` dari Turso sebagai sumber tunggal di `cronWorker.ts`, `attendanceStorage.ts`, dan tampilan UI status scheduler / countdown.

- [x] **Perbaiki Startup Self-Healing Saat `lastArchivedDate` Kosong & Konsistensi Hari Libur Multi-Hari** ✅ *(Selesai: startup cek `!state.lastArchivedDate` di `cronWorker.ts` & skip libur di `attendanceStorage.ts` Step 5/B)*
  - *Celah saat ini:* `initCronWorker()` melewati self-healing jika `state.lastArchivedDate` masih `null`, dan arsip izin (`archiveAndResetDailyLogs` Step 5 & `syncDailyAttendanceAndPermissions` Step B di `attendanceStorage.ts`) tidak menyaring `isHolidayDate()` sehingga hari Minggu/libur pada rentang izin multi-hari tetap tertulis `Izin`.
  - *Dampak UI:* Setelah restart/deploy baru, log kemarin bisa tertinggal di status `Hari Ini` (`index.astro`, `rekapitulasi.astro`, `siswa-guru.astro`), dan tabel arsip/PDF maupun `Buku Izin` menampilkan baris `Izin` di tanggal merah.
  - *Logic yang benar:* Selalu pindai log `date < todayWib` pada startup meski `lastArchivedDate === null`, dan lewati tanggal yang memenuhi `isHolidayDate(dateStr)` saat mengarsipkan `Izin` multi-hari (cukup catat 1 penanda `Libur`).

- [x] **Uji End-to-End Siklus Harian & Sinkronisasi UI Antar Halaman** ✅ *(Selesai: uji langsung siklus penuh Hadir, Terlambat, Bolos, Alpa, Izin Disetujui/Ditolak, SP helper, `cron-status`, serta grafik/cetak PDF)*
  - *Fokus cek:* Uji alur lengkap 1 hari penuh: tap pagi (`Hadir`/`Terlambat`), batas `jamToleransi` → Alpa otomatis, tap siang (`Pulang`), batas `jamTutupPulang` → Bolos otomatis (`-poinBolos`), izin disetujui, hari libur, hingga arsip `23:00 WIB` & reset keesokan harinya.
  - *Dampak UI:* Pastikan total metrik (`Hadir`, `Terlambat`, `Izin`/`Sakit`, `Bolos`, `Alpa`, `Belum Hadir`, `Libur`) konsisten 100% antar `index.astro`, `rekapitulasi.astro` (layar & PDF cetak), `siswa-guru.astro`, `profil-siswa.astro`, `rapor-siswa.astro`, dan `buku-catatan.astro` tanpa selisih angka.

---

## ~~Prioritas 12 — Antarmuka LCD Robot Interaktif Halaman Masuk (`src/pages/login.astro`)~~ ✅ SELESAI

> Mengalihkan fungsi kartu pratinjau 3D di sisi kiri `/login` menjadi **layar LCD mesin absensi RFID** dengan karakter robot bermata kotak yang memandu civitas (kartu 3D pada `/daftar` tetap dipertahankan).

### ~~A. Tampilan & Animasi Visual LCD Robot (Tahap UI)~~ ✅ SELESAI

- [x] **Bezel Hardware & Layar LCD Polos + Mata Kotak Ekspresif (`src/pages/login.astro`)** ✅
  - Mengganti `#login-preview-stage` menjadi `#lcd-robot-stage` dengan bezel konsentris gelap dan layar OLED bersih tanpa label header, area mata kotak SVG 60fps yang diperbesar (`144×62px` / `164×72px`), simbol `?` besar di sisi kanan atas mata, mulut senyum & mulut berbicara ritmis, efek ketik per karakter (`setLcdSpeech` + kursor tipis), serta `#lcd-input-frame` adaptif dengan transisi buka–tutup `grid-template-rows: 0fr ↔ 1fr`.
  - **Siklus Idle & Tatapan ke Bawah:** Melirik kiri–kanan & berkedip (`10s`) → tanda `?` (`10s`) → tersenyum hangat (`2s`) → mulut berbicara `"Halo, selamat datang!"` (`10s`). Saat input Nama/RFID dipilih, mata tetap terlihat di atas dan menunduk menatap serta mengikuti ketikan di frame bawah; saat close input (`blur` `100 ms` / `Escape`) langsung kembali mulus ke animasi idle.

### ~~B. State Machine Penuh & Integrasi Proses Login (Tahap Logika)~~ ✅ SELESAI

- [x] **Pindah Indikator Loading, Sambutan Terdaftar & Error ke LCD Robot (`submitLogin`)** ✅
  - Saat `Masuk` ditekan, tombol tetap di-`disabled` (`Memproses...` tanpa spinner) sementara Robot LCD mengecek data (`loading`: mata melirik-kedip bergantian + `"Memverifikasi data..."`).
  - Saat berhasil masuk, robot tersenyum (`success-smile`) lalu berbicara (`success-talk`) mengetik **`"Kartu terdaftar! Selamat datang, <Nama>."`** hingga tuntas tanpa terpotong (`onComplete` + jeda baca `850ms`), lalu berubah ke wajah loading bundar berputar sambil tersenyum (`◎ ◡ ◎`) dengan tulisan **`"Memindahkan..."`** selama `2 detik` sebelum mengarahkan ke halaman tujuan (`data.redirectUrl`).
  - Saat gagal (validasi kosong/format atau error server/jaringan), robot menampilkan ekspresi `error` (`> <` + mulut cemas + komentar ramah), lalu kembali ke tampilan input terakhir yang dipilih user sebelum otomatis kembali ke animasi idle bila tidak ada interaksi.

### ~~C. Gestur Sentuh Interaktif Khusus LCD `/login` (HP & Desktop)~~ ✅ SELESAI

- [x] **Kocok Kiri–Kanan & Elus Atas–Bawah (`src/pages/login.astro`)** ✅
  - Menambahkan deteksi *Pointer Events* ber-*throttle* `requestAnimationFrame` (`touch-action: none`) khusus pada `#lcd-robot-screen`.
  - **Gesek Kiri–Kanan:** Mata mengikuti gerak jari dengan miring ringan (`shaking`), dan tepat saat jari dilepas atau berhenti bergerak (`380 ms`) memunculkan animasi lanjutan variasi mata pusing (`◎ ﹏ ◎`, `> ﹏ <`, atau besar-sebelah) dengan komentar *"Aduh pusing..."* sebelum pulih kembali.
  - **Usap Atas–Bawah:** Mata langsung melengkung nyaman (`^ ^`) disertai rona pipi hangat (`#fda4af`) dan simbol `♥` saat dielus (`petting`), lalu setelah jari berhenti mengelus memunculkan variasi ekspresi bahagia (senyum bicara `^ ◡ ^`, kedip ramah `^ ■`, atau mata berbinar) disertai lompatan ringan sebelum kembali ke mode sebelumnya.

### ~~D. Aktivitas Idle Random Beragam (`src/pages/login.astro`)~~ ✅ SELESAI

- [x] **Ekspresi Mata, Mini-Story Multi-Tahap & Prop Vektor Saat Idle Lanjutan (`sleep`, `coffee`, `eat`, `yawn`, `music`, `idea`, `cool`, `shy`):** ✅
  - Siklus pertama tetap memutar sapaan utama (`lirik acak 3 gaya → ? → senyum → Halo, selamat datang!`), lalu siklus berikutnya memutar aktivitas acak berbobot waktu WIB berdurasi **`10–16 detik`** (khusus tidur **`1 menit`** `︶ ︶` + `z z Z` di pojok kanan atas mata dan langsung bangun kaget saat disentuh) dengan cerita mini multi-tahap (ngopi seduh → seruput hangat → segar berbinar; camilan menyusut saat dikunyah; menguap berlanjut tidur otomatis di malam WIB; musik headphone ganti not `♪`→`♫` + kedip sebelah; serta `idea` `!`, `cool` kacamata hitam, dan `shy` rona pipi + `♥`), disertai jeda hemat baterai via `visibilitychange` ketika tab tersembunyi.

---

## Prioritas 13 — LCD Robot Navbar Asisten Siswa (Khusus Login Role `siswa`) ✅ SELESAI

> Menampilkan versi ringkas **LCD Robot bermata kotak** pada `Navbar.astro` khusus ketika pengguna masuk sebagai akun **`siswa`** (tampilan Admin, Kepsek, Waka, dan Guru tidak diubah).

### A. Tampilan & Interaksi Dasar UI LCD Navbar (`src/components/Navbar.astro`)

- [x] **Slot LCD Mata Kotak di Navbar (`siswa` only):**
  - Deteksi sesi `siswa` (`auth_session === "siswa"` / `auth_civitas.role === "siswa"`), rapikan breadcrumb mobile agar cukup ruang (`Portal Siswa`), lalu tampilkan kapsul LCD mini bermata kotak (`#071224`, target sentuh `min-h-[44px]`) di sebelah kiri tombol `Logout` serta tampilan teks sebaris di layar lebar (`xl+`).
  - Saat kapsul LCD diklik/ditap (atau `Escape` untuk menutup), tampilkan *popover* LCD ucapan ketik per karakter beserta animasi mata & mulut berbicara 60fps (`cubic-bezier(0.32, 0.72, 0, 1)`, `prefers-reduced-motion`, dukungan nada ekspresi `normal` / `happy` / `warn`, dan jeda hemat baterai via `visibilitychange`).

### B. Sinkronisasi Data Asli Halaman Siswa (`src/pages/profil-siswa.astro`)

- [x] **Pembaca Status Presensi, Poin Disiplin & Pemandu Tab:**
  - Hubungkan LCD Navbar siswa ke data nyata di `profil-siswa.astro`: membaca status presensi hari ini (*Belum hadir / Hadir / Pulang / Terlambat / Alpa / Bolos / Izin / Libur*), memantau sisa poin disiplin / peringatan `SP` / kartu terkunci (`0 Poin`), bereaksi singkat saat siswa berpindah tab (`Biodata`, `Kartu`, `Riwayat`, `Poin`, `Izin`, `Rapor`) maupun setelah kirim/perbarui/batalkan izin serta pembaruan status realtime SSE, serta ringkasan cepat saat wajah robot ditap sebelum kembali ke mode idle tenang. *(Catatan: akun siswa melihat biodata read-only karena pengubahan biodata dilakukan admin dari `/siswa-guru`, sehingga pembaruan biodata/status ikut tersinkron lewat refresh/SSE).*
