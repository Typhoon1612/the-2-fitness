import { h } from "./dom.js";

export function avatar(ctx, userId) {
  const index = ctx.users.findIndex((user) => user.id === userId);
  const name = ctx.users[index]?.name ?? "?";
  return h("span", { class: `avatar person-${index}`, title: name, role: "img", "aria-label": name }, [...name][0].toUpperCase());
}

export const nameOf = (ctx, userId) => ctx.users.find((user) => user.id === userId)?.name ?? "Someone";

export function timeAgo(timestamp) {
  const minutes = Math.floor((Date.now() - new Date(timestamp)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(timestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
