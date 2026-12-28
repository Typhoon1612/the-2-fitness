import { fileURLToPath } from "node:url";
import express from "express";
import { createAuth } from "./auth.js";
import { mealRoutes } from "./routes/meals.js";
import { photoRoutes } from "./routes/photos.js";
import { postRoutes } from "./routes/posts.js";
import { progressRoutes } from "./routes/progress.js";
import { workoutRoutes } from "./routes/workout.js";
import { HttpError } from "./validate.js";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));

function securityHeaders(req, res, next) {
  res.set({
    "Content-Security-Policy":
      "default-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  next();
}

// Another website must not be able to change data using a logged-in visitor's cookie.
function sameOriginOnly(req, res, next) {
  const site = req.get("Sec-Fetch-Site");
  if (!["GET", "HEAD"].includes(req.method) && site && site !== "same-origin") {
    throw new HttpError(403, "This request came from another website.");
  }
  next();
}

export function createApp(db, config) {
  const app = express();
  const auth = createAuth(db, config);
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", "loopback, uniquelocal");

  app.use(securityHeaders);
  app.use(express.static(PUBLIC_DIR));

  const api = express.Router();
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  api.use(sameOriginOnly, express.json({ limit: "100kb" }), auth.loadUser);
  api.use((req, res, next) => {
    req.body ??= {};
    next();
  });
  api.use(auth.router);
  api.use(auth.requireUser);
  api.get("/users", async (req, res) => {
    res.json(await db.query("SELECT id, display_name AS name FROM users ORDER BY id", []));
  });
  api.use(workoutRoutes(db), photoRoutes(db), mealRoutes(db), postRoutes(db), progressRoutes(db));
  api.use(() => {
    throw new HttpError(404, "Not found.");
  });
  app.use("/api", api);

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status ?? 500;
    if (status >= 500) console.error(error);
    const message =
      status === 413 ? "That file is too big (8 MB at most)."
      : error instanceof HttpError ? error.message
      : status < 500 ? "That request could not be read."
      : "Something went wrong. Please try again.";
    res.status(status).json({ error: message });
  });
  return app;
}
