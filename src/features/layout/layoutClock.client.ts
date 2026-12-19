export function updateClock() {
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  };
  const timeParts = new Intl.DateTimeFormat("id-ID", options)
    .format(now)
    .replace(/\./g, ":");

  const clockElement = document.getElementById("liveClockDisplay");
  if (clockElement) {
    clockElement.textContent = timeParts + " WIB";
  }

  const wibParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const currentHour = Number(wibParts.find((p) => p.type === "hour")?.value || 0) % 24;
  const currentMinute = Number(wibParts.find((p) => p.type === "minute")?.value || 0);
  let hoursLeft = 23 - currentHour;
  let minutesLeft = 60 - currentMinute;
  if (minutesLeft === 60) {
    minutesLeft = 0;
  } else {
    hoursLeft -= 1;
  }
  const resetCountdownEl = document.getElementById("resetCountdown");
  if (resetCountdownEl) {
    if (hoursLeft >= 0) {
      resetCountdownEl.textContent = `Reset dlm ${hoursLeft}j ${minutesLeft}m`;
    } else {
      resetCountdownEl.textContent = "Reset Selesai (23:00)";
    }
  }
}

export function showToast(
  message: string,
  type: "success" | "warning" | "error" | "info" = "info",
) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const toast = document.createElement("div");
  const colors = {
    success: "bg-emerald-600 text-white shadow-emerald-500/30",
    warning: "bg-amber-500 text-white shadow-amber-500/30",
    error: "bg-rose-600 text-white shadow-rose-500/30",
    info: "bg-blue-600 text-white shadow-blue-500/30",
  };
  toast.className = `pointer-events-auto px-4 py-3 rounded-2xl shadow-xl font-bold text-xs flex items-center gap-2 animate-toast transition-all duration-300 ${colors[type]}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-10px)";
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

export function initLayoutClock() {
  (window as any).showToast = showToast;
  setInterval(updateClock, 1000);
  updateClock();
}
