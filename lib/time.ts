const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// Candidate spacings between labelled ticks on the time axis.
const STEPS = [
  5 * MIN, 15 * MIN, 30 * MIN,
  HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 7 * DAY, 30 * DAY,
];

/**
 * Returns tick timestamps between `from` and `to` (ms).
 * We pick the smallest step that keeps labels at least `minGapPx` apart.
 */
export function makeTicks(from: number, to: number, msPerPx: number, minGapPx = 90) {
  const step = STEPS.find((s) => s / msPerPx >= minGapPx) ?? STEPS[STEPS.length - 1];
  const ticks: number[] = [];
  const offset = new Date().getTimezoneOffset() * MIN; // so ticks land on local midnight/hours
  let t = Math.ceil((from - offset) / step) * step + offset;
  for (; t <= to; t += step) ticks.push(t);
  return { ticks, step };
}

export function formatTick(t: number, step: number) {
  const d = new Date(t);
  if (step >= DAY) {
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  }
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  // Show the date at midnight so you always know which day you are looking at.
  if (d.getHours() === 0 && d.getMinutes() === 0) {
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  }
  return time;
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
