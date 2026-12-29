import { Router } from "express";
import { HttpError, day, found, id, oneOf, text } from "../validate.js";

const RECENT_DAYS = 14;
const DAY_LOCK = 4203;
const CATEGORIES = ["cardio", "strength", "core"];

function readExercise(body) {
  return [
    text(body.name, "Name", { max: 80, required: true }),
    oneOf(body.category, CATEGORIES, "Category"),
    text(body.sets, "Sets", { max: 20 }),
    text(body.reps, "Reps / time", { max: 40 }),
    text(body.focus, "Focus", { max: 80 }),
    text(body.note, "Note", { max: 1000 }),
  ];
}

// ids must be exactly the current list, or someone changed it in the meantime.
async function saveOrder(query, table, currentIds, ids) {
  const same =
    Array.isArray(ids) &&
    ids.length === currentIds.length &&
    new Set(ids).size === ids.length &&
    ids.every((exerciseId) => currentIds.includes(exerciseId));
  if (!same) throw new HttpError(409, "The list changed while you were editing. Please refresh and try again.");
  for (const [index, exerciseId] of ids.entries()) {
    await query(`UPDATE ${table} SET position = $1 WHERE id = $2`, [index + 1, exerciseId]);
  }
}

export function workoutRoutes(db) {
  const router = Router();

  router.get("/workout", async (req, res) => {
    const date = day(req.query.day);
    const [plans, exercises, schedule, texts, dayExercises, recentDays] = await Promise.all([
      db.query("SELECT id, name, label, summary, minutes, guidance FROM plans ORDER BY position", []),
      db.query(
        `SELECT id, plan_id, name, category, sets, reps, focus, note
         FROM exercises WHERE archived_at IS NULL ORDER BY position, id`,
        [],
      ),
      db.query("SELECT weekday, activity FROM weekly_schedule ORDER BY weekday", []),
      db.query("SELECT body FROM site_texts WHERE key = 'priorities'", []),
      db.query(
        "SELECT id, name, category, sets, reps, focus, note FROM day_exercises WHERE day = $1 ORDER BY position, id",
        [date],
      ),
      db.query(
        `SELECT day, string_agg(name, ', ' ORDER BY position, id) AS names
         FROM day_exercises GROUP BY day ORDER BY day DESC LIMIT $1`,
        [RECENT_DAYS],
      ),
    ]);
    const [previous] = await db.query("SELECT max(day) AS day FROM day_exercises WHERE day < $1", [date]);
    res.json({
      day: { date, exercises: dayExercises, previous: previous.day },
      recentDays,
      plans: plans.map((plan) => ({ ...plan, exercises: exercises.filter((item) => item.plan_id === plan.id) })),
      schedule,
      priorities: texts[0]?.body ?? "",
    });
  });

  router.patch("/plans/:id", async (req, res) => {
    found(
      await db.query("UPDATE plans SET label = $2, summary = $3, minutes = $4, guidance = $5 WHERE id = $1 RETURNING id", [
        id(req.params.id),
        text(req.body.label, "Label", { max: 40 }),
        text(req.body.summary, "Summary", { max: 120 }),
        text(req.body.minutes, "Minutes", { max: 20 }),
        text(req.body.guidance, "Reminders", { max: 2000 }),
      ]),
    );
    res.json({ ok: true });
  });

  router.put("/plans/:id/order", async (req, res) => {
    const planId = id(req.params.id);
    await db.tx(async (query) => {
      const rows = await query("SELECT id FROM exercises WHERE plan_id = $1 AND archived_at IS NULL FOR UPDATE", [planId]);
      await saveOrder(query, "exercises", rows.map((row) => row.id), req.body.ids);
    });
    res.json({ ok: true });
  });

  router.post("/plans/:id/exercises", async (req, res) => {
    const planId = id(req.params.id);
    const values = readExercise(req.body);
    found(await db.query("SELECT id FROM plans WHERE id = $1", [planId]));
    const [exercise] = await db.query(
      `INSERT INTO exercises (plan_id, name, category, sets, reps, focus, note, position)
       SELECT $1, $2, $3, $4, $5, $6, $7, coalesce(max(position), 0) + 1 FROM exercises WHERE plan_id = $1
       RETURNING id`,
      [planId, ...values],
    );
    res.status(201).json(exercise);
  });

  router.patch("/exercises/:id", async (req, res) => {
    found(
      await db.query(
        `UPDATE exercises SET name = $2, category = $3, sets = $4, reps = $5, focus = $6, note = $7
         WHERE id = $1 AND archived_at IS NULL RETURNING id`,
        [id(req.params.id), ...readExercise(req.body)],
      ),
    );
    res.json({ ok: true });
  });

  router.delete("/exercises/:id", async (req, res) => {
    await db.query("UPDATE exercises SET archived_at = now() WHERE id = $1 AND archived_at IS NULL", [id(req.params.id)]);
    res.json({ ok: true });
  });

  /* ---------- Workouts by day ---------- */

  // Fills an empty day with a copy of a plan or of an earlier day.
  router.post("/days/:day/copy", async (req, res) => {
    const date = day(req.params.day);
    const [source, key] = req.body.plan_id
      ? ["exercises WHERE archived_at IS NULL AND plan_id = $2", id(req.body.plan_id)]
      : ["day_exercises WHERE day = $2", day(req.body.from_day)];
    await db.tx(async (query) => {
      // The lock stops a double tap, or both people at once, from filling the day twice.
      await query("SELECT pg_advisory_xact_lock($1)", [DAY_LOCK]);
      const existing = await query("SELECT id FROM day_exercises WHERE day = $1 LIMIT 1", [date]);
      if (existing.length) throw new HttpError(409, "This day already has a workout. Please refresh to see it.");
      const copied = await query(
        `INSERT INTO day_exercises (day, name, category, sets, reps, focus, note, position)
         SELECT $1, name, category, sets, reps, focus, note, position FROM ${source} RETURNING id`,
        [date, key],
      );
      found(copied, "There are no exercises to copy.");
    });
    res.status(201).json({ ok: true });
  });

  router.post("/days/:day/exercises", async (req, res) => {
    const [exercise] = await db.query(
      `INSERT INTO day_exercises (day, name, category, sets, reps, focus, note, position)
       SELECT $1, $2, $3, $4, $5, $6, $7, coalesce(max(position), 0) + 1 FROM day_exercises WHERE day = $1
       RETURNING id`,
      [day(req.params.day), ...readExercise(req.body)],
    );
    res.status(201).json(exercise);
  });

  router.put("/days/:day/order", async (req, res) => {
    const date = day(req.params.day);
    await db.tx(async (query) => {
      const rows = await query("SELECT id FROM day_exercises WHERE day = $1 FOR UPDATE", [date]);
      await saveOrder(query, "day_exercises", rows.map((row) => row.id), req.body.ids);
    });
    res.json({ ok: true });
  });

  router.delete("/days/:day", async (req, res) => {
    await db.query("DELETE FROM day_exercises WHERE day = $1", [day(req.params.day)]);
    res.json({ ok: true });
  });

  router.patch("/day-exercises/:id", async (req, res) => {
    found(
      await db.query(
        `UPDATE day_exercises SET name = $2, category = $3, sets = $4, reps = $5, focus = $6, note = $7
         WHERE id = $1 RETURNING id`,
        [id(req.params.id), ...readExercise(req.body)],
      ),
    );
    res.json({ ok: true });
  });

  router.delete("/day-exercises/:id", async (req, res) => {
    await db.query("DELETE FROM day_exercises WHERE id = $1", [id(req.params.id)]);
    res.json({ ok: true });
  });

  router.put("/schedule", async (req, res) => {
    const { days } = req.body;
    if (!Array.isArray(days) || days.length !== 7) throw new HttpError(400, "The schedule needs all 7 days.");
    const rows = days.map((entry, index) => [
      index + 1,
      text(entry?.activity, "Activity", { max: 60, required: true }),
    ]);
    await db.tx(async (query) => {
      for (const row of rows) {
        await query("UPDATE weekly_schedule SET activity = $2 WHERE weekday = $1", row);
      }
    });
    res.json({ ok: true });
  });

  router.put("/priorities", async (req, res) => {
    await db.query(
      `INSERT INTO site_texts (key, body) VALUES ('priorities', $1)
       ON CONFLICT (key) DO UPDATE SET body = excluded.body`,
      [text(req.body.body, "Training priorities", { max: 4000 })],
    );
    res.json({ ok: true });
  });

  return router;
}
