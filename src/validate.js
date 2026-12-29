export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalid = (message) => new HttpError(400, message);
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

export function day(value) {
  const valid = typeof value === "string" && /^[12]\d{3}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value));
  // The second check refuses days such as 30 February, which would roll over to March.
  if (!valid || new Date(value).toISOString().slice(0, 10) !== value) throw invalid("Choose a real date.");
  return value;
}

export function found(rows, message = "Not found. It may have been deleted, so please refresh.") {
  if (rows.length === 0) throw new HttpError(404, message);
  return rows[0];
}
