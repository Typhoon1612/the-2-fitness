import { Router } from "express";
import { countStreak, weekdayOf } from "../streak.js";
import { HttpError, addDays, day, id, integer, oneOf, text } from "../validate.js";

// Each query counts per user between $1 and $2.
const METRICS = {
  active_days: "SELECT user_id, count(*)::int AS count FROM active_days WHERE day BETWEEN $1 AND $2 GROUP BY user_id",
  exercises: "SELECT user_id, count(*)::int AS count FROM exercise_logs WHERE day BETWEEN $1 AND $2 GROUP BY user_id",
  meals: "SELECT user_id, count(*)::int AS count FROM meal_logs WHERE day BETWEEN $1 AND $2 GROUP BY user_id",
};

export function progressRoutes(db) {
  const router = Router();

  router.get("/progress", async (req, res) => {
    const today = day(req.query.date);
    const [users, activeDays, schedule, challenges] = await Promise.all([
      db.query("SELECT id FROM users ORDER BY id", []),
      db.query("SELECT user_id, day FROM active_days WHERE day <= $1", [today]),
      db.query("SELECT weekday FROM weekly_schedule WHERE is_rest", []),
      db.query("SELECT id, title, metric, target, starts_on, ends_on FROM challenges ORDER BY ends_on DESC, id DESC", []),
    ]);
    const restWeekdays = new Set(schedule.map((row) => row.weekday));
    const monday = addDays(today, 1 - weekdayOf(today));

    res.json({
      week: Array.from({ length: 7 }, (_, index) => addDays(monday, index)),
      people: users.map((user) => {
        const days = activeDays.filter((row) => row.user_id === user.id).map((row) => row.day);
        return {
          user_id: user.id,
          streak: countStreak(days, restWeekdays, today),
          this_week: days.filter((value) => value >= monday),
          this_month: days.filter((value) => value.startsWith(today.slice(0, 7))).length,
        };
      }),
      challenges: await Promise.all(
        challenges.map(async (challenge) => ({
          ...challenge,
          progress: await db.query(METRICS[challenge.metric], [challenge.starts_on, challenge.ends_on]),
        })),
      ),
    });
  });

  router.post("/challenges", async (req, res) => {
    const startsOn = day(req.body.starts_on, "Start date");
    const endsOn = day(req.body.ends_on, "End date");
    if (endsOn < startsOn) throw new HttpError(400, "The end date must be after the start date.");
    const [challenge] = await db.query(
      "INSERT INTO challenges (title, metric, target, starts_on, ends_on) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [
        text(req.body.title, "Title", { max: 80, required: true }),
        oneOf(req.body.metric, Object.keys(METRICS), "Goal type"),
        integer(req.body.target, "Target", { min: 1, max: 10_000 }),
        startsOn,
        endsOn,
      ],
    );
    res.status(201).json(challenge);
  });

  router.delete("/challenges/:id", async (req, res) => {
    await db.query("DELETE FROM challenges WHERE id = $1", [id(req.params.id)]);
    res.json({ ok: true });
  });

  return router;
}
