import { Router } from "express";
import { HttpError, found, id, integer, oneOf, text } from "../validate.js";
import { deleteUnusedPhotos, ownPhoto } from "./photos.js";

const SLOTS = ["breakfast", "lunch", "dinner", "snack"];
const MAX_FOODS = 30;
const MAX_SERVINGS = 100;

function readMeal(body) {
  return [
    oneOf(body.slot, SLOTS, "Meal time"),
    text(body.name, "Name", { max: 80, required: true }),
    integer(body.calories ?? 0, "Calories", { max: 10_000 }),
  ];
}

function readFoods(foods = []) {
  if (!Array.isArray(foods) || foods.length > MAX_FOODS) {
    throw new HttpError(400, `A meal can have up to ${MAX_FOODS} foods.`);
  }
  if (new Set(foods.map((food) => food?.id)).size !== foods.length) {
    throw new HttpError(400, "Each food can be in a meal once. Change its servings instead.");
  }
  return foods.map((food) => {
    const servings = food?.servings;
    if (typeof servings !== "number" || !(servings > 0 && servings <= MAX_SERVINGS)) {
      throw new HttpError(400, `Servings must be more than 0 and at most ${MAX_SERVINGS}.`);
    }
    return { id: id(food.id), servings };
  });
}

async function saveFoods(query, mealId, foods) {
  await query("DELETE FROM meal_foods WHERE meal_id = $1", [mealId]);
  for (const [position, food] of foods.entries()) {
    found(
      await query(
        `INSERT INTO meal_foods (meal_id, food_id, servings, position)
         SELECT $1, id, $3, $4 FROM foods WHERE id = $2 RETURNING food_id`,
        [mealId, food.id, food.servings, position],
      ),
    );
  }
}

export function mealRoutes(db) {
  const router = Router();

  router.get("/meals", async (req, res) => {
    const [meals, mealFoods, foods] = await Promise.all([
      db.query(
        "SELECT id, slot, name, photo_id, calories FROM meals WHERE archived_at IS NULL ORDER BY position, id",
        [],
      ),
      db.query(
        `SELECT meal_id, foods.id, name, serving, calories, servings
         FROM meal_foods JOIN foods ON foods.id = food_id ORDER BY position`,
        [],
      ),
      db.query("SELECT id, name, serving, calories FROM foods WHERE archived_at IS NULL ORDER BY lower(name)", []),
    ]);
    res.json({
      foods,
      meals: meals.map((meal) => {
        const items = mealFoods.filter((food) => food.meal_id === meal.id);
        const sum = items.reduce((total, food) => total + food.calories * food.servings, 0);
        return { ...meal, foods: items, calories: items.length ? Math.round(sum) : meal.calories };
      }),
    });
  });

  router.post("/meals", async (req, res) => {
    const values = readMeal(req.body);
    const foods = readFoods(req.body.foods);
    const photoId = await ownPhoto(db, req.body.photo_id, req.user.id);
    const meal = await db.tx(async (query) => {
      const [row] = await query(
        `INSERT INTO meals (slot, name, calories, photo_id, position)
         SELECT $1, $2, $3, $4, coalesce(max(position), 0) + 1 FROM meals
         RETURNING id`,
        [...values, photoId],
      );
      await saveFoods(query, row.id, foods);
      return row;
    });
    res.status(201).json(meal);
  });

  router.patch("/meals/:id", async (req, res) => {
    const mealId = id(req.params.id);
    const values = readMeal(req.body);
    const foods = readFoods(req.body.foods);
    const before = found(await db.query("SELECT photo_id FROM meals WHERE id = $1 AND archived_at IS NULL", [mealId]));
    const changesPhoto = req.body.photo_id !== undefined && req.body.photo_id !== before.photo_id;
    const photoId = changesPhoto ? await ownPhoto(db, req.body.photo_id, req.user.id) : before.photo_id;

    await db.tx(async (query) => {
      await query("UPDATE meals SET slot = $2, name = $3, calories = $4, photo_id = $5 WHERE id = $1", [
        mealId, ...values, photoId,
      ]);
      await saveFoods(query, mealId, foods);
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

  return router;
}
