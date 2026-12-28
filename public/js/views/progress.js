import { api } from "../api.js";
import { WEEKDAYS, addDays, shortDay, today } from "../dates.js";
import { addButton, confirmDialog, openForm } from "../dialogs.js";
import { h, icon, iconButton } from "../dom.js";
import { avatar, nameOf } from "../shared.js";

const METRICS = [["active_days", "Workout days"], ["exercises", "Exercises ticked"], ["meals", "Meals ticked"]];

export async function load() {
  return api("GET", `/progress?date=${today()}`);
}

export function view(ctx, data) {
  return [
    h("div", { class: "page-head" }, h("h1", {}, "Progress")),
    h("div", { class: "streaks" }, data.people.map((person) => streakCard(ctx, data, person))),
    h("section", { class: "card" },
      h("div", { class: "card-head" },
        h("div", {}, h("h2", {}, "Challenges"), h("p", { class: "muted" }, "Set a goal and race each other to it.")),
        addButton("New", () => challengeForm(ctx), "new-challenge")),
      data.challenges.length === 0 && h("p", { class: "empty" }, "No challenges yet. Try 20 workout days this month."),
      data.challenges.map((challenge) => challengeRow(ctx, data, challenge))),
  ];
}

function streakCard(ctx, { week }, person) {
  const name = nameOf(ctx, person.user_id);
  return h("section", { class: "card streak", "aria-label": name },
    h("div", { class: "streak-head" }, avatar(ctx, person.user_id), h("strong", {}, name)),
    h("p", { class: "streak-count" }, h("b", {}, person.streak), ` workout ${person.streak === 1 ? "day" : "days"} in a row`),
    h("ol", { class: "week" }, week.map((day, index) => {
      const done = person.this_week.includes(day);
      return h("li", { class: done ? "done" : "", "aria-label": `${WEEKDAYS[index]}: ${done ? "done" : "not done"}`, "aria-current": day === today() ? "date" : null },
        h("span", { "aria-hidden": "true" }, WEEKDAYS[index][0]), h("i", {}, done && icon("check")));
    })),
    h("p", { class: "muted small" }, `${person.this_month} ${person.this_month === 1 ? "day" : "days"} this month`));
}

function challengeRow(ctx, data, challenge) {
  const now = today();
  const label = METRICS.find(([key]) => key === challenge.metric)[1].toLowerCase();
  const state = now > challenge.ends_on ? "Ended" : now < challenge.starts_on ? "Starts soon" : "Running";

  async function remove() {
    if (!(await confirmDialog(`Delete the challenge “${challenge.title}”?`))) return;
    data.challenges = data.challenges.filter((item) => item !== challenge);
    ctx.save("DELETE", `/challenges/${challenge.id}`);
  }

  return h("div", { class: "challenge" },
    h("div", { class: "card-head" },
      h("div", {}, h("h3", {}, challenge.title),
        h("p", { class: "muted small" }, `${challenge.target} ${label} · ${shortDay(challenge.starts_on)} to ${shortDay(challenge.ends_on)} · ${state}`)),
      iconButton("trash", `Delete ${challenge.title}`, { key: `delete-challenge-${challenge.id}`, onclick: remove })),
    ctx.users.map((user, index) => {
      const count = challenge.progress.find((row) => row.user_id === user.id)?.count ?? 0;
      return h("div", { class: "challenge-person" }, h("span", {}, user.name),
        h("progress", { class: `person-${index}`, max: challenge.target, value: Math.min(count, challenge.target), "aria-label": `${user.name}'s progress` }),
        h("span", {}, `${count} / ${challenge.target}`));
    }));
}

function challengeForm(ctx) {
  const now = today();
  const monthEnd = addDays(`${addDays(`${now.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1);
  openForm({
    title: "New challenge",
    submitLabel: "Create",
    fields: [
      { name: "title", label: "Name", max: 80, required: true, placeholder: "Move more this month" },
      { name: "metric", label: "Count", options: METRICS, half: true },
      { name: "target", label: "Goal for each person", type: "number", min: 1, max: 10000, required: true, half: true },
      { name: "starts_on", label: "From", type: "date", required: true, half: true },
      { name: "ends_on", label: "To", type: "date", required: true, half: true },
    ],
    values: { target: 20, starts_on: `${now.slice(0, 7)}-01`, ends_on: monthEnd },
    onSubmit: (values) => ctx.saveForm("POST", "/challenges", values),
  });
}
