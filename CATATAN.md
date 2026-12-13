# Catatan Pengembangan - SMK Ma'arif 1 Padang Ratu

## Prioritas Aktif - Penyesuaian Form Multi-Step Per Role (`src/pages/siswa-guru.astro`)

- [x] **Pembersihan Awal UI & Keamanan Akses:**
  - Switch tab **Daftar Cepat** dihapus sehingga pendaftaran kembali memakai **1 form multi-step** (dengan perataan modal agar header tidak terpotong di atas).
  - Halaman dan jalur publik **Daftar Mandiri** (`/daftar` dan endpoint publik `POST /api/students`) sudah dihapus sehingga hanya Admin terverifikasi yang dapat mendaftarkan civitas baru.

- [x] **Penyesuaian Form Multi-Step Role `Siswa / Siswi`:**
  - Daftar siswa baru oleh Admin disederhanakan menjadi 2 tahap: pilih tag `Siswa / Siswi` + Jurusan (`RPL` / `AKL`), lalu isi ID otomatis, `UID RFID`, dan `Nama`.
  - Filter jurusan di `/siswa-guru`, dashboard `/`, dan `/rekapitulasi` tetap membaca `category` (`rpl` / `akl`) meski siswa belum memilih kelas, disertai tab filter `Belum Lengkap` dan opsi `Belum Pilih Kelas`.
  - Saat login perdana, siswa disambut animasi full-screen robot sebelum masuk ke wizard pengisian kelas & biodata tersisa dengan jurusan terkunci sesuai pilihan Admin.

- [x] **Penyesuaian Form Multi-Step Role Non-Siswa:**
  - Menyesuaikan kolom, label, dan validasi di dalam Tahap 2, Tahap 3, dan Tahap 4 secara khusus untuk role **`Guru Biasa`**, **`Waka Kesiswaan`**, **`Kepala Sekolah`**, **`Bendahara`**, dan **`Administrator`** sesuai kesepakatan detail per role.

- [ ] **Verifikasi Akhir:**
  - Uji `npx astro check`, `npm test`, `npm run build`, serta uji langsung alur pendaftaran per role di browser.

---

## Checklist Audit 1-per-1 (Perubahan Hari Ini)

- [x] **Audit 1 - Storage & Helper Kelengkapan Data (`src/utils/attendanceStorage.ts`, `src/utils/studentProfile.ts`):**
  - Cek pembacaan dan penyimpanan kolom kosong dari Turso (`mapCivitasRow`, `saveStudent`) serta aturan deteksi field wajib/opsional.

- [x] **Audit 2 - API Pendaftaran & Penutupan Daftar Mandiri (`src/pages/api/students.ts`, `src/middleware.ts`, `src/utils/clientCache.ts`, `public/sw.js`):**
  - Cek penghapusan rute `/daftar`, blokir akses publik/non-admin pada `POST /api/students`, serta penanganan `quickRegister` dan edit siswa belum lengkap.

- [x] **Audit 3 - API Login & Update Profil Mandiri (`src/pages/api/auth/login.ts`, `src/pages/api/students/complete-profile.ts`):**
  - Cek status `needsProfileCompletion`, redirect `&onboarding=1`, `getStudents(true)` saat login, serta validasi tanggal lahir/alumni dan proteksi field immutable di endpoint `complete-profile`.

- [x] **Audit 4 - Halaman Login & Sambutan Robot (`src/pages/login.astro`):**
  - Cek penghapusan tautan `Daftar Mandiri`, pembaruan teks modal panduan kartu RFID, dan urutan sambutan Robot LCD saat login.

- [x] **Audit 5 - Profil Siswa, Kartu 3D, & Wizard Robot (`src/pages/profil-siswa.astro`, `src/scripts/card3d.ts`):**
  - Cek tampilan biodata jujur (`-` / `Belum Diisi`), logika email/gender/WA, pemicu modal `#onboarding-robot-modal`, tombol `Keluar`, prefill `address`/`email`, dan alur input 1-per-1.

