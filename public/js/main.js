import { api } from "./api.js";
import { today } from "./dates.js";
import { buildForm } from "./dialogs.js";
import { draw, h, icon, toast } from "./dom.js";
import { avatar } from "./shared.js";
import * as feed from "./views/feed.js";
import * as meals from "./views/meals.js";
import * as progress from "./views/progress.js";
import * as workout from "./views/workout.js";

const VIEWS = {
  workout: { label: "Workout", ...workout },
  meals: { label: "Meals", ...meals },
  feed: { label: "Posts", ...feed },
  progress: { label: "Progress", ...progress },
};
const app = document.getElementById("app");

/* ---------- Login ---------- */

function showLogin(canSignUp, signingUp = false) {
  const username = { name: "username", label: "Username", max: 30, required: true, autocomplete: "username", autocapitalize: "none" };
  const password = { name: "password", label: "Password", type: "password", max: 200, required: true };
  const form = signingUp
    ? buildForm({
        submitLabel: "Create account",
        fields: [
          { name: "name", label: "Your name", max: 30, required: true, autocomplete: "given-name" },
          username,
          { ...password, label: "Password (8 characters or more)", minlength: 8, autocomplete: "new-password" },
          { name: "code", label: "Sign-up code", type: "password", required: true },
        ],
        onSubmit: async (values) => { await api("POST", "/signup", values); await start(); },
      })
    : buildForm({
        submitLabel: "Log in",
        fields: [username, { ...password, autocomplete: "current-password" }],
        onSubmit: async (values) => { await api("POST", "/login", values); await start(); },
      });

  app.replaceChildren(h("main", { class: "login" }, h("section", { class: "card" },
    h("span", { class: "eyebrow" }, "Private fitness space · For two"),
    h("h1", {}, "Our Fitness"),
    h("p", { class: "muted" }, signingUp ? "Create your account. There is room for two." : "Log in to see your plan."),
    form,
    canSignUp && h("button", { type: "button", class: "text-button", onclick: () => showLogin(canSignUp, !signingUp) },
      signingUp ? "I already have an account" : "Create an account"))));
}

/* ---------- The app after login ---------- */

let stopApp = () => {};

function showApp(user, users) {
  const main = h("main", { class: "wrap", id: "main" });
  const nav = h("nav", { class: "tabs", "aria-label": "Pages" }, Object.entries(VIEWS).map(([name, { label }]) =>
    h("a", { href: `#${name}` }, icon(name), h("span", {}, label))));
  let current = null;
  let data = null;
  let loads = 0;
  let saves = Promise.resolve();
  let pending = 0;
  let followsToday = true;

  const ctx = {
    user,
    users,
    date: today(),
    setDate(date) {
      followsToday = date === today();
      reload(date);
    },
    redraw: () => draw(main, VIEWS[current].view(ctx, data)),
    reload,
    // For ticks and similar: shows the change at once, then saves it. Saves run in order.
    save(method, path, body, { reload: reloadAfter = false } = {}) {
      ctx.redraw();
      pending += 1;
      loads += 1; // Drops a load that started before this change.
      let failed = false;
      saves = saves
        .then(() => api(method, path, body))
        .catch((error) => {
          failed = true;
          toast(error.message);
        })
        .then(() => {
          pending -= 1;
          if (pending === 0 && (failed || reloadAfter)) return reload();
        });
    },
    // For forms: the form stays open and shows the message if this fails.
    async saveForm(method, path, body) {
      await api(method, path, body);
      await reload();
    },
  };

  // ctx.date changes only once that day's data is on screen, so a tick can never land on another day.
  async function reload(date = ctx.date) {
    const load = ++loads;
    const name = current;
    try {
      const next = await VIEWS[name].load(date, data);
      if (load !== loads) return;
      data = next;
      ctx.date = date;
      ctx.redraw();
    } catch (error) {
      if (load !== loads || error.status === 401) return;
      if (data) toast(error.message);
      else draw(main, h("div", { class: "load-error" }, h("p", {}, error.message),
        h("button", { type: "button", class: "button", onclick: () => reload(date) }, "Try again")));
    }
  }

  function open() {
    const name = location.hash.slice(1);
    const next = Object.hasOwn(VIEWS, name) ? name : "workout";
    if (next === current) return;
    current = next;
    data = null;
    for (const link of nav.children) {
      if (link.hash === `#${current}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    document.title = `${VIEWS[current].label} | Our Fitness`;
    draw(main, h("p", { class: "muted loading" }, "Loading…"));
    window.scrollTo(0, 0);
    reload();
  }

  // Coming back to the page shows what the other person did, and moves on to the new day after midnight.
  function refresh() {
    if (document.visibilityState !== "visible" || pending > 0) return;
    reload(followsToday ? today() : ctx.date);
  }

  async function logOut() {
    try {
      await api("POST", "/logout");
      await start();
    } catch (error) {
      toast(error.message);
    }
  }

  const controller = new AbortController();
  stopApp = () => {
    controller.abort();
    loads += 1;
  };
  window.addEventListener("hashchange", open, { signal: controller.signal });
  document.addEventListener("visibilitychange", refresh, { signal: controller.signal });

  app.replaceChildren(
    h("header", { class: "top" }, h("div", { class: "top-inner" },
      h("a", { class: "brand", href: "#workout" }, "Our Fitness"),
      nav,
      h("div", { class: "account" }, avatar(ctx, user.id), h("button", { type: "button", class: "text-button", onclick: logOut }, "Log out")))),
    main);
  open();
}

/* ---------- Entry point ---------- */

async function start() {
  stopApp();
  stopApp = () => {};
  document.querySelectorAll("dialog").forEach((dialog) => dialog.remove());
  const { user, canSignUp } = await api("GET", "/me");
  if (user) showApp(user, await api("GET", "/users"));
  else showLogin(canSignUp);
}

function boot() {
  start().catch((error) => {
    app.replaceChildren(h("main", { class: "login" }, h("div", { class: "load-error" }, h("p", {}, error.message),
      h("button", { type: "button", class: "button", onclick: boot }, "Try again"))));
  });
}

window.addEventListener("logged-out", boot);
boot();
