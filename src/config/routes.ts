export type AppRole = "admin" | "guru" | "siswa";

export type AppActiveNav =
  | "data-presensi"
  | "jadwal-agenda"
  | "izin-dispensasi"
  | "siswa-guru"
  | "rekap"
  | "pengaturan"
  | "profil-siswa"
  | "login";

export interface RouteMeta {
  path: string;
  label: string;
  activeNav: AppActiveNav;
  allowedRoles: readonly AppRole[];
}

export const APP_ROUTES: readonly RouteMeta[] = [
  {
    path: "/",
    label: "Data Presensi",
    activeNav: "data-presensi",
    allowedRoles: ["admin"],
  },
  {
    path: "/izin-dispensasi",
    label: "Kelola Izin & Dispensasi",
    activeNav: "izin-dispensasi",
    allowedRoles: ["admin"],
  },
  {
    path: "/pengaturan",
    label: "Pengaturan Sistem",
    activeNav: "pengaturan",
    allowedRoles: ["admin"],
  },
  {
    path: "/siswa-guru",
    label: "Data Siswa",
    activeNav: "siswa-guru",
    allowedRoles: ["admin"],
  },
  {
    path: "/jadwal",
    label: "Jadwal & Agenda",
    activeNav: "jadwal-agenda",
    allowedRoles: ["admin", "guru"],
  },
  {
    path: "/login",
    label: "Login",
    activeNav: "login",
    allowedRoles: ["admin", "guru", "siswa"],
  },
  {
    path: "/rekapitulasi",
    label: "Rekapitulasi & PDF",
    activeNav: "rekap",
    allowedRoles: ["admin"],
  },
  {
    path: "/profil-siswa",
    label: "Profil Siswa",
    activeNav: "profil-siswa",
    allowedRoles: ["admin", "guru", "siswa"],
  },
];

export function getRouteByPath(pathname: string): RouteMeta | undefined {
  const normalized = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  return APP_ROUTES.find((route) => route.path === normalized);
}
