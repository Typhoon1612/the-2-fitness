import { api } from "../api.js";
import { addDays, dayName, shortDay, today, weekdayOf } from "../dates.js";
import { addButton, confirmDialog, openForm } from "../dialogs.js";
import { h, iconButton, toast } from "../dom.js";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CATEGORY_OPTIONS = [["strength", "Strength"], ["cardio", "Cardio"], ["core", "Core"]];
const PLAN_FIELDS = [
  { name: "label", label: "Label", max: 40 },
  { name: "summary", label: "Summary", max: 120 },
  { name: "minutes", label: "Minutes", max: 20 },
  { name: "guidance", label: "Training reminders", type: "textarea", rows: 5, max: 2000 },
];

let chosenDay = null; // null follows today, also after midnight.

export const load = () => api("GET", `/workout?day=${chosenDay ?? today()}`);

export function view(ctx, data) {
  return [
    dayCard(ctx, data),
    h("div", { class: "layout" },
      h("div", {}, data.plans.map((plan) => planCard(ctx, plan))),
      h("aside", {}, recentCard(ctx, data), scheduleCard(ctx, data), prioritiesCard(ctx, data))),
  ];
}

function showDay(ctx, day) {
  chosenDay = day === today() ? null : day;
  ctx.reload();
}

/* ---------- The chosen day ---------- */

function dayCard(ctx, { day, plans, schedule }) {
  const { date, exercises, previous } = day;
  const list = {
    title: dayName(date),
    exercises,
    addPath: `/days/${date}/exercises`,
    orderPath: `/days/${date}/order`,
    itemPath: "/day-exercises",
  };
  const step = (count) => showDay(ctx, addDays(chosenDay ?? today(), count));

  async function copy(event, source) {
    const buttons = event.currentTarget.parentElement.querySelectorAll("button");
    buttons.forEach((button) => { button.disabled = true; });
    try {
      await ctx.saveForm("POST", `/days/${date}/copy`, source);
    } catch (error) {
      toast(error.message);
      ctx.reload();
    }
  }
  async function clear() {
    if (!(await confirmDialog(`Remove the whole workout from ${dayName(date)}?`, "Remove"))) return;
    try {
      await ctx.saveForm("DELETE", `/days/${date}`);
    } catch (error) {
      toast(error.message);
    }
  }
  const copyButton = (label, source, key) =>
    h("button", { type: "button", class: "button", key, onclick: (event) => copy(event, source) }, label);

  return h("section", { class: "card", "aria-label": "Workout of the day" },
    h("div", { class: "day-bar" },
      iconButton("left", "Previous day", { key: "previous-day", onclick: () => step(-1) }),
      h("div", {},
        h("h1", {}, dayName(date)),
        h("input", {
          type: "date", "aria-label": "Go to a date", key: "date", value: date, min: "2000-01-01", max: "2999-12-31",
          onchange: (event) => event.target.validity.valid && event.target.value && showDay(ctx, event.target.value),
        })),
      iconButton("right", "Next day", { key: "next-day", onclick: () => step(1) })),
    h("p", { class: "muted day-plan" }, `${WEEKDAYS[weekdayOf(date) - 1]} is usually ${schedule[weekdayOf(date) - 1].activity}`),
    exercises.length > 0
      ? [
          exerciseList(ctx, list),
          h("div", { class: "button-row" },
            addButton("Add exercise", () => exerciseForm(ctx, list), "add-day"),
            h("button", { type: "button", class: "text-button delete", key: "clear-day", onclick: clear }, "Remove workout")),
        ]
      : h("div", { class: "empty-day" },
          h("p", {}, "No workout on this day. Leave it empty, or start from:"),
          h("div", { class: "button-row" },
            plans.filter((plan) => plan.exercises.length > 0).map((plan) => copyButton(plan.name, { plan_id: plan.id }, `copy-${plan.id}`)),
            previous && copyButton(`Same as ${shortDay(previous)}`, { from_day: previous }, "copy-previous"),
            addButton("Add exercise", () => exerciseForm(ctx, list), "add-day"))));
}

function recentCard(ctx, { recentDays, day }) {
  if (recentDays.length === 0) return null;
  return h("section", { class: "card" },
    h("h2", {}, "Workout days"),
    h("ul", { class: "recent" }, recentDays.map((entry) =>
      h("li", {}, h("button", {
        type: "button", key: `recent-${entry.day}`, "aria-current": entry.day === day.date ? "date" : null,
        onclick: () => { showDay(ctx, entry.day); window.scrollTo(0, 0); },
      }, h("strong", {}, dayName(entry.day)), h("span", { class: "muted" }, entry.names))))));
}

/* ---------- Plans ---------- */

