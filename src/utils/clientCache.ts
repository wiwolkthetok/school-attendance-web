/** Shared client cache keys and cleanup helpers for login, registration, and logout. */
export const CLIENT_DATA_CACHE_KEYS = [
  "civitas_data_cache",
  "dashboard_metrics_cache",
  "rekap_cache",
  "schedules_cache",
  "permissions_cache",
] as const;

export function clearClientDataCaches(): void {
  try {
    for (const key of CLIENT_DATA_CACHE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {}
}

export async function clearPrivateHtmlCaches(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys.map(async (key) => {
        const cache = await caches.open(key);
        const reqs = await cache.keys();
        await Promise.all(
          reqs.map((req) => {
            const p = new URL(req.url).pathname;
            const keep =
              p.startsWith("/_astro/") ||
              p.startsWith("/assets/") ||
              p.startsWith("/icons/") ||
              p.startsWith("/favicon") ||
              p.startsWith("/manifest") ||
              p === "/offline.html" ||
              p === "/pwa-init.js" ||
              p === "/login";
            return keep ? Promise.resolve(false) : cache.delete(req);
          }),
        );
      }),
    );
  } catch {}
}
