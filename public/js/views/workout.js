import { api } from "../api.js";
import { addButton, openForm } from "../dialogs.js";
import { h, iconButton } from "../dom.js";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CATEGORY_OPTIONS = [["strength", "Strength"], ["cardio", "Cardio"], ["core", "Core"]];
const PLAN_FIELDS = [
  { name: "label", label: "Label", max: 40 },
  { name: "summary", label: "Summary", max: 120 },
  { name: "minutes", label: "Minutes", max: 20 },
  { name: "guidance", label: "Training reminders", type: "textarea", rows: 5, max: 2000 },
];

export const load = () => api("GET", "/workout");

export function view(ctx, data) {
  return [
    h("div", { class: "page-head" }, h("h1", {}, "Workout plan")),
    h("div", { class: "layout" },
      h("div", {}, data.plans.map((plan) => planCard(ctx, plan))),
      h("aside", {}, scheduleCard(ctx, data), prioritiesCard(ctx, data))),
  ];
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

  return h("section", { class: "card", "aria-label": plan.name },
    h("div", { class: "card-head" },
      h("div", {},
        h("h2", {}, plan.name, plan.label && h("span", { class: "pill" }, plan.label)),
        h("p", { class: "muted" }, facts.join(" · "))),
      iconButton("edit", `Edit ${plan.name} details`, { key: `edit-plan-${plan.id}`, onclick: edit })),
    plan.exercises.length === 0 && h("p", { class: "empty" }, "No exercises yet."),
    h("ul", { class: "items" }, plan.exercises.map((exercise) => exerciseRow(ctx, plan, exercise))),
    h("div", { class: "button-row" }, addButton("Add exercise", () => exerciseForm(ctx, plan), `add-${plan.id}`)),
    plan.guidance && h("p", { class: "note" }, plan.guidance));
}

function exerciseRow(ctx, plan, exercise) {
  const amount = [exercise.sets, exercise.reps].filter(Boolean).join(" × ");
  const title = [
    h("strong", {}, exercise.name),
    amount && h("span", { class: "amount" }, amount),
    exercise.focus && h("span", { class: "tag" }, exercise.focus),
  ];
  return h("li", { class: "item" },
    exercise.note
      ? h("details", { class: "item-main", key: `note-${exercise.id}` }, h("summary", {}, title), h("p", { class: "muted" }, exercise.note))
      : h("div", { class: "item-main" }, title),
    iconButton("edit", `Edit ${exercise.name}`, { key: `edit-${exercise.id}`, onclick: () => exerciseForm(ctx, plan, exercise) }));
}

function exerciseForm(ctx, plan, exercise) {
  const place = plan.exercises.indexOf(exercise);
  const places = plan.exercises.map((_, index) => [String(index), index === 0 ? "1 (first)" : String(index + 1)]);

  openForm({
    title: exercise ? `Edit ${exercise.name}` : `Add to ${plan.name}`,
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
      if (!exercise) return ctx.saveForm("POST", `/plans/${plan.id}/exercises`, values);
      if (Number(newPlace) !== place) {
        const ids = plan.exercises.map((item) => item.id).filter((id) => id !== exercise.id);
        ids.splice(Number(newPlace), 0, exercise.id);
        await api("PUT", `/plans/${plan.id}/order`, { ids });
      }
      return ctx.saveForm("PATCH", `/exercises/${exercise.id}`, values);
    },
    remove: exercise && {
      question: `Delete ${exercise.name} for both of you?`,
      run: () => ctx.saveForm("DELETE", `/exercises/${exercise.id}`),
    },
  });
}

/* ---------- Schedule and priorities ---------- */

function scheduleCard(ctx, { schedule }) {
  const today = new Date().getDay() || 7;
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
      h("li", { "aria-current": entry.weekday === today ? "date" : null },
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
