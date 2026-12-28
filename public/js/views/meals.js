import { api } from "../api.js";
import { addButton, confirmDialog, openForm } from "../dialogs.js";
import { h } from "../dom.js";
import { photoUrl } from "../photo.js";
import { avatar, dateBar, editButtons, moved, othersDone, setDone, textButton, tick } from "../shared.js";

const SLOTS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snack", "Snacks"]];
const MEAL_FIELDS = [
  { name: "name", label: "Meal", max: 80, required: true, placeholder: "Chicken rice" },
  { name: "slot", label: "When", options: SLOTS, half: true },
  { name: "repeat", label: "Repeat", options: [["daily", "Every day"], ["once", "Only this day"]], half: true },
  { name: "portion", label: "Portion", max: 60, placeholder: "1 plate" },
  { name: "calories", label: "Calories (kcal)", type: "number", min: 0, max: 10000, required: true, half: true },
  { name: "protein", label: "Protein (g)", type: "number", min: 0, max: 1000, required: true, half: true },
  { name: "photo_id", label: "Photo (optional)", type: "photo" },
];

let isEditing = false;

export async function load(date) {
  return api("GET", `/meals?date=${date}`);
}

export function view(ctx, data) {
  function toggleEditing() {
    isEditing = !isEditing;
    ctx.redraw();
  }
  return [
    dateBar(ctx),
    h("section", { class: "card totals", "aria-label": "Eaten today" }, ctx.users.map((user) => {
      const total = data.totals.find((row) => row.user_id === user.id) ?? { calories: 0, protein: 0 };
      return h("div", { class: "total" }, avatar(ctx, user.id),
        h("div", {},
          h("strong", {}, user.name),
          h("p", {}, h("b", {}, total.calories.toLocaleString("en-GB")), " kcal"),
          h("p", {}, h("b", {}, total.protein), " g protein")));
    })),
    h("section", { class: "card" },
      h("div", { class: "card-head" },
        h("div", {}, h("h2", {}, "Meal list"), h("p", { class: "muted" }, "Tick what you ate. You share the list and tick separately.")),
        data.meals.length > 0 && textButton(isEditing ? "Finish" : "Edit", toggleEditing, "edit-meals", isEditing)),
      SLOTS.map((slot) => slotSection(ctx, data, slot))),
  ];
}

function slotSection(ctx, data, [slot, label]) {
  const meals = data.meals.filter((meal) => meal.slot === slot);
  return h("div", { class: "slot" },
    h("div", { class: "slot-head" }, h("h3", {}, label), addButton("Add", () => mealForm(ctx, { slot }), `add-${slot}`)),
    meals.length === 0
      ? h("p", { class: "empty" }, "Nothing here yet.")
      : h("ul", { class: "items" }, meals.map((meal, index) => mealRow(ctx, data, meals, meal, index))));
}

function mealRow(ctx, data, meals, meal, index) {
  function toggle(done) {
    setDone(ctx, meal, done);
    let total = data.totals.find((row) => row.user_id === ctx.user.id);
    if (!total) data.totals.push((total = { user_id: ctx.user.id, calories: 0, protein: 0 }));
    total.calories += done ? meal.calories : -meal.calories;
    total.protein += done ? meal.protein : -meal.protein;
    ctx.save(done ? "PUT" : "DELETE", `/meals/${meal.id}/done/${ctx.date}`, undefined, { reload: true });
  }
  function move(from, to) {
    const next = moved(meals, from, to);
    data.meals = [...data.meals.filter((item) => item.slot !== meal.slot), ...next];
    ctx.save("PUT", "/meals/order", { slot: meal.slot, date: ctx.date, ids: next.map((item) => item.id) });
  }
  async function remove() {
    if (!(await confirmDialog(`Delete ${meal.name} for both of you? Days you already ticked keep their totals.`))) return;
    data.meals = data.meals.filter((item) => item !== meal);
    ctx.save("DELETE", `/meals/${meal.id}`);
  }

  return h("li", { class: "item" },
    !isEditing && tick(ctx, meal, toggle),
    meal.photo_id && h("img", { class: "thumb", src: photoUrl(meal.photo_id), alt: "", loading: "lazy" }),
    h("div", { class: "item-main" },
      h("strong", {}, meal.name),
      meal.portion && h("span", { class: "amount" }, meal.portion),
      meal.only_on && h("span", { class: "tag" }, "This day only"),
      h("p", { class: "muted" }, `${meal.calories.toLocaleString("en-GB")} kcal · ${meal.protein} g protein`)),
    isEditing ? editButtons(meals, index, { move, remove, edit: () => mealForm(ctx, meal) }) : othersDone(ctx, meal));
}

function mealForm(ctx, meal) {
  openForm({
    title: meal.id ? `Edit ${meal.name}` : "Add a meal",
    fields: MEAL_FIELDS,
    values: { ...meal, repeat: meal.only_on ? "once" : "daily" },
    onSubmit({ repeat, ...values }) {
      const body = { ...values, only_on: repeat === "once" ? ctx.date : null, date: ctx.date };
      return meal.id ? ctx.saveForm("PATCH", `/meals/${meal.id}`, body) : ctx.saveForm("POST", "/meals", body);
    },
  });
}
