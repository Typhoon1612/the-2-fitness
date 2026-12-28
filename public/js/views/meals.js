import { api } from "../api.js";
import { addButton, openForm } from "../dialogs.js";
import { h, iconButton } from "../dom.js";
import { foodPicker } from "../food-picker.js";
import { photoUrl } from "../photo.js";

const SLOTS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snack", "Snacks"]];
const kcal = (number) => `${number.toLocaleString("en-GB")} kcal`;

export const load = () => api("GET", "/meals");

export function view(ctx, data) {
  const total = data.meals.reduce((sum, meal) => sum + meal.calories, 0);
  return h("div", { class: "narrow" },
    h("div", { class: "page-head" }, h("h1", {}, "Meals"), data.meals.length > 0 && h("p", { class: "meal-total" }, h("b", {}, kcal(total)), " in all")),
    SLOTS.map((slot) => slotCard(ctx, data, slot)),
    foodsCard(ctx, data));
}

function slotCard(ctx, data, [slot, label]) {
  const meals = data.meals.filter((meal) => meal.slot === slot);
  return h("section", { class: "card", "aria-label": label },
    h("div", { class: "slot-head" }, h("h2", {}, label), addButton("Add", () => mealForm(ctx, data, { slot }), `add-${slot}`)),
    meals.length === 0
      ? h("p", { class: "empty" }, "Nothing here yet.")
      : h("ul", { class: "items" }, meals.map((meal) => mealRow(ctx, data, meal))));
}

function mealRow(ctx, data, meal) {
  const foods = meal.foods.map((food) => (food.servings === 1 ? food.name : `${food.name} × ${food.servings}`));
  return h("li", { class: "item meal" },
    meal.photo_id && h("img", { class: "meal-photo", src: photoUrl(meal.photo_id), alt: "", loading: "lazy" }),
    h("div", { class: "item-main" },
      h("strong", {}, meal.name),
      foods.length > 0 && h("p", { class: "muted" }, foods.join(", ")),
      h("p", { class: "meal-calories" }, kcal(meal.calories))),
    iconButton("edit", `Edit ${meal.name}`, { key: `edit-${meal.id}`, onclick: () => mealForm(ctx, data, meal) }));
}

function mealForm(ctx, data, meal) {
  openForm({
    title: meal.id ? `Edit ${meal.name}` : "Add a meal",
    fields: [
      { name: "photo_id", label: "Photo (optional)", type: "photo" },
      { name: "name", label: "Meal", max: 80, required: true, placeholder: "Lunch at the mamak" },
      { name: "slot", label: "When", options: SLOTS },
      { name: "food", control: (value) => foodPicker(data.foods, value) },
    ],
    values: { ...meal, food: { foods: meal.foods ?? [], calories: meal.calories ?? 0 } },
    onSubmit({ food, ...values }) {
      const body = { ...values, ...food };
      return meal.id ? ctx.saveForm("PATCH", `/meals/${meal.id}`, body) : ctx.saveForm("POST", "/meals", body);
    },
    remove: meal.id && {
      question: `Delete ${meal.name} for both of you?`,
      run: () => ctx.saveForm("DELETE", `/meals/${meal.id}`),
    },
  });
}

/* ---------- The foods that calories are worked out from ---------- */

function foodsCard(ctx, { foods }) {
  return h("section", { class: "card" },
    h("details", { key: "foods" },
      h("summary", { class: "foods-summary" }, h("h2", {}, "Food list"), h("span", { class: "muted" }, `${foods.length} foods`)),
      h("p", { class: "muted" }, "Calories are estimates from Malaysia's Ministry of Health and the USDA. Edit a food to match what you eat."),
      h("div", { class: "button-row" }, addButton("Add food", () => foodForm(ctx, {}), "add-food")),
      h("ul", { class: "items" }, foods.map((food) => h("li", { class: "item" },
        h("div", { class: "item-main" }, h("strong", {}, food.name), h("p", { class: "muted" }, `${food.serving} · ${kcal(food.calories)}`)),
        iconButton("edit", `Edit ${food.name}`, { key: `edit-food-${food.id}`, onclick: () => foodForm(ctx, food) }))))));
}

function foodForm(ctx, food) {
  openForm({
    title: food.id ? `Edit ${food.name}` : "Add a food",
    fields: [
      { name: "name", label: "Food", max: 80, required: true },
      { name: "serving", label: "One serving", max: 60, required: true, half: true, placeholder: "1 plate" },
      { name: "calories", label: "Calories per serving", type: "number", min: 0, max: 10000, required: true, half: true },
    ],
    values: food,
    onSubmit: (values) => (food.id ? ctx.saveForm("PATCH", `/foods/${food.id}`, values) : ctx.saveForm("POST", "/foods", values)),
    remove: food.id && {
      question: `Delete ${food.name} from the food list? Meals that use it keep their calories.`,
      run: () => ctx.saveForm("DELETE", `/foods/${food.id}`),
    },
  });
}
