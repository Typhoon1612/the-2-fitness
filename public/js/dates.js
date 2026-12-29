// Days are "YYYY-MM-DD" text in the visitor's own time zone.
const pad = (number) => String(number).padStart(2, "0");
const parse = (day) => new Date(`${day}T00:00:00Z`);

export function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const addDays = (day, count) => new Date(parse(day).getTime() + count * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (day) => parse(day).getUTCDay() || 7;

export function dayName(day) {
  const near = { [today()]: "Today", [addDays(today(), -1)]: "Yesterday", [addDays(today(), 1)]: "Tomorrow" };
  return near[day] ?? shortDay(day);
}

export const shortDay = (day) =>
  parse(day).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
