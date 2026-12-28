import { api } from "./api.js";
import { h, iconButton } from "./dom.js";

const MAX_RESULTS = 6;

/*
  A form control: search for foods, set how many servings, and see the calories add up.
  A meal with no foods can have its calories typed in instead.
*/
export function foodPicker(allFoods, { foods, calories }) {
  const chosen = foods.map((food) => ({ ...food }));
  const search = h("input", { type: "text", placeholder: "Search, for example nasi lemak", "aria-label": "Search for a food", autocomplete: "off" });
  const results = h("div", { class: "food-results" });
  const rows = h("ul", { class: "food-rows" });
  const total = h("p", { class: "food-total", "aria-live": "polite" });
  const typed = h("input", { type: "number", min: 0, max: 10000, step: 1, inputmode: "numeric", value: foods.length ? "" : calories || "" });
  const typedField = h("label", { class: "field" }, h("span", { class: "field-label" }, "Or type the calories yourself (kcal)"), typed);

  function add(food) {
    const existing = chosen.find((item) => item.id === food.id);
    if (existing) existing.servings += 1;
    else chosen.push({ ...food, servings: 1 });
    search.value = "";
    showResults();
    showChosen();
    search.focus();
  }

  function showTotal() {
    const sum = chosen.reduce((amount, food) => amount + food.calories * (food.servings || 0), 0);
    total.textContent = `Total: ${Math.round(sum).toLocaleString("en-GB")} kcal`;
  }

  function showChosen() {
    rows.replaceChildren(...chosen.map((food, index) => {
      const amount = h("span", { class: "food-calories" });
      const showAmount = () => { amount.textContent = `${Math.round(food.calories * (food.servings || 0))} kcal`; };
      const servings = h("input", {
        type: "number", min: 0.1, max: 100, step: "any", required: true, inputmode: "decimal",
        "aria-label": `Servings of ${food.name}`, value: food.servings,
        oninput: () => { food.servings = Number(servings.value); showAmount(); showTotal(); },
      });
      showAmount();
      return h("li", {},
        h("div", { class: "item-main" }, h("strong", {}, food.name), h("span", { class: "muted small" }, food.serving)),
        h("span", { "aria-hidden": "true" }, "×"), servings, amount,
        iconButton("trash", `Remove ${food.name}`, { onclick: () => { chosen.splice(index, 1); showChosen(); } }));
    }));
    total.hidden = chosen.length === 0;
    typedField.hidden = chosen.length > 0;
    showTotal();
  }

  function matches() {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    return allFoods.filter((food) => words.every((word) => food.name.toLowerCase().includes(word))).slice(0, MAX_RESULTS);
  }

  function showResults() {
    const name = search.value.trim();
    const foundFoods = matches();
    const exact = foundFoods.some((food) => food.name.toLowerCase() === name.toLowerCase());
    results.replaceChildren(
      ...foundFoods.map((food) => h("button", { type: "button", onclick: () => add(food) },
        h("strong", {}, food.name), h("span", { class: "muted small" }, `${food.serving} · ${food.calories} kcal`))),
      ...(name && !exact ? [h("button", { type: "button", class: "new-food", onclick: () => showNewFood(name) }, `Add “${name}” as a new food`)] : []),
    );
  }

  function showNewFood(name) {
    const serving = h("input", { type: "text", maxlength: 60, placeholder: "1 plate" });
    const amount = h("input", { type: "number", min: 0, max: 10000, inputmode: "numeric" });
    const error = h("p", { class: "form-error", role: "alert" });
    const save = h("button", { type: "button", class: "button", onclick: saveFood }, "Add food");

    async function saveFood() {
      if (!serving.value.trim() || amount.value === "") {
        error.textContent = "Fill in the serving and its calories.";
        return;
      }
      save.disabled = true;
      try {
        const food = await api("POST", "/foods", { name, serving: serving.value, calories: Number(amount.value) });
        allFoods.push(food);
        add(food);
      } catch (problem) {
        error.textContent = problem.message;
        save.disabled = false;
      }
    }
    const panel = h("div", { class: "new-food-panel" },
      h("strong", {}, name),
      h("div", { class: "fields" },
        h("label", { class: "field half" }, h("span", { class: "field-label" }, "One serving"), serving),
        h("label", { class: "field half" }, h("span", { class: "field-label" }, "Calories per serving"), amount)),
      error, save);
    // Enter here adds the food instead of saving the whole meal.
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.target === save) return;
      event.preventDefault();
      if (!save.disabled) saveFood();
    });
    results.replaceChildren(panel);
    serving.focus();
  }

  search.addEventListener("input", showResults);
  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const [first] = matches();
    if (first) add(first);
  });
  showChosen();

  return {
    element: h("div", { class: "field" }, h("span", { class: "field-label" }, "What's in it"), rows, total, search, results, typedField),
    read: () => ({
      foods: chosen.map(({ id, servings }) => ({ id, servings })),
      calories: chosen.length ? 0 : Number(typed.value),
    }),
  };
}
