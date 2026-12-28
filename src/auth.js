import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router } from "express";
import { HttpError, found, text } from "./validate.js";

const MAX_USERS = 2;
const SIGNUP_LOCK = 4202;
const SESSION_DAYS = 60;
const COOKIE = "session";
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60_000;

const scryptAsync = promisify(scrypt);
const sha256 = (value) => createHash("sha256").update(value).digest();
const tokenHash = (token) => sha256(token).toString("hex");

async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}

async function passwordMatches(password, stored) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, "hex"), 64), Buffer.from(hash, "hex"));
}

function readPassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 200) {
    throw new HttpError(400, "Password must be 8 to 200 characters.");
  }
  return value;
}

function readToken(req) {
  const cookies = (req.headers.cookie ?? "").split(";").map((part) => part.trim());
  return cookies.find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}

// Slows down password guessing. Kept in memory, so a restart clears it.
function createLimiter() {
  const failures = new Map();
  return {
    check(key) {
      const entry = failures.get(key);
      if (entry && entry.until < Date.now()) failures.delete(key);
      else if (entry?.count >= MAX_FAILURES) {
        throw new HttpError(429, "Too many wrong attempts. Please wait 15 minutes and try again.");
      }
    },
    fail(key) {
      for (const [other, { until }] of failures) if (until < Date.now()) failures.delete(other);
      const count = (failures.get(key)?.count ?? 0) + 1;
      failures.set(key, { count, until: Date.now() + FAILURE_WINDOW_MS });
    },
    clear: (key) => failures.delete(key),
  };
}

export function createAuth(db, { signupCode }) {
  const router = Router();
  const limiter = createLimiter();
  const decoyHash = hashPassword(randomBytes(16).toString("hex"));

  const cookieOptions = (req) => ({ httpOnly: true, sameSite: "lax", secure: req.secure, path: "/" });

  async function startSession(req, res, userId) {
    const token = randomBytes(32).toString("base64url");
    await db.query("DELETE FROM sessions WHERE expires_at < now()", []);
    await db.query(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
      [tokenHash(token), userId, SESSION_DAYS],
    );
    res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_DAYS * 86_400_000 });
  }

  async function loadUser(req, res, next) {
    const token = readToken(req);
    if (token) {
      const [user] = await db.query(
        `SELECT users.id, username, display_name AS name
         FROM sessions JOIN users ON users.id = user_id
         WHERE token_hash = $1 AND expires_at > now()`,
        [tokenHash(token)],
      );
      req.user = user;
    }
    next();
  }

  function requireUser(req, res, next) {
    if (!req.user) throw new HttpError(401, "Please log in.");
    next();
  }

  router.get("/me", async (req, res) => {
    const [{ count }] = await db.query("SELECT count(*)::int AS count FROM users", []);
    res.json({ user: req.user ?? null, canSignUp: count < MAX_USERS });
  });

  router.post("/signup", async (req, res) => {
    const limitKey = `signup ${req.ip}`;
    limiter.check(limitKey);
    if (!signupCode) throw new HttpError(403, "Set SIGNUP_CODE in the .env file and restart the site first.");
    if (!timingSafeEqual(sha256(String(req.body.code ?? "")), sha256(signupCode))) {
      limiter.fail(limitKey);
      throw new HttpError(403, "That sign-up code is not right.");
    }
    const username = text(req.body.username, "Username", { max: 30, required: true }).toLowerCase();
    if (!/^[a-z0-9._-]+$/.test(username)) {
      throw new HttpError(400, "Username can use letters, numbers, dots, dashes and underscores only.");
    }
    const name = text(req.body.name, "Name", { max: 30, required: true });
    const passwordHash = await hashPassword(readPassword(req.body.password));

    const user = await db.tx(async (query) => {
      // The lock stops two sign-ups at the same moment from both taking the last place.
      await query("SELECT pg_advisory_xact_lock($1)", [SIGNUP_LOCK]);
      const users = await query("SELECT username FROM users", []);
      if (users.length >= MAX_USERS) throw new HttpError(403, "Both accounts already exist.");
      if (users.some((other) => other.username === username)) throw new HttpError(409, "That username is taken.");
      return found(
        await query("INSERT INTO users (username, display_name, password_hash) VALUES ($1, $2, $3) RETURNING id", [
          username, name, passwordHash,
        ]),
      );
    });
    await startSession(req, res, user.id);
    res.status(201).json({ ok: true });
  });

  router.post("/login", async (req, res) => {
    const username = text(req.body.username, "Username", { max: 30, required: true }).toLowerCase();
    const password = typeof req.body.password === "string" ? req.body.password.slice(0, 200) : "";
    const limitKey = `login ${req.ip} ${username}`;
    limiter.check(limitKey);
    const [user] = await db.query("SELECT id, password_hash FROM users WHERE username = $1", [username]);
    // The decoy makes an unknown username take as long as a wrong password.
    const matches = await passwordMatches(password, user?.password_hash ?? (await decoyHash));
    if (!user || !matches) {
      limiter.fail(limitKey);
      throw new HttpError(401, "Wrong username or password.");
    }
    limiter.clear(limitKey);
    await startSession(req, res, user.id);
    res.json({ ok: true });
  });

  router.post("/logout", async (req, res) => {
    const token = readToken(req);
    if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash(token)]);
    res.clearCookie(COOKIE, cookieOptions(req));
    res.json({ ok: true });
  });

  return { router, loadUser, requireUser };
}
