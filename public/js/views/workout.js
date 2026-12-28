import { api } from "../api.js";
import { WEEKDAYS, today, weekdayOf } from "../dates.js";
import { addButton, confirmDialog, openForm } from "../dialogs.js";
import { h } from "../dom.js";
import { avatar, dateBar, editButtons, moved, nameOf, othersDone, setDone, textButton, tick } from "../shared.js";

const CATEGORY_OPTIONS = [["strength", "Strength"], ["cardio", "Cardio"], ["core", "Core"]];
const EXERCISE_FIELDS = [
  { name: "name", label: "Exercise", max: 80, required: true },
  { name: "category", label: "Type", options: CATEGORY_OPTIONS },
  { name: "sets", label: "Sets", max: 20, half: true, placeholder: "3" },
  { name: "reps", label: "Reps / time", max: 40, half: true, placeholder: "10 reps" },
  { name: "focus", label: "Focus", max: 80, placeholder: "Thighs · glutes" },
  { name: "note", label: "Technique note", type: "textarea", max: 1000 },
];
const PLAN_FIELDS = [
  { name: "label", label: "Label", max: 40 },
  { name: "summary", label: "Summary", max: 120 },
  { name: "minutes", label: "Minutes", max: 20 },
  { name: "guidance", label: "Training reminders", type: "textarea", rows: 5, max: 2000 },
];

const editing = new Set();

export async function load(date) {
  return api("GET", `/workout?date=${date}`);
}

export function view(ctx, data) {
  return [
    dateBar(ctx),
    dayCard(ctx, data),
    h("div", { class: "layout" },
      h("div", {}, data.plans.map((plan) => planCard(ctx, plan))),
      h("aside", {}, scheduleCard(ctx, data), prioritiesCard(ctx, data))),
  ];
}

/* ---------- The day ---------- */

function dayCard(ctx, data) {
  const { activity } = data.schedule[weekdayOf(ctx.date) - 1];
  const exercises = data.plans.flatMap((plan) => plan.exercises);
  const ticked = (userId) => exercises.filter((exercise) => exercise.done_by.includes(userId)).length;
  const checkedIn = data.checkins.includes(ctx.user.id);

  function toggleCheckin() {
    data.checkins = checkedIn ? data.checkins.filter((id) => id !== ctx.user.id) : [...data.checkins, ctx.user.id];
    ctx.save(checkedIn ? "DELETE" : "PUT", `/checkins/${ctx.date}`);
  }

  function status(userId) {
    const count = ticked(userId);
    if (count) return `${count} ${count === 1 ? "exercise" : "exercises"} done`;
    return data.checkins.includes(userId) ? "Done" : "Not yet";
  }

  return h("section", { class: "card day-card" },
    h("div", {},
      h("span", { class: "eyebrow" }, ctx.date === today() ? "Today's plan" : "Planned"),
      h("h1", {}, activity),
      !ticked(ctx.user.id) && h("button", {
        type: "button", class: checkedIn ? "button" : "button primary", key: "checkin", onclick: toggleCheckin,
      }, checkedIn ? "Undo “done”" : "Mark as done"),
      !ticked(ctx.user.id) && !checkedIn && h("p", { class: "muted small" }, "Or tick an exercise below. Either one counts for your streak.")),
    h("ul", { class: "people" }, ctx.users.map((user) =>
      h("li", {}, avatar(ctx, user.id), h("div", {}, h("strong", {}, user.name), h("span", { class: "muted" }, status(user.id)))))));
}

/* ---------- Plans ---------- */

