export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalid = (message) => new HttpError(400, message);
const DAY_MS = 86_400_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function text(value, label, { max = 200, required = false } = {}) {
  if (value !== undefined && value !== null && typeof value !== "string") throw invalid(`${label} must be text.`);
  const trimmed = (value ?? "").trim();
  if (required && !trimmed) throw invalid(`${label} is required.`);
  if (trimmed.length > max) throw invalid(`${label} must be ${max} characters or fewer.`);
  if (trimmed.includes("\0")) throw invalid(`${label} contains a character that cannot be saved.`);
  return trimmed;
}

export function integer(value, label, { min = 0, max = 100_000 } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw invalid(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}

export function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw invalid(`${label} must be one of: ${allowed.join(", ")}.`);
  return value;
}

export function id(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 2_147_483_647) throw new HttpError(404, "Not found.");
  return number;
}

export function uuid(value) {
  if (typeof value !== "string" || !UUID.test(value)) throw new HttpError(404, "Not found.");
  return value;
}

export function day(value, label = "Date") {
  const time = typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) ? Date.parse(value) : NaN;
  if (Number.isNaN(time) || toDay(time) !== value) throw invalid(`${label} must be a real date (YYYY-MM-DD).`);
  return value;
}

// The browser sends its own local date, which can be one day ahead of UTC.
export function pastOrToday(value) {
  if (Date.parse(day(value)) > Date.now() + DAY_MS) throw invalid("You cannot tick a day in the future.");
  return value;
}

export const toDay = (time) => new Date(time).toISOString().slice(0, 10);
export const addDays = (value, count) => toDay(Date.parse(value) + count * DAY_MS);

export function found(rows, message = "Not found. It may have been deleted, so please refresh.") {
  if (rows.length === 0) throw new HttpError(404, message);
  return rows[0];
}
