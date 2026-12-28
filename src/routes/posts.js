import { Router } from "express";
import { HttpError, day, found, id, text } from "../validate.js";
import { deleteUnusedPhotos, ownPhoto } from "./photos.js";

const PAGE_SIZE = 10;
const MAX_ID = 2_147_483_647;

// Written on the server from the ticks, so the badge always matches what was really done.
async function describeWorkout(db, userId, date) {
  const [{ count }] = await db.query(
    "SELECT count(*)::int AS count FROM exercise_logs WHERE user_id = $1 AND day = $2",
    [userId, date],
  );
  if (count > 0) return `${count} ${count === 1 ? "exercise" : "exercises"} done`;
  const [checkin] = await db.query(
    `SELECT activity FROM checkins JOIN weekly_schedule ON weekday = extract(isodow FROM day)
     WHERE user_id = $1 AND day = $2`,
    [userId, date],
  );
  return checkin ? `${checkin.activity} done` : "";
}

export function postRoutes(db) {
  const router = Router();

  router.get("/posts", async (req, res) => {
    const before = req.query.before === undefined ? MAX_ID : id(req.query.before);
    const rows = await db.query(
      `SELECT id, user_id, caption, photo_id, workout_note, created_at,
         ARRAY(SELECT user_id FROM post_likes WHERE post_id = posts.id) AS liked_by
       FROM posts WHERE id < $1 ORDER BY id DESC LIMIT $2`,
      [before, PAGE_SIZE + 1],
    );
    const posts = rows.slice(0, PAGE_SIZE);
    const comments = await db.query(
      "SELECT id, post_id, user_id, body, created_at FROM post_comments WHERE post_id = ANY($1::int[]) ORDER BY id",
      [posts.map((post) => post.id)],
    );
    res.json({
      posts: posts.map((post) => ({ ...post, comments: comments.filter((comment) => comment.post_id === post.id) })),
      hasMore: rows.length > PAGE_SIZE,
    });
  });

  router.post("/posts", async (req, res) => {
    const caption = text(req.body.caption, "Caption", { max: 2000 });
    const photoId = await ownPhoto(db, req.body.photo_id, req.user.id);
    if (!caption && !photoId) throw new HttpError(400, "Add a photo or write something first.");
    const note = req.body.workout_day ? await describeWorkout(db, req.user.id, day(req.body.workout_day)) : "";
    const [post] = await db.query(
      "INSERT INTO posts (user_id, caption, photo_id, workout_note) VALUES ($1, $2, $3, $4) RETURNING id",
      [req.user.id, caption, photoId, note],
    );
    res.status(201).json(post);
  });

  router.patch("/posts/:id", async (req, res) => {
    const caption = text(req.body.caption, "Caption", { max: 2000 });
    const postId = id(req.params.id);
    const post = found(await db.query("SELECT photo_id FROM posts WHERE id = $1 AND user_id = $2", [postId, req.user.id]));
    if (!caption && !post.photo_id) throw new HttpError(400, "A post without a photo needs some text.");
    await db.query("UPDATE posts SET caption = $2 WHERE id = $1", [postId, caption]);
    res.json({ ok: true });
  });

  router.delete("/posts/:id", async (req, res) => {
    const post = found(
      await db.query("DELETE FROM posts WHERE id = $1 AND user_id = $2 RETURNING photo_id", [
        id(req.params.id), req.user.id,
      ]),
    );
    if (post.photo_id) await deleteUnusedPhotos(db, post.photo_id);
    res.json({ ok: true });
  });

  router.put("/posts/:id/like", async (req, res) => {
    const post = found(await db.query("SELECT id FROM posts WHERE id = $1", [id(req.params.id)]));
    await db.query("INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
      post.id, req.user.id,
    ]);
    res.json({ ok: true });
  });

  router.delete("/posts/:id/like", async (req, res) => {
    await db.query("DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2", [id(req.params.id), req.user.id]);
    res.json({ ok: true });
  });

  router.post("/posts/:id/comments", async (req, res) => {
    const body = text(req.body.body, "Comment", { max: 1000, required: true });
    const post = found(await db.query("SELECT id FROM posts WHERE id = $1", [id(req.params.id)]));
    const [comment] = await db.query(
      "INSERT INTO post_comments (post_id, user_id, body) VALUES ($1, $2, $3) RETURNING id",
      [post.id, req.user.id, body],
    );
    res.status(201).json(comment);
  });

  router.delete("/comments/:id", async (req, res) => {
    found(
      await db.query("DELETE FROM post_comments WHERE id = $1 AND user_id = $2 RETURNING id", [
        id(req.params.id), req.user.id,
      ]),
    );
    res.json({ ok: true });
  });

  return router;
}
