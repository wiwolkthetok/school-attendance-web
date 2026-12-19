export interface DashboardStudent {
  id?: string;
  name?: string;
  role?: string;
  className?: string;
  category?: string;
  rfidUid?: string;
  gender?: string;
}

export interface DashboardAttendanceLog {
  studentId?: string;
  rfidUid?: string;
  name?: string;
  role?: string;
  className?: string;
  gender?: string;
  type?: string;
  status?: string;
  time?: string;
}

export interface DashboardPermission {
  studentId?: string;
  category?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
}

export interface DashboardSettings {
  jamMasuk?: string;
  jamToleransi?: string;
}
