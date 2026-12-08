import { REKAP_REPORT_TEMPLATE } from "../config/rekapReportTemplate";

export interface RekapStudentItem {
  isHoliday?: boolean;
  nisn?: string | number;
  name?: string;
  className?: string;
  time?: string;
  status: string;
  ptsText: string;
}

export interface RekapPdfDocData {
  studentItems: RekapStudentItem[];
  hadirCount: number;
  telatCount: number;
  izinCount: number;
  bolosCount: number;
  alpaCount: number;
  liburCount: number;
  isTodayHoliday: boolean;
  kName: string;
  kNip: string;
  wName: string;
  wNip: string;
  dateStr: string;
  deptLabel: string;
  classLabel: string;
  timeLabel: string;
}

export interface GenerateRekapPdfOptions {
  docData: RekapPdfDocData;
  genDept: string;
  genClass: string;
  genTime: string;
}

/**
 * Menyusun dan mengunduh file PDF rekapitulasi presensi resmi menggunakan jsPDF + autoTable.
 */
export function generateRekapPdfFile({
  docData,
  genDept,
  genClass,
  genTime,
}: GenerateRekapPdfOptions): void {
  const jsPdfLib = (window as any).jspdf?.jsPDF || (window as any).jsPDF;
  if (!jsPdfLib) {
    throw new Error("Pustaka pembuat PDF sedang dimuat, silakan coba sesaat lagi.");
  }

  const {
    studentItems,
    hadirCount,
    telatCount,
    izinCount,
    bolosCount,
    alpaCount,
    liburCount,
    isTodayHoliday,
    kName,
    kNip,
    wName,
    wNip,
    dateStr,
    deptLabel,
    classLabel,
    timeLabel,
  } = docData;

  const doc = new jsPdfLib({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const runAutoTable = (options: any) => {
    if (typeof (doc as any).autoTable === "function") {
      (doc as any).autoTable(options);
    } else if (typeof (window as any).jspdf?.autoTable === "function") {
      (window as any).jspdf.autoTable(doc, options);
    } else if (typeof (window as any).autoTable === "function") {
      (window as any).autoTable(doc, options);
    }
  };

  // Kop Surat Resmi
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(REKAP_REPORT_TEMPLATE.organization, 105, 14, { align: "center" });
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(REKAP_REPORT_TEMPLATE.schoolName, 105, 20, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(REKAP_REPORT_TEMPLATE.accreditation, 105, 25, { align: "center" });
  doc.text(REKAP_REPORT_TEMPLATE.address, 105, 29, { align: "center" });
  doc.text(REKAP_REPORT_TEMPLATE.contact, 105, 33, { align: "center" });
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.8);
  doc.line(14, 36, 196, 36);
  doc.setLineWidth(0.2);
  doc.line(14, 37.2, 196, 37.2);

  // Judul & Parameter Filter Dokumen
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(REKAP_REPORT_TEMPLATE.documentTitle, 105, 43, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `SASARAN: ${deptLabel} (${classLabel})   •   PERIODE: ${timeLabel}`,
    105,
    48,
    { align: "center" },
  );
  doc.setFontSize(8);
  doc.text(
    `Nomor: ${REKAP_REPORT_TEMPLATE.documentNumber}   •   Hari / Tanggal: ${dateStr}`,
    105,
    52,
    { align: "center" },
  );

  // Kotak Ringkasan 4 Metrik Presensi Utama
  const col4Header = isTodayHoliday
    ? REKAP_REPORT_TEMPLATE.summaryHeaders.libur
    : REKAP_REPORT_TEMPLATE.summaryHeaders.alpaBolos;
  const col4Value = isTodayHoliday
    ? `${liburCount} Siswa`
    : alpaCount > 0
      ? `${bolosCount} Bolos, ${alpaCount} Alpa`
      : `${bolosCount} Siswa`;

  runAutoTable({
    startY: 55,
    margin: { left: 14, right: 14 },
    theme: "grid",
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      halign: "center",
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [71, 85, 105],
      fontStyle: "bold",
      fontSize: 7.5,
    },
    columnStyles: {
      0: { cellWidth: 45.5 },
      1: { cellWidth: 45.5 },
      2: { cellWidth: 45.5 },
      3: { cellWidth: 45.5 },
    },
    head: [
      [
        REKAP_REPORT_TEMPLATE.summaryHeaders.hadir,
        REKAP_REPORT_TEMPLATE.summaryHeaders.terlambat,
        REKAP_REPORT_TEMPLATE.summaryHeaders.izin,
        col4Header,
      ],
    ],
    body: [
      [
        `${hadirCount} Siswa`,
        `${telatCount} Siswa`,
        `${izinCount} Siswa`,
        col4Value,
      ],
    ],
    bodyStyles: {
      fontStyle: "bold",
      fontSize: 9,
      textColor: [15, 23, 42],
    },
  });

  // Judul Tabel Rincian
  const tableStartY = (doc as any).lastAutoTable?.finalY
    ? (doc as any).lastAutoTable.finalY + 6
    : 68;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const realCount = studentItems.filter((it: any) => !it.isHoliday).length;
  doc.text(
    `Rincian Data Kehadiran (${realCount} Data):`,
    14,
    tableStartY,
  );

  // Map Rows for Table (7 Kolom Ramping & Presisi)
  const emptyMsg = isTodayHoliday
    ? "Hari ini adalah hari libur sekolah. Tidak ada rekaman presensi."
    : genTime === "today"
      ? "Tidak ada rekaman presensi siswa untuk hari ini."
      : "Tidak ada rekaman arsip presensi siswa pada periode ini.";
  let pdfRowNum = 0;
  const tableBody: any[] = studentItems.length
    ? studentItems.map((item) => {
        if (item.isHoliday) {
          return [
            {
              content: String(item.name || "Hari Libur Sekolah"),
              colSpan: 7,
              styles: {
                halign: "center",
                fontStyle: "bold",
                fillColor: [240, 249, 255],
                textColor: [12, 74, 110],
              },
            },
          ];
        }
        pdfRowNum++;
        return [
          String(pdfRowNum),
          String(item.nisn),
          String(item.name || "-"),
          String(item.className || "-"),
          String(item.time),
          String(item.status),
          String(item.ptsText),
        ];
      })
    : [["-", "-", emptyMsg, "-", "-", "-", "-"]];

  runAutoTable({
    startY: tableStartY + 2.5,
    margin: { left: 14, right: 14, bottom: 18 },
    theme: "grid",
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
      fontSize: 8,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 8, halign: "center" },
      1: { cellWidth: 26, halign: "center" },
      2: { cellWidth: 52 },
      3: { cellWidth: 22, halign: "center" },
      4: { cellWidth: 28, halign: "center" },
      5: { cellWidth: 24, halign: "center" },
      6: { cellWidth: 22, halign: "center" },
    },
    head: [[...REKAP_REPORT_TEMPLATE.tableHeaders]],
    body: tableBody,
  });

  // Signatures (Tanda Tangan Pejabat)
  let sigY = (doc as any).lastAutoTable?.finalY
    ? (doc as any).lastAutoTable.finalY + 12
    : 220;
  if (sigY > 240) {
    doc.addPage();
    sigY = 28;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(REKAP_REPORT_TEMPLATE.signatures.leftIntro, 20, sigY);
  doc.text(
    `${REKAP_REPORT_TEMPLATE.signatures.city}, ${dateStr}`,
    135,
    sigY,
  );
  doc.text(REKAP_REPORT_TEMPLATE.signatures.leftRole, 20, sigY + 5);
  doc.text(REKAP_REPORT_TEMPLATE.signatures.rightRole, 135, sigY + 5);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(wName, 20, sigY + 28);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text(wNip, 20, sigY + 32);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(kName, 135, sigY + 28);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text(kNip, 135, sigY + 32);

  // Footer Dokumen Formal pada setiap halaman
  const pageCount =
    typeof (doc as any).getNumberOfPages === "function"
      ? (doc as any).getNumberOfPages()
      : (doc as any).internal?.getNumberOfPages?.() || 1;
  for (let pageIdx = 1; pageIdx <= pageCount; pageIdx++) {
    doc.setPage(pageIdx);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(REKAP_REPORT_TEMPLATE.footerText, 14, 287);
    doc.text(`Halaman ${pageIdx} dari ${pageCount}`, 196, 287, {
      align: "right",
    });
  }

  // Simpan Berkas PDF Vektor (tanggal nama file standar WIB)
  const deptSlug = genDept.toUpperCase();
  const classSlug =
    genClass === "all" ? "Semua_Kelas" : genClass.replace(/\s+/g, "_");
  const timeSlug = genTime.toUpperCase();
  const todayFileStr = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });
  const filename = `${REKAP_REPORT_TEMPLATE.filePrefix}_${deptSlug}_${classSlug}_${timeSlug}_${todayFileStr}.pdf`;

  doc.save(filename);
}
