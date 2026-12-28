import { Router } from "express";
import { saveOrder } from "../lists.js";
import { day, found, id, integer, oneOf, pastOrToday, text } from "../validate.js";
import { deleteUnusedPhotos, ownPhoto } from "./photos.js";

const SLOTS = ["breakfast", "lunch", "dinner", "snack"];

function readMeal(body) {
  return [
    oneOf(body.slot, SLOTS, "Meal time"),
    text(body.name, "Name", { max: 80, required: true }),
    text(body.portion, "Portion", { max: 60 }),
    integer(body.calories, "Calories", { max: 10_000 }),
    integer(body.protein, "Protein", { max: 1000 }),
    body.only_on ? day(body.only_on) : null,
  ];
}

export function mealRoutes(db) {
  const router = Router();

  router.get("/meals", async (req, res) => {
    const date = day(req.query.date);
    const [meals, totals] = await Promise.all([
      db.query(
        `SELECT id, slot, name, portion, calories, protein, photo_id, only_on,
           ARRAY(SELECT user_id FROM meal_logs WHERE meal_id = meals.id AND day = $1) AS done_by
         FROM meals
         WHERE archived_at IS NULL AND (only_on IS NULL OR only_on = $1)
         ORDER BY position, id`,
        [date],
      ),
      db.query(
        `SELECT user_id, sum(calories)::int AS calories, sum(protein)::int AS protein
         FROM meal_logs WHERE day = $1 GROUP BY user_id`,
        [date],
      ),
    ]);
    res.json({ meals, totals });
  });

  router.post("/meals", async (req, res) => {
    const values = readMeal(req.body);
    const photoId = await ownPhoto(db, req.body.photo_id, req.user.id);
    const [meal] = await db.query(
      `INSERT INTO meals (slot, name, portion, calories, protein, only_on, photo_id, position)
       SELECT $1, $2, $3, $4, $5, $6, $7, coalesce(max(position), 0) + 1 FROM meals
       RETURNING id`,
      [...values, photoId],
    );
    res.status(201).json(meal);
  });

  router.patch("/meals/:id", async (req, res) => {
    const mealId = id(req.params.id);
    const date = day(req.body.date);
    const values = readMeal(req.body);
    const before = found(await db.query("SELECT photo_id FROM meals WHERE id = $1 AND archived_at IS NULL", [mealId]));
    const changesPhoto = req.body.photo_id !== undefined && req.body.photo_id !== before.photo_id;
    const photoId = changesPhoto ? await ownPhoto(db, req.body.photo_id, req.user.id) : before.photo_id;

    await db.tx(async (query) => {
      await query(
        `UPDATE meals SET slot = $2, name = $3, portion = $4, calories = $5, protein = $6, only_on = $7, photo_id = $8
         WHERE id = $1`,
        [mealId, ...values, photoId],
      );
      // Corrects the day being viewed; other days keep the numbers they were ticked with.
      await query("UPDATE meal_logs SET calories = $3, protein = $4 WHERE meal_id = $1 AND day = $2", [
        mealId, date, req.body.calories, req.body.protein,
      ]);
    });
    if (changesPhoto && before.photo_id) await deleteUnusedPhotos(db, before.photo_id);
    res.json({ ok: true });
  });

  router.delete("/meals/:id", async (req, res) => {
    const mealId = id(req.params.id);
    const [meal] = await db.query("SELECT photo_id FROM meals WHERE id = $1 AND archived_at IS NULL", [mealId]);
    if (meal) {
      await db.query("UPDATE meals SET archived_at = now(), photo_id = NULL WHERE id = $1", [mealId]);
      if (meal.photo_id) await deleteUnusedPhotos(db, meal.photo_id);
    }
    res.json({ ok: true });
  });

  router.put("/meals/order", async (req, res) => {
    const date = day(req.body.date);
    const slot = oneOf(req.body.slot, SLOTS, "Meal time");
    await db.tx(async (query) => {
      const rows = await query(
        `SELECT id FROM meals
         WHERE slot = $1 AND archived_at IS NULL AND (only_on IS NULL OR only_on = $2) FOR UPDATE`,
        [slot, date],
      );
      await saveOrder(query, "meals", rows.map((row) => row.id), req.body.ids);
    });
    res.json({ ok: true });
  });

  router.put("/meals/:id/done/:day", async (req, res) => {
    const mealId = id(req.params.id);
    const date = pastOrToday(req.params.day);
    found(
      await db.query(
        "SELECT id FROM meals WHERE id = $1 AND archived_at IS NULL AND (only_on IS NULL OR only_on = $2)",
        [mealId, date],
      ),
    );
    await db.query(
      `INSERT INTO meal_logs (user_id, meal_id, day, calories, protein)
       SELECT $1, id, $3, calories, protein FROM meals WHERE id = $2
       ON CONFLICT DO NOTHING`,
      [req.user.id, mealId, date],
    );
    res.json({ ok: true });
  });

  router.delete("/meals/:id/done/:day", async (req, res) => {
    await db.query("DELETE FROM meal_logs WHERE user_id = $1 AND meal_id = $2 AND day = $3", [
      req.user.id, id(req.params.id), day(req.params.day),
    ]);
    res.json({ ok: true });
  });

  return router;
}