- [x] **Audit 6 - Tabel & Modal Pendaftaran Admin (`src/pages/siswa-guru.astro`):**
  - Cek pembersihan switch `Daftar Cepat`, posisi vertikal modal, lencana `Belum Lengkap`, dan perilaku Edit siswa agar jurusan kosong tidak otomatis berubah saat edit sebelum penyesuaian per role dimulai.

- [x] **Audit 7 - Pengujian Otomatis & Build (`src/utils/studentProfile.test.ts`, `src/utils/apiEndpoints.test.ts`):**
  - Cek cakupan unit dan E2E test agar regresi terbaca sejak awal, lalu jalankan `tsc`, `astro check`, `npm test`, dan `npm run build`.

---

## Selesai Sebelumnya - Onboarding Robot Siswa & Penghapusan Daftar Mandiri

- [x] **Endpoint Profil Mandiri & Deteksi Login (`src/pages/api/students/complete-profile.ts`, `src/pages/api/auth/login.ts`):**
  - Endpoint terautentikasi khusus siswa login (`session.id` dari `auth_token`) untuk melengkapi biodata pribadi secara bertahap dengan validasi NISN unik, nomor WhatsApp, serta blokir perubahan `role`, `tag`, `rfidUid`, dan akun lain.
  - Status `needsProfileCompletion` dan daftar `missingFields` dikirim saat siswa login (`role === 'siswa'` non-alumni).

- [x] **Sambutan Robot, Wizard 1-per-1, & Tampilan Jujur (`src/pages/login.astro`, `src/pages/profil-siswa.astro`, `src/scripts/card3d.ts`):**
  - Robot LCD di `/login` menyapa siswa yang datanya belum lengkap lalu mengarahkan ke `/profil-siswa`.
  - Di `/profil-siswa`, modal **Onboarding Robot LCD** menanyakan kolom yang masih kosong satu per satu, menyimpan tiap langkah ke Turso, dan fallback dummy diganti dengan tampilan `-` / `Belum Diisi`.
  - Baris siswa yang datanya belum lengkap ditandai lencana `Belum Lengkap` pada `/siswa-guru`.

---

## Audit Kesiapan Deploy Vercel & Efisiensi Kuota Turso (Gratis)

### Masalah yang Ditemui
- [x] **Pemborosan Row Read/Write Turso:**
  - `getStudents(true)` selalu mem-bypass cache 60 detik di endpoint tap/log/izin/poin/arsip/SSE (`src/pages/api/attendance.ts`, `attendance-stream.ts`, `points.ts`, `permissions.ts`, `archive.ts`), memindai penuh tabel `admins` dan `students` di setiap request.
  - Query `SELECT *` tanpa `WHERE` / `LIMIT` di `getAttendanceHistory()` (`UNION ALL` seluruh `attendance_logs` + `attendance_history`), `getLogs(true)` tanpa `targetDate`, `getPermissions(true)` (termasuk `photo_proof`), dan `getPointDeductions()` (`src/utils/pointsStorage.ts`).
  - `let initialized = true` di `src/utils/tursoClient.ts` membuat `CREATE INDEX IF NOT EXISTS` tidak berjalan otomatis; tabel `permissions`, `school_holidays`, dan `schedules` belum memiliki index.
  - Loop N+1 query pada `archiveAndResetDailyLogs`, `syncDailyAttendanceAndPermissions` (loop 7 hari libur), dan `syncApprovedPermissionEffects` alih-alih `turso.batch()`.
- [x] **Beban Server Vercel (SSE + Polling Storm):**
  - `src/pages/api/attendance-stream.ts` membuka `ReadableStream` tanpa batas waktu dan memakai `EventEmitter` memori lokal (`src/utils/attendanceEvents.ts`) yang terisolasi per instance serverless, memicu timeout `maxDuration` dan reconnect terus-menerus.
  - Saat SSE gagal/timeout, `src/layouts/Layout.astro` melakukan polling setiap 10-12 detik untuk staff (`20-36 req/menit` per tab terbuka), ditambah `prefetchAll: true` di `astro.config.mjs`.
