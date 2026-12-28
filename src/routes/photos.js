import express, { Router } from "express";
import { HttpError, found, uuid } from "../validate.js";

const MAX_SIZE = "8mb";

// Checks the first bytes of the file, because the declared type can be anything.
function detectType(data) {
  if (!Buffer.isBuffer(data)) return null;
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from("\x89PNG\r\n\x1a\n", "latin1"))) return "image/png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function ownPhoto(db, value, userId) {
  if (value === null || value === undefined) return null;
  const photo = found(await db.query("SELECT id FROM photos WHERE id = $1 AND user_id = $2", [uuid(value), userId]));
  return photo.id;
}

// Removes photos nothing points at. The day's grace covers a photo uploaded for a form still being filled in.
export async function deleteUnusedPhotos(db, photoId = null) {
  await db.query(
    `DELETE FROM photos
     WHERE (id = $1 OR ($1::uuid IS NULL AND created_at < now() - interval '1 day'))
       AND NOT EXISTS (SELECT FROM posts WHERE photo_id = photos.id)
       AND NOT EXISTS (SELECT FROM meals WHERE photo_id = photos.id)`,
    [photoId],
  );
}

export function photoRoutes(db) {
  const router = Router();

  router.post("/photos", express.raw({ type: "image/*", limit: MAX_SIZE }), async (req, res) => {
    const type = detectType(req.body);
    if (!type) throw new HttpError(400, "Please choose a JPEG, PNG or WebP photo.");
    const [photo] = await db.query("INSERT INTO photos (user_id, mime_type, data) VALUES ($1, $2, $3) RETURNING id", [
      req.user.id, type, req.body,
    ]);
    res.status(201).json(photo);
  });

  router.get("/photos/:id", async (req, res) => {
    const photo = found(await db.query("SELECT mime_type, data FROM photos WHERE id = $1", [uuid(req.params.id)]));
    res.set("Cache-Control", "private, max-age=31536000, immutable").type(photo.mime_type).send(Buffer.from(photo.data));
  });

  return router;
}
