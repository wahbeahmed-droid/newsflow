const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Short time for a block: "3:41 PM" today, "Dec 25 · 3:41 PM" on other days. */
export function formatBlockTime(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  if (sameDay) return time;
  return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " · " + time;
}

export function formatFull(iso: string) {
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "5m ago", "3h ago", "2d ago" */
export function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < MIN) return "just now";
  if (diff < HOUR) return Math.floor(diff / MIN) + "m ago";
  if (diff < DAY) return Math.floor(diff / HOUR) + "h ago";
  return Math.floor(diff / DAY) + "d ago";
}

/** Turn an ISO time into the "YYYY-MM-DDTHH:mm" text a datetime-local box expects (local time). */
export function toLocalInput(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const TIME = { MIN, HOUR, DAY };