- [x] **Batas Vercel Hobby & Keamanan Env:**
  - `vercel.json` memiliki **4 cron job**, melebihi batas maksimal **2 cron job** pada Vercel Hobby (gratis).
  - Semua endpoint cron mengembalikan `403` bila `CRON_SECRET` kosong; `src/utils/authSession.ts` masih fallback ke `TURSO_AUTH_TOKEN` / string hardcoded bila `SESSION_SECRET` belum diset; belum tersedia `.env.example`.

### Penyelesaian Masalah Paling Tepat (Bertahap)
- [x] **Langkah 1 (Hemat Kuota Turso 80-95%):**
  - Tambah query lookup 1 baris (`getStudentById(id)` dan `findStudentByRfid(uid)` yang mengecek `students` dan `admins` dengan `LIMIT 1`) untuk menggantikan `getStudents(true)` pada endpoint tap, izin, poin, log, arsip, dan stream.
  - Wajibkan `targetDate` pada `getLogs(true, dateStr)` untuk sync/evaluasi harian; pasang `LIMIT` aman (misal `1500` baris terbaru) pada `getAttendanceHistory()` mode `filter=all`, sambil tetap memfilter SQL per siswa (`studentId`/`rfidUid`) agar riwayat di `/rapor-siswa` dan `/buku-catatan` tetap 100% lengkap.
  - Ubah loop update/insert berulang menjadi `turso.batch()` dan pastikan seluruh index SQL (termasuk `permissions`, `school_holidays`, `schedules`) terpasang di Turso.
- [x] **Langkah 2 (Hemat Server Vercel):**
  - Saat berjalan di Vercel (`VERCEL=1`), nonaktifkan SSE long-lived agar tidak timeout dan arahkan `Layout.astro` ke Smart Polling hemat (`45-60` detik staff, `120` detik siswa, hanya saat tab aktif). Di localhost/VPS biasa, SSE tetap realtime penuh.
  - Nonaktifkan `prefetchAll: true` di `astro.config.mjs` agar hover tautan tidak memicu SSR berlebih.
- [x] **Langkah 3 (Siap Deploy Vercel Hobby & Env):**
  - Gabungkan 4 cron di `vercel.json` menjadi **2 cron** (pagi: Alpa + Sync; malam: Bolos + Arsip/Reset harian dalam 1 endpoint, dengan `syncDailyAttendanceAndPermissions` tetap aktif sebagai cadangan otomatis).
  - Tambah `.env.example` (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `SESSION_SECRET`, `CRON_SECRET`) dan wajibkan `SESSION_SECRET` di produksi tanpa fallback hardcoded.

### Catatan Fitur yang Sengaja Ditunda
- Simpan foto profil civitas (`src/pages/siswa-guru.astro` -> backend) dan integrasi API WhatsApp (`src/pages/api/whatsapp/`) sengaja ditunda agar kuota database gratisan tetap awet.

---

## Checklist Serah-Terima Client (Pra-Rilis Live)

