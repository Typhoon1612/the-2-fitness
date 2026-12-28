import { addDays, longDay, shortDay, today } from "./dates.js";
import { h, icon, iconButton } from "./dom.js";

export function avatar(ctx, userId, title) {
  const index = ctx.users.findIndex((user) => user.id === userId);
  const name = ctx.users[index]?.name ?? "?";
  return h("span", { class: `avatar person-${index}`, title: title ?? name, role: "img", "aria-label": title ?? name },
    [...name][0].toUpperCase());
}

export const nameOf = (ctx, userId) => ctx.users.find((user) => user.id === userId)?.name ?? "Someone";

export function dateBar(ctx) {
  const isToday = ctx.date === today();
  const label = isToday ? "Today" : ctx.date === addDays(today(), -1) ? "Yesterday" : shortDay(ctx.date);
  return h("div", { class: "date-bar" },
    iconButton("left", "Previous day", { key: "previous-day", onclick: () => ctx.setDate(addDays(ctx.date, -1)) }),
    h("div", {}, h("strong", {}, label), h("span", { class: "muted" }, longDay(ctx.date))),
    iconButton("right", "Next day", { key: "next-day", disabled: isToday, onclick: () => ctx.setDate(addDays(ctx.date, 1)) }));
}

// The visitor's own tick, followed by the other person's when they have done it too.
export function tick(ctx, item, onToggle) {
  const done = item.done_by.includes(ctx.user.id);
  return h("button", {
    type: "button", class: "tick", role: "checkbox", "aria-checked": String(done), "aria-label": item.name,
    key: `tick-${item.id}`, onclick: () => onToggle(!done),
  }, icon("check"));
}

export const othersDone = (ctx, item) =>
  item.done_by.filter((userId) => userId !== ctx.user.id).map((userId) => avatar(ctx, userId, `${nameOf(ctx, userId)} did this`));

export function setDone(ctx, item, done) {
  item.done_by = done ? [...item.done_by, ctx.user.id] : item.done_by.filter((userId) => userId !== ctx.user.id);
}

export function editButtons(items, index, { move, edit, remove }) {
  const { id, name } = items[index];
  return h("div", { class: "edit-buttons" },
    iconButton("up", `Move ${name} up`, { key: `up-${id}`, disabled: index === 0, onclick: () => move(index, index - 1) }),
    iconButton("down", `Move ${name} down`, { key: `down-${id}`, disabled: index === items.length - 1, onclick: () => move(index, index + 1) }),
    iconButton("edit", `Edit ${name}`, { key: `edit-${id}`, onclick: edit }),
    iconButton("trash", `Delete ${name}`, { key: `delete-${id}`, onclick: remove }));
}

export function moved(items, from, to) {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export const textButton = (label, onclick, key, pressed) =>
  h("button", { type: "button", class: "text-button", onclick, key, "aria-pressed": pressed === undefined ? null : String(pressed) }, label);
