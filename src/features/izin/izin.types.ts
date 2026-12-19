export type PermissionCategory = "sakit" | "dispensasi" | "keluarga" | "izin";
export type PermissionStatus = "Menunggu" | "Disetujui" | "Selesai" | "Ditolak";

export interface PermissionItem {
  id: string;
  studentId?: string;
  name: string;
  className?: string;
  gender?: string;
  category: PermissionCategory | string;
  categoryLabel?: string;
  title?: string;
  startDate: string;
  endDate?: string;
  daysCount?: number;
  status: PermissionStatus | string;
  attachmentNote?: string;
  photoProof?: string;
}

export interface PermissionStudent {
  id: string;
  name: string;
  role?: string;
  category?: string;
  className?: string;
  gender?: string;
}