function planCard(ctx, plan) {
  const count = (category) => plan.exercises.filter((exercise) => exercise.category === category).length;
  const facts = [
    plan.summary,
    plan.minutes && `${plan.minutes} min`,
    ...CATEGORY_OPTIONS.map(([key, label]) => count(key) > 0 && `${count(key)} ${label.toLowerCase()}`),
  ].filter(Boolean);

  const edit = () => openForm({
    title: `Edit ${plan.name}`, fields: PLAN_FIELDS, values: plan,
    onSubmit: (values) => ctx.saveForm("PATCH", `/plans/${plan.id}`, values),
  });

  const list = {
    title: plan.name,
    exercises: plan.exercises,
    addPath: `/plans/${plan.id}/exercises`,
    orderPath: `/plans/${plan.id}/order`,
    itemPath: "/exercises",
  };

  return h("section", { class: "card", "aria-label": plan.name },
    h("div", { class: "card-head" },
      h("div", {},
        h("h2", {}, plan.name, plan.label && h("span", { class: "pill" }, plan.label)),
        h("p", { class: "muted" }, facts.join(" · "))),
      iconButton("edit", `Edit ${plan.name} details`, { key: `edit-plan-${plan.id}`, onclick: edit })),
    plan.exercises.length === 0 && h("p", { class: "empty" }, "No exercises yet."),
    exerciseList(ctx, list),
    h("div", { class: "button-row" }, addButton("Add exercise", () => exerciseForm(ctx, list), `add-${plan.id}`)),
    plan.guidance && h("p", { class: "note" }, plan.guidance));
}

/* ---------- Exercises, in a plan or on a day ---------- */

const exerciseList = (ctx, list) =>
  h("ul", { class: "items" }, list.exercises.map((exercise) => exerciseRow(ctx, list, exercise)));

function exerciseRow(ctx, list, exercise) {
  const key = `${list.itemPath}/${exercise.id}`;
  const amount = [exercise.sets, exercise.reps].filter(Boolean).join(" × ");
  const title = [
    h("strong", {}, exercise.name),
    amount && h("span", { class: "amount" }, amount),
    exercise.focus && h("span", { class: "tag" }, exercise.focus),
  ];
  return h("li", { class: "item" },
    exercise.note
      ? h("details", { class: "item-main", key: `note-${key}` }, h("summary", {}, title), h("p", { class: "muted" }, exercise.note))
      : h("div", { class: "item-main" }, title),
    iconButton("edit", `Edit ${exercise.name}`, { key: `edit-${key}`, onclick: () => exerciseForm(ctx, list, exercise) }));
}

function exerciseForm(ctx, list, exercise) {
  const place = list.exercises.indexOf(exercise);
  const places = list.exercises.map((_, index) => [String(index), index === 0 ? "1 (first)" : String(index + 1)]);

  openForm({
    title: exercise ? `Edit ${exercise.name}` : `Add to ${list.title}`,
    fields: [
      { name: "name", label: "Exercise", max: 80, required: true },
      { name: "category", label: "Type", options: CATEGORY_OPTIONS },
      { name: "sets", label: "Sets", max: 20, half: true, placeholder: "3" },
      { name: "reps", label: "Reps / time", max: 40, half: true, placeholder: "10 reps" },
      { name: "focus", label: "Focus", max: 80, placeholder: "Thighs · glutes" },
      { name: "note", label: "Technique note", type: "textarea", max: 1000 },
      ...(exercise ? [{ name: "place", label: "Place in the list", options: places }] : []),
    ],
    values: { ...exercise, place: String(place) },
    async onSubmit({ place: newPlace, ...values }) {
      if (!exercise) return ctx.saveForm("POST", list.addPath, values);
      if (Number(newPlace) !== place) {
        const ids = list.exercises.map((item) => item.id).filter((id) => id !== exercise.id);
        ids.splice(Number(newPlace), 0, exercise.id);
        await api("PUT", list.orderPath, { ids });
      }
      return ctx.saveForm("PATCH", `${list.itemPath}/${exercise.id}`, values);
    },
    remove: exercise && {
      question: `Delete ${exercise.name} from ${list.title} for both of you?`,
      run: () => ctx.saveForm("DELETE", `${list.itemPath}/${exercise.id}`),
    },
  });
}

/* ---------- Schedule and priorities ---------- */

function scheduleCard(ctx, { schedule, day }) {
  const edit = () => openForm({
    title: "Edit weekly schedule",
    fields: schedule.map((_, index) => ({ name: String(index), label: WEEKDAYS[index], max: 60, required: true })),
    values: schedule.map((entry) => entry.activity),
    onSubmit: (values) => ctx.saveForm("PUT", "/schedule", { days: schedule.map((_, index) => ({ activity: values[index] })) }),
  });
  return h("section", { class: "card" },
    h("div", { class: "card-head" }, h("h2", {}, "Weekly schedule"),
      iconButton("edit", "Edit weekly schedule", { key: "edit-schedule", onclick: edit })),
    h("ul", { class: "schedule" }, schedule.map((entry) =>
      h("li", { "aria-current": entry.weekday === weekdayOf(day.date) ? "date" : null },
        h("strong", {}, WEEKDAYS[entry.weekday - 1]), h("span", {}, entry.activity)))));
}

function prioritiesCard(ctx, { priorities }) {
  const edit = () => openForm({
    title: "Edit training priorities",
    fields: [{ name: "body", label: "Text", type: "textarea", rows: 12, max: 4000 }],
    values: { body: priorities },
    onSubmit: (values) => ctx.saveForm("PUT", "/priorities", values),
  });
  return h("section", { class: "card" },
    h("div", { class: "card-head" }, h("h2", {}, "Training priorities"),
      iconButton("edit", "Edit training priorities", { key: "edit-priorities", onclick: edit })),
    h("p", { class: "muted long-text" }, priorities || "Nothing written yet."));
}
