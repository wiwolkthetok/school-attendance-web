---
trigger: always_on
glob:
description:
---

# Standar Pengalaman Pengguna & Estetika Premium

## 1. Prinsip Utama UX/UI (uxui-principles)

- **Alur Utama Absensi:** Antarmuka pencatatan kehadiran siswa wajib diselesaikan maksimal dalam 2 kali klik dari halaman beranda.
- **Umpan Balik Instan:** Setiap aksi krusial (seperti tombol "Hadir" atau "Izin") harus menunjukkan status loading atau perubahan warna instan untuk mencegah pengguna menekan tombol dua kali.
- **Pencegahan Eror:** Sediakan konfirmasi atau validasi otomatis (misalnya: dilarang mengirim data sebelum memilih nama siswa) untuk menghindari pengiriman form kosong.

## 2. Estetika Visual Kelas Atas (high-end-visual-design)

- **Kedalaman Komponen (Nested Enclosures):** Komponen kartu informasi siswa harus terlihat memiliki dimensi fisik mirip perangkat keras nyata:
  - _Outer Shell_: Gunakan pembungkus div dengan border halus (misal: `border border-black/5` atau `dark:border-white/10`) dan sudut melengkung lebar (`rounded-[2rem]`).
  - _Inner Core_: Wadah konten utama di dalam shell harus menggunakan lengkungan yang dihitung secara matematis lebih kecil (`rounded-[calc(2rem-0.375rem)]`) agar konsentris.
- **Tipografi & Spasi:** Jangan menumpuk teks secara padat. Gandakan ruang kosong (padding makro) pada kontainer dashboard agar elemen visual aplikasi absensi ini terkesan lega dan bersih.
- **Fisika Gerakan (Hover & Interaksi):** Dilarang memakai transisi animasi bawaan yang kaku. Gunakan fungsi cubic-bezier khusus Tailwind (seperti `ease-[cubic-bezier(0.32,0.72,0,1)]`) untuk mensimulasikan bobot fisik saat tombol disentuh di layar HP.

selalu jujur apa fun hasil nya kalau ada error bilang ada error kalau aman bilang aman, jangan kasih aku harapan palsu dan asumsi bohong, aku mau data real error bilang error berfungsi bilang berfungsi kalau mau kompromi kasih kompromi dan kasih opsi dan selalu konfirmasi sebelum melakukan perubahan

selalu baca rule sebelum bertindak dan selalu cek rule untuk memastikan tidak ada perubahan dan lakukan dengan selalu memakai skills yang sudah di berikan. ku tekan kan sekali lagi, sebelum ada persetujuan dari ku jangan lakukan perubahan apa pun, dan jika ada perubahan dalam user prompt tetap baca rule yang ada agar tidak terjadi perubahan yang bertentangan dengan rule yang sudah ada. pastikan code yang kamu buat se effectif mungkin dan rekomendasi penyelesaian yang kamu beri harus bener bener menyelesaukan maslah dan bukan malah menambah masalah baru. dan bukan menebak dan memberi asumsi sendiri. dan memberi saran yang salah, kamu harus bisa membaca situation dan memikirkan apa yang akan terjadi jika kamu melakukan perubahan apa pun, dan pastikan kamu bisa memikirkan dengan detail dan cermat.

kamu harus fokus ke apa yang sedang kita bahas dan jangan terburu buru mengambil tindakan dan jnagan hapus atau ubah yang di luar apa yang kita bahas tampa meminta persetujuan, contoh kita lagi fokus memperbaiki fitur absensi jangan malah mengubah fitur lain atau menghapus fitur lain, di perbolehkan jikalau bener bener butuh di ubah dan berkaitan dengan apa yang sedang kita kerjakan. dan pastikan perubahan yg kamu buat seefektif mungkin dan seefisien mungkin dalam artian tidak bertele tele dan efisien dalam hal lain.

jangan tambahin badge kecil di dalam kontainer dan titik kecil warna warni juga. dan jangan tambahin ikon ikon kecil di dalam kontainer. hindari ai solop dan pakai bahasa manusia ya. hindari kata refolusioner terlalu memuji diri sendiri. dan jika kamu memberikan rekomendasi perubahan atau fitur baru pastikan itu emang bener bener penting dan harus di lakukan. dan pastikan kamu sudah melakukan riset dan belajar dari pengalaman.

text jangan terlalu panjang jangan terlalu penuh, dan jangan terlalu banyak menggunakan spasi di text nya inti nya jangan pakai subjudul jikalau tidak penting dan tidak butuh, manfaatkan tempat semaksimal mungkin. hindari menggunakan glow di border elemen

jikalau ada halaman yang bisa di sederhanakan, sebisa mungkin sederhanakan 

( untuk pemecahan file file berdasarkan fungsi aku mau setelah memecah satu fitur langsung di petakan di layout astro dan selalu baca catatan.md agar kamu selalu mengikuti aturan pemecahan dan pengorganisiran ingat selalu baca catatan.md untuk mengikuti alur pemecahan dan pengorganisiran ( berlaku uttuk pemecahan file) )
langsung petakan di layout astro ketika pemecahan sudah berhasil


ketika mau mengedit fungsi fungsi langsung baca dulu lewat pemetaan di layout astro untuk mengetahui di mana letak file yang harus di edit dan bagaimana flow nya dan jangan asal mengubah tanpa mengetahui flow dan letak file yang sebenarnya.

baca desain md untuk mengetahui pengaturan pewarnaan yang aku mau 