/**
 * Pusat konfigurasi teks & kop surat laporan rekapitulasi presensi.
 * Edit file ini untuk mengubah teks pada file PDF maupun pratinjau cetak.
 */
export const REKAP_REPORT_TEMPLATE = {
  organization: "LEMBAGA PENDIDIKAN MA'ARIF NU LAMPUNG TENGAH",
  schoolName: "SMK MA'ARIF 01 PADANG RATU",
  accreditation: "Status Terakreditasi | NSS: 322120205001 | NPSN: 10802050",
  address:
    "Alamat: Jl. Raya Padang Ratu No. 01, Kec. Padang Ratu, Kab. Lampung Tengah, Kode Pos 34176",
  contact:
    "Website: smkmaarifpadangratu.sch.id • Email: smkmaarifpadangratu@gmail.com",
  documentTitle: "BERITA ACARA REKAPITULASI PRESENSI & KEDISIPLINAN SISWA",
  documentNumber: "421.5/091/SMK-MR/2026",
  summaryHeaders: {
    hadir: "HADIR TEPAT WAKTU",
    terlambat: "TERLAMBAT",
    izin: "IZIN / DISPENSASI",
    libur: "LIBUR SEKOLAH",
    alpaBolos: "ALPA / BOLOS",
    alpaBolosPrint: "BELUM ABSEN / ALPA",
  },
  tableHeaders: [
    "No",
    "NISN",
    "Nama Siswa",
    "Kelas",
    "Waktu Presensi",
    "Status",
    "Poin",
  ],
  signatures: {
    city: "Padang Ratu",
    leftIntro: "Mengetahui,",
    leftRole: "Waka Bidang Kesiswaan",
    rightRole: "Kepala SMK Ma'arif Padang Ratu",
  },
  footerText: "Dokumen Sah Sistem Presensi Terintegrasi SI-HADIR IoT",
  filePrefix: "Laporan_Presensi_SMK_Maarif",
} as const;
