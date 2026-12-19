export type ScheduleCategory = "kbm" | "rapat" | "lsp" | "khusus";

export interface ScheduleItem {
  id: string;
  title: string;
  category: ScheduleCategory | string;
  date: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  description?: string;
  visibility?: string;
  leadDays?: number;
}

export interface HolidayItem {
  id: string;
  startDate: string;
  endDate: string;
  label: string;
  isActive?: boolean;
}
