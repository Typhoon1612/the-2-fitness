// Days are "YYYY-MM-DD" text in the visitor's own time zone.
const pad = (number) => String(number).padStart(2, "0");
const parse = (day) => new Date(`${day}T00:00:00Z`);
const format = (day, options) => parse(day).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });

export function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(day, count) {
  return new Date(parse(day).getTime() + count * 86_400_000).toISOString().slice(0, 10);
}

export const weekdayOf = (day) => parse(day).getUTCDay() || 7;
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const longDay = (day) => format(day, { weekday: "long", day: "numeric", month: "long" });
export const shortDay = (day) => format(day, { day: "numeric", month: "short" });

export function timeAgo(timestamp) {
  const minutes = Math.floor((Date.now() - new Date(timestamp)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(timestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
