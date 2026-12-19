export type CivitasRole = "siswa" | "guru" | "admin";

export interface CivitasItem {
  id: string;
  name: string;
  role: CivitasRole | string;
  tag?: string;
  className?: string;
  category?: string;
  rfidUid?: string;
  gender?: string;
  nisn?: string;
  phone?: string;
  points?: number;
}
