import { Router } from "express";
import { saveOrder } from "../lists.js";
import { HttpError, day, found, id, oneOf, pastOrToday, text } from "../validate.js";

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

export function workoutRoutes(db) {
  const router = Router();

  router.get("/workout", async (req, res) => {
    const date = day(req.query.date);
    const [plans, exercises, schedule, checkins, texts] = await Promise.all([
      db.query("SELECT id, name, label, summary, minutes, guidance FROM plans ORDER BY position", []),
      db.query(
        `SELECT id, plan_id, name, category, sets, reps, focus, note,
           ARRAY(SELECT user_id FROM exercise_logs WHERE exercise_id = exercises.id AND day = $1) AS done_by
         FROM exercises WHERE archived_at IS NULL ORDER BY position, id`,
        [date],
      ),
      db.query("SELECT weekday, activity, is_rest FROM weekly_schedule ORDER BY weekday", []),
      db.query("SELECT user_id FROM checkins WHERE day = $1", [date]),
      db.query("SELECT body FROM site_texts WHERE key = 'priorities'", []),
    ]);
    res.json({
      plans: plans.map((plan) => ({ ...plan, exercises: exercises.filter((item) => item.plan_id === plan.id) })),
      schedule,
      checkins: checkins.map((row) => row.user_id),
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

  router.put("/exercises/:id/done/:day", async (req, res) => {
    const exerciseId = id(req.params.id);
    const date = pastOrToday(req.params.day);
    found(await db.query("SELECT id FROM exercises WHERE id = $1 AND archived_at IS NULL", [exerciseId]));
    await db.query("INSERT INTO exercise_logs (user_id, exercise_id, day) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
      req.user.id, exerciseId, date,
    ]);
    res.json({ ok: true });
  });

  router.delete("/exercises/:id/done/:day", async (req, res) => {
    await db.query("DELETE FROM exercise_logs WHERE user_id = $1 AND exercise_id = $2 AND day = $3", [
      req.user.id, id(req.params.id), day(req.params.day),
    ]);
    res.json({ ok: true });
  });

  router.put("/checkins/:day", async (req, res) => {
    await db.query("INSERT INTO checkins (user_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
      req.user.id, pastOrToday(req.params.day),
    ]);
    res.json({ ok: true });
  });

  router.delete("/checkins/:day", async (req, res) => {
    await db.query("DELETE FROM checkins WHERE user_id = $1 AND day = $2", [req.user.id, day(req.params.day)]);
    res.json({ ok: true });
  });

  router.put("/schedule", async (req, res) => {
    const { days } = req.body;
    if (!Array.isArray(days) || days.length !== 7) throw new HttpError(400, "The schedule needs all 7 days.");
    const rows = days.map((entry, index) => [
      index + 1,
      text(entry?.activity, "Activity", { max: 60, required: true }),
      entry.is_rest === true,
    ]);
    await db.tx(async (query) => {
      for (const row of rows) {
        await query("UPDATE weekly_schedule SET activity = $2, is_rest = $3 WHERE weekday = $1", row);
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
