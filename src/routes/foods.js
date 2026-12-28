import { Router } from "express";
import { HttpError, found, id, integer, text } from "../validate.js";

const readFood = (body) => [
  text(body.name, "Food", { max: 80, required: true }),
  text(body.serving, "Serving", { max: 60, required: true }),
  integer(body.calories, "Calories", { max: 10_000 }),
];

async function unique(query) {
  try {
    return await query;
  } catch (error) {
    if (error.code === "23505") throw new HttpError(409, "That food is already in the list.");
    throw error;
  }
}

export function foodRoutes(db) {
  const router = Router();

  router.post("/foods", async (req, res) => {
    const [food] = await unique(
      db.query(
        "INSERT INTO foods (name, serving, calories) VALUES ($1, $2, $3) RETURNING id, name, serving, calories",
        readFood(req.body),
      ),
    );
    res.status(201).json(food);
  });

  router.patch("/foods/:id", async (req, res) => {
    found(
      await unique(
        db.query(
          `UPDATE foods SET name = $2, serving = $3, calories = $4
           WHERE id = $1 AND archived_at IS NULL RETURNING id`,
          [id(req.params.id), ...readFood(req.body)],
        ),
      ),
    );
    res.json({ ok: true });
  });

  // Archived rather than removed, so meals that use the food keep their calories.
  router.delete("/foods/:id", async (req, res) => {
    await db.query("UPDATE foods SET archived_at = now() WHERE id = $1 AND archived_at IS NULL", [id(req.params.id)]);
    res.json({ ok: true });
  });

  return router;
}