function planCard(ctx, plan) {
  const isEditing = editing.has(plan.id);
  const count = (category) => plan.exercises.filter((exercise) => exercise.category === category).length;
  const facts = [
    plan.minutes && `${plan.minutes} min`,
    ...CATEGORY_OPTIONS.map(([key, label]) => count(key) > 0 && `${count(key)} ${label.toLowerCase()}`),
  ].filter(Boolean);

  function toggleEditing() {
    if (isEditing) editing.delete(plan.id);
    else editing.add(plan.id);
    ctx.redraw();
  }

  return h("section", { class: "card", "aria-label": plan.name },
    h("div", { class: "card-head" },
      h("div", {},
        h("h2", {}, plan.name, plan.label && h("span", { class: "pill" }, plan.label)),
        h("p", { class: "muted" }, [plan.summary, ...facts].filter(Boolean).join(" · "))),
      textButton(isEditing ? "Finish" : "Edit", toggleEditing, `edit-plan-${plan.id}`, isEditing)),
    plan.exercises.length === 0 && h("p", { class: "empty" }, "No exercises yet. Add the first one below."),
    h("ul", { class: "items" }, plan.exercises.map((exercise, index) => exerciseRow(ctx, plan, exercise, index, isEditing))),
    (isEditing || plan.exercises.length === 0) && h("div", { class: "button-row" },
      addButton("Add exercise", () => exerciseForm(ctx, plan), `add-${plan.id}`),
      h("button", { type: "button", class: "button", key: `details-${plan.id}`, onclick: () => openForm({
        title: `Edit ${plan.name}`, fields: PLAN_FIELDS, values: plan,
        onSubmit: (values) => ctx.saveForm("PATCH", `/plans/${plan.id}`, values),
      }) }, "Edit details")),
    plan.guidance && h("p", { class: "note" }, plan.guidance));
}

function exerciseRow(ctx, plan, exercise, index, isEditing) {
  const amount = [exercise.sets, exercise.reps].filter(Boolean).join(" × ");
  const title = [h("strong", {}, exercise.name), amount && h("span", { class: "amount" }, amount), exercise.focus && h("span", { class: "tag" }, exercise.focus)];

  function toggle(done) {
    setDone(ctx, exercise, done);
    ctx.save(done ? "PUT" : "DELETE", `/exercises/${exercise.id}/done/${ctx.date}`);
  }
  function move(from, to) {
    plan.exercises = moved(plan.exercises, from, to);
    ctx.save("PUT", `/plans/${plan.id}/order`, { ids: plan.exercises.map((item) => item.id) });
  }
  async function remove() {
    if (!(await confirmDialog(`Delete ${exercise.name} for both of you? Past workouts still count.`))) return;
    plan.exercises = plan.exercises.filter((item) => item !== exercise);
    ctx.save("DELETE", `/exercises/${exercise.id}`);
  }

  if (isEditing) {
    return h("li", { class: "item" }, h("div", { class: "item-main" }, title),
      editButtons(plan.exercises, index, { move, remove, edit: () => exerciseForm(ctx, plan, exercise) }));
  }
  return h("li", { class: "item" },
    tick(ctx, exercise, toggle),
    exercise.note
      ? h("details", { class: "item-main", key: `note-${exercise.id}` }, h("summary", {}, title), h("p", { class: "muted" }, exercise.note))
      : h("div", { class: "item-main" }, title),
    othersDone(ctx, exercise));
}

function exerciseForm(ctx, plan, exercise) {
  openForm({
    title: exercise ? `Edit ${exercise.name}` : `Add to ${plan.name}`,
    fields: EXERCISE_FIELDS,
    values: exercise,
    onSubmit: (values) =>
      exercise
        ? ctx.saveForm("PATCH", `/exercises/${exercise.id}`, values)
        : ctx.saveForm("POST", `/plans/${plan.id}/exercises`, values),
  });
}

/* ---------- Schedule and priorities ---------- */

function scheduleCard(ctx, { schedule }) {
  function edit() {
    openForm({
      title: "Edit weekly schedule",
      fields: schedule.flatMap((_, index) => [
        { name: `activity${index}`, label: WEEKDAYS[index], max: 60, required: true, half: true },
        { name: `rest${index}`, label: "Rest day", type: "checkbox" },
      ]),
      values: Object.fromEntries(schedule.flatMap((entry, index) => [[`activity${index}`, entry.activity], [`rest${index}`, entry.is_rest]])),
      onSubmit: (values) =>
        ctx.saveForm("PUT", "/schedule", {
          days: schedule.map((_, index) => ({ activity: values[`activity${index}`], is_rest: values[`rest${index}`] })),
        }),
    });
  }
  return h("section", { class: "card" },
    h("div", { class: "card-head" },
      h("div", {}, h("h2", {}, "Weekly schedule"), h("p", { class: "muted" }, "Rest days never break a streak.")),
      textButton("Edit", edit, "edit-schedule")),
    h("ul", { class: "schedule" }, schedule.map((entry) =>
      h("li", { "aria-current": entry.weekday === weekdayOf(ctx.date) ? "date" : null },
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
    h("div", { class: "card-head" }, h("h2", {}, "Training priorities"), textButton("Edit", edit, "edit-priorities")),
    h("p", { class: "muted long-text" }, priorities || "Nothing written yet."));
}
