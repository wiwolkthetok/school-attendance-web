export interface PengaturanValues {
  jamBuka: string;
  jamMasuk: string;
  jamToleransi: string;
  jamPulang: string;
  jamTutupPulang: string;
  spWali: string;
  spBk: string;
  poinAlpa: string;
}

export type PengaturanPreset = "resmi" | "hadir" | "telat" | "pulang";
