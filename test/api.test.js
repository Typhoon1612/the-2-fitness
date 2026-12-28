import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/db.js";
import { countStreak } from "../src/streak.js";
import { addDays, toDay } from "../src/validate.js";

// Runs on an in-memory database. Set TEST_DATABASE_URL to an EMPTY PostgreSQL database to test against a server.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const today = toDay(Date.now());
let db, server, wk, partner;

function client() {
  let cookie = "";
  return async (method, path, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: { cookie, "Content-Type": raw ? "image/png" : "application/json", ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const isJson = response.headers.get("content-type")?.includes("json");
    return { status: response.status, body: isJson ? await response.json() : await response.arrayBuffer() };
  };
}

async function ok(promise) {
  const result = await promise;
  assert.ok(result.status < 300, `${result.status} ${JSON.stringify(result.body)}`);
  return result.body;
}

before(async () => {
  db = await openDatabase({ databaseUrl: process.env.TEST_DATABASE_URL, dataDir: "memory://" });
  server = createApp(db, { signupCode: "code", trustProxy: false }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  wk = client();
  partner = client();
});

after(async () => {
  server.close();
  server.closeAllConnections();
  await db.close();
});

test("only two people with the code can sign up, and everything else needs a login", async () => {
  const person = (username) => ({ username, name: username, password: "long enough", code: "code" });
  assert.equal((await wk("GET", "/workout?date=" + today)).status, 401);
  assert.equal((await wk("POST", "/signup", { ...person("wk"), code: "nope" })).status, 403);
  await ok(wk("POST", "/signup", person("wk")));
  assert.equal((await partner("POST", "/signup", person("WK"))).status, 409);
  await ok(partner("POST", "/signup", person("partner")));
  assert.equal((await client()("POST", "/signup", person("third"))).status, 403);
  assert.equal((await wk("GET", "/me")).body.canSignUp, false);

  const other = client();
  assert.equal((await other("POST", "/login", { username: "wk", password: "wrong" })).status, 401);
  await ok(other("POST", "/login", { username: "WK", password: "long enough" }));
  await ok(other("POST", "/logout"));
  assert.equal((await other("GET", "/users")).status, 401);
});

test("password guessing is limited", async () => {
  const guesser = client();
  for (let i = 0; i < 10; i++) await guesser("POST", "/login", { username: "guess", password: "x" });
  assert.equal((await guesser("POST", "/login", { username: "guess", password: "x" })).status, 429);
});

test("requests from another website are refused", async () => {
  const result = await wk("PUT", `/checkins/${today}`, undefined, { "Sec-Fetch-Site": "cross-site" });
  assert.equal(result.status, 403);
});

test("the original plan is loaded, editable, and ticked separately", async () => {
  const load = () => ok(wk("GET", `/workout?date=${today}`));
  let { plans, schedule } = await load();
  assert.deepEqual(plans.map((plan) => plan.exercises.length), [7, 1]);
  assert.equal(plans[0].exercises[6].name, "Plank");
  assert.equal(schedule[2].activity, "Yoga");

  const [first, second] = plans[0].exercises;
  await ok(wk("PUT", `/exercises/${first.id}/done/${today}`));
  await ok(wk("PUT", `/exercises/${first.id}/done/${today}`));
  await ok(partner("PUT", `/exercises/${second.id}/done/${today}`));
  assert.equal((await wk("PUT", `/exercises/${first.id}/done/${addDays(today, 5)}`)).status, 400);
  ({ plans } = await load());
  assert.equal(plans[0].exercises[0].done_by.length, 1);
  assert.notDeepEqual(plans[0].exercises[0].done_by, plans[0].exercises[1].done_by);
  const yesterday = await ok(wk("GET", `/workout?date=${addDays(today, -1)}`));
  assert.ok(yesterday.plans[0].exercises.every((exercise) => exercise.done_by.length === 0));

  const { id } = await ok(wk("POST", `/plans/${plans[0].id}/exercises`, { name: "Lunge", category: "strength" }));
  await ok(partner("PATCH", `/exercises/${id}`, { name: "Walking Lunge", category: "strength", sets: "3" }));
  const ids = [id, ...plans[0].exercises.map((exercise) => exercise.id)];
  await ok(wk("PUT", `/plans/${plans[0].id}/order`, { ids }));
  assert.equal((await wk("PUT", `/plans/${plans[0].id}/order`, { ids: ids.slice(1) })).status, 409);
  assert.equal((await load()).plans[0].exercises[0].name, "Walking Lunge");
  await ok(wk("DELETE", `/exercises/${id}`));
  assert.equal((await load()).plans[0].exercises.length, 7);
});

test("meals total per person and history keeps its numbers", async () => {
  const yesterday = addDays(today, -1);
  const meal = { slot: "lunch", name: "Chicken rice", portion: "1 plate", calories: 600, protein: 35 };
  const { id } = await ok(wk("POST", "/meals", meal));
  await ok(wk("POST", "/meals", { ...meal, name: "Cake", slot: "snack", only_on: today }));
  assert.equal((await ok(wk("GET", `/meals?date=${yesterday}`))).meals.length, 1);
  await ok(wk("PUT", `/meals/${id}/done/${today}`));
  await ok(wk("PUT", `/meals/${id}/done/${yesterday}`));
  await ok(partner("PATCH", `/meals/${id}`, { ...meal, calories: 500, date: today }));
  const totals = async (date) => (await ok(wk("GET", `/meals?date=${date}`))).totals.map((row) => row.calories);
  assert.deepEqual(await totals(today), [500]);
  assert.deepEqual(await totals(yesterday), [600]);
  assert.equal((await wk("POST", "/meals", { ...meal, calories: -1 })).status, 400);
});

test("photo posts, likes, comments, and only the author can delete", async () => {
  assert.equal((await wk("POST", "/photos", Buffer.from("<script>"))).status, 400);
  const photo = await ok(wk("POST", "/photos", PNG));
  assert.deepEqual(Buffer.from((await partner("GET", `/photos/${photo.id}`)).body), PNG);
  assert.equal((await client()("GET", `/photos/${photo.id}`)).status, 401);

  assert.equal((await wk("POST", "/posts", {})).status, 400);
  const post = await ok(wk("POST", "/posts", { caption: "Leg day", photo_id: photo.id, workout_day: today }));
  await ok(partner("PUT", `/posts/${post.id}/like`));
  const comment = await ok(partner("POST", `/posts/${post.id}/comments`, { body: "Nice!" }));
  const { posts } = await ok(wk("GET", "/posts"));
  assert.equal(posts[0].workout_note, "1 exercise done");
  assert.equal(posts[0].liked_by.length, 1);
  assert.equal(posts[0].comments[0].body, "Nice!");

  assert.equal((await partner("DELETE", `/posts/${post.id}`)).status, 404);
  assert.equal((await wk("DELETE", `/comments/${comment.id}`)).status, 404);
  await ok(wk("DELETE", `/posts/${post.id}`));
  assert.equal((await wk("GET", `/photos/${photo.id}`)).status, 404);
});

test("the feed is split into pages", async () => {
  for (let i = 1; i <= 12; i++) await ok(wk("POST", "/posts", { caption: `Post ${i}` }));
  const first = await ok(wk("GET", "/posts"));
  const second = await ok(wk("GET", `/posts?before=${first.posts.at(-1).id}`));
  assert.deepEqual([first.posts.length, first.hasMore, second.posts.length, second.hasMore], [10, true, 2, false]);
});

test("streaks and challenges count each person", async () => {
  await ok(partner("PUT", `/checkins/${addDays(today, -1)}`));
  await ok(wk("POST", "/challenges", {
    title: "Two days", metric: "active_days", target: 2, starts_on: addDays(today, -7), ends_on: today,
  }));
  const { people, challenges } = await ok(wk("GET", `/progress?date=${today}`));
  assert.deepEqual(people.map((person) => person.streak), [1, 2]);
  assert.deepEqual(challenges[0].progress.map((row) => row.count).sort(), [1, 2]);
});

test("rest days and an unfinished today do not break a streak, a missed workout day does", () => {
  const rest = new Set([2, 4, 5]);
  // 2026-12-28 is a Monday.
  assert.equal(countStreak(["2026-12-23", "2026-12-26", "2026-12-27"], rest, "2026-12-28"), 3);
  assert.equal(countStreak(["2026-12-23", "2026-12-26"], rest, "2026-12-28"), 0);
  assert.equal(countStreak([], rest, "2026-12-28"), 0);
});