- [ ] **Verifikasi Produksi & Perangkat Keras:** Pastikan env vars Vercel (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CRON_SECRET`, opsional `SESSION_SECRET`) aktif setelah push, bersihkan sisa data uji di Turso jika ada, verifikasi tag `kepsek`/`waka` di `/siswa-guru`, ubah ID akun default `admin` (`123456789`) bila perlu, dan uji tap kartu RFID fisik di gerbang sekolah.

---

## Rencana Penyesuaian API untuk ESP32 Offline Sync (JSON)

### Batasan Wajib
- Tidak mengubah skema tabel database, tidak menambah kolom baru, dan tidak menambah indeks baru.
- Tidak menambah halaman UI baru (tanpa antrean verifikasi manual/`needs_review`).
- Semua validasi usulan (`event_id`, `captured_at`, `time_valid`/fallback `null`, `is_offline_sync`) ditangani **di sisi backend (`src/pages/api/attendance.ts`)**, bukan menambah struktur baru di database.
- Tetap hemat kuota baca Turso dan aman untuk Vercel Hobby.

### Target Payload JSON dari ESP32 (`POST /api/attendance`)
- Dikirim **terpisah per siswa (1 JSON = 1 tap, satu per satu secara berurutan)**, bukan digabung jadi 1 JSON batch/raksasa.
```json
{
  "uid": "1234567890",
  "event_id": "240AC4123456-1-3",
  "captured_at": "2026-12-04T06:50:12+07:00",
  "is_offline_sync": true
}
```
*(Opsional: `"time_valid": true/false` jika dikirim firmware).*

### Penyesuaian yang Harus Dikerjakan di `src/pages/api/attendance.ts` (Urutan Prioritas)
- [x] **1. Perbaiki Pemborosan Query Turso (Prioritas Utama):**
  - Pakai ulang `currentLogs` dari pemanggilan pertama (hapus panggilan `getLogs(true, dateStr)` kedua di baris 279), ubah `getPermissions(true)` menjadi `getPermissions()` agar memakai cache, dan pindahkan trigger background `syncDailyAttendanceAndPermissions()` ke setelah parsing body agar dilewati saat `is_offline_sync === true`.
- [x] **2. Acuan Waktu `captured_at` & Fallback NTP Mati (Pengaman Poin):**
  - Gunakan `captured_at` (zona `Asia/Jakarta`) untuk seluruh kalkulasi tanggal, jam, sesi (`masuk`/`pulang`), keterlambatan, dan log. Jika `captured_at` bernilai `null`/kosong atau `time_valid === false`, lewati penolakan batas jam gerbang (`OUT_OF_HOURS` untuk siswa & guru, serta batas jam masuk/pulang siswa) dan catat sebagai `Hadir` tepat waktu tanpa memotong poin (simulator web tanpa `captured_at` tetap memakai jam server/simulasi).
- [x] **3. Idempotency 2 Tahap (`event_id` vs Tap Ulang) Tanpa Ubah Skema DB:**
  - Sanitasi `event_id` untuk dijadikan `newLog.id` (`ATT-EVT-<event_id>`, fallback `ATT-<timestamp>-<uuid>` jika kosong).
  - **Tahap 1 (Retry `event_id`):** Jika `l.id === ATT-EVT-<event_id>` sudah ada pada tanggal `dateStr`, langsung balas HTTP 200 (`status: 'success'`, `code: 'RETRY_ACK'`, `gate: false`) tanpa insert ulang dan tanpa potong poin.
  - **Tahap 2 (Tap Ganda Sesi):** Jika `event_id` berbeda tetapi `rfidUid + date + session` sudah ada (termasuk kasus `ALPA_DENIED_GATE` dengan `ATT-ALPA-PULANG-...`), balas HTTP 200 `ALREADY_TAPPED` (`status: 'warning'`, `beep: 2`, `gate: false`).
- [x] **4. Proteksi Opsional Token Perangkat (`DEVICE_TOKEN`):**
  - Validasi header `x-device-token` terhadap `process.env.DEVICE_TOKEN` (atau sesi admin login untuk simulator web), hanya aktif otomatis bila `DEVICE_TOKEN` sudah diisi di `.env` Vercel.

### Catatan Risiko & Syarat Firmware ESP32
- **Firmware ESP32:** Wajib kirim antrean FIFO secara berurutan satu per satu (tap paling lama/pagi lebih dulu sebelum tap siang/pulang, tunggu HTTP 200 selesai sebelum kirim berikutnya), jeda singkat 200-500 ms antar kirim, HTTP timeout minimal 8-10 detik, jeda backoff bila koneksi gagal, `bootId` persisten di NVS/EEPROM, dan kirim `captured_at: null` jika NTP belum sinkron.
- **Batasan yang Diketahui:** Pengecekan anti-dobel `attendance_logs` berlaku pada hari berjalan sebelum arsip harian pukul 23:00 WIB; jika `captured_at: null` dipakai, siswa langsung tercatat `Hadir` tanpa antrean `needs_review`; endpoint belum memakai token perangkat khusus.
- **Alasan Tidak Memakai `event_id UNIQUE` (Kolom Baru) & `needs_review`:** Menghindari perubahan 2 tabel (`attendance_logs` + `attendance_history`), menghindari tambahan operasi tulis index `UNIQUE` saat insert/arsip, menghindari query baca/update tambahan serta kerumitan UI `needs_review`, dan menghindari beban verifikasi manual admin.
