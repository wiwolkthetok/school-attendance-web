/**
 * Shared clean-line rubber stamp renderer for attendance & permission statuses.
 * Rect stamps fit dense table/feed rows; round stamps fit spacious cards & modals.
 */

export interface StampStyle {
  color: string;
  label: string;
}

const STAMP_THEME_MAP: Record<string, StampStyle> = {
  hadir: { color: "#047857", label: "HADIR" },
  disetujui: { color: "#047857", label: "DISETUJUI" },
  aktif: { color: "#047857", label: "AKTIF" },
  bolos: { color: "#be123c", label: "BOLOS" },
  ditolak: { color: "#be123c", label: "DITOLAK" },
  terlambat: { color: "#92400e", label: "TERLAMBAT" },
  menunggu: { color: "#92400e", label: "MENUNGGU" },
  sakit: { color: "#92400e", label: "SAKIT" },
  izin: { color: "#6d28d9", label: "IZIN" },
  dispensasi: { color: "#4338ca", label: "DISPENSASI" },
  pulang: { color: "#0369a1", label: "PULANG" },
  libur: { color: "#0369a1", label: "LIBUR" },
  alpa: { color: "#334155", label: "ALPA" },
  selesai: { color: "#334155", label: "SELESAI" },
  arsip: { color: "#334155", label: "ARSIP" },
  alumni: { color: "#334155", label: "ALUMNI" },
  belum: { color: "#475569", label: "BELUM" },
  nihil: { color: "#475569", label: "NIHIL" },
};

function escapeStampText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Resolves a semantic ink color and normalized uppercase label for a status.
 */
export function resolveStampStyle(
  label: string,
  statusKey?: string,
): StampStyle {
  const rawLabel = String(label || "HADIR").trim();
  const lookup = String(statusKey || rawLabel).trim().toLowerCase();

  for (const key of Object.keys(STAMP_THEME_MAP)) {
    if (lookup === key || lookup.includes(key)) {
      return {
        color: STAMP_THEME_MAP[key].color,
        label: rawLabel.toUpperCase(),
      };
    }
  }

  return {
    color: "#334155",
    label: rawLabel.toUpperCase(),
  };
}

/**
 * Renders a compact double-lined tilted rectangular stamp for dense lists & tables.
 */
export function renderRectStamp(
  label: string,
  statusKey?: string,
  extraClass = "",
): string {
  const { color, label: text } = resolveStampStyle(label, statusKey);
  const cls = extraClass ? `status-rect-stamp ${extraClass}` : "status-rect-stamp";
  return `<span class="${cls}" style="color:${color};">${escapeStampText(text)}</span>`;
}

/**
 * Renders a clean vector double-ring stamp with a tilted diagonal banner for wide cards & modals.
 */
export function renderRoundStamp(
  label: string,
  statusKey?: string,
  sizeClass = "w-16 h-16",
): string {
  const { color, label: text } = resolveStampStyle(label, statusKey);
  const len = text.length;
  const fontSize = len <= 5 ? 21 : len <= 7 ? 17.5 : len <= 9 ? 15 : 13.5;
  const tracking = len >= 8 ? "0.3" : "0.8";
  const safeText = escapeStampText(text);

  return `<span class="inline-flex items-center justify-center shrink-0 select-none ${sizeClass}" style="color:${color};" role="img" aria-label="Status ${safeText}"><svg viewBox="0 0 120 120" class="w-full h-full overflow-visible" aria-hidden="true"><g transform="rotate(-14 60 60)"><path d="M 108.66 39 A 53 53 0 0 0 11.34 39" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M 11.34 81 A 53 53 0 0 0 108.66 81" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M 100.36 39 A 45.5 45.5 0 0 0 19.64 39" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M 19.64 81 A 45.5 45.5 0 0 0 100.36 81" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><rect x="6" y="42" width="108" height="36" rx="2" fill="none" stroke="currentColor" stroke-width="2.6"/><rect x="9" y="45" width="102" height="30" rx="1" fill="none" stroke="currentColor" stroke-width="1"/><text x="60" y="61" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-weight="900" font-size="${fontSize}" letter-spacing="${tracking}">${safeText}</text></g></svg></span>`;
}
