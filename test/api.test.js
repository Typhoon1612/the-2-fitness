import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/db.js";

// Runs on an in-memory database. Set TEST_DATABASE_URL to an EMPTY PostgreSQL database to test against a server.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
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
  assert.equal((await wk("GET", "/workout?day=2026-12-28")).status, 401);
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
  const result = await wk("PUT", "/priorities", { body: "x" }, { "Sec-Fetch-Site": "cross-site" });
  assert.equal(result.status, 403);
});

test("the original plan is loaded and can be changed by either person", async () => {
  const load = () => ok(wk("GET", "/workout?day=2026-12-28"));
  const { plans, schedule } = await load();
  assert.deepEqual(plans.map((plan) => plan.exercises.length), [7, 1]);
  assert.equal(plans[0].exercises[6].name, "Plank");
  assert.equal(schedule[2].activity, "Yoga");

  const { id } = await ok(wk("POST", `/plans/${plans[0].id}/exercises`, { name: "Lunge", category: "strength" }));
  await ok(partner("PATCH", `/exercises/${id}`, { name: "Walking Lunge", category: "strength", sets: "3" }));
  const ids = [id, ...plans[0].exercises.map((exercise) => exercise.id)];
  await ok(wk("PUT", `/plans/${plans[0].id}/order`, { ids }));
  assert.equal((await wk("PUT", `/plans/${plans[0].id}/order`, { ids: ids.slice(1) })).status, 409);
  assert.equal((await load()).plans[0].exercises[0].name, "Walking Lunge");
  await ok(wk("DELETE", `/exercises/${id}`));
  assert.equal((await load()).plans[0].exercises.length, 7);

  await ok(wk("PUT", "/schedule", { days: schedule.map(() => ({ activity: "Swim" })) }));
  assert.ok((await load()).schedule.every((entry) => entry.activity === "Swim"));
});

test("each day has its own workout, and other days stay empty", async () => {
  const load = (date) => ok(wk("GET", `/workout?day=${date}`));
  const { plans } = await load("2026-12-26");
  await ok(wk("POST", "/days/2026-12-26/copy", { plan_id: plans[0].id }));
  assert.equal((await partner("POST", "/days/2026-12-26/copy", { plan_id: plans[1].id })).status, 409);

  let monday = await load("2026-12-28");
  assert.deepEqual([monday.day.exercises.length, monday.day.previous], [0, "2026-12-26"]);
  await ok(partner("POST", "/days/2026-12-28/copy", { from_day: "2026-12-26" }));
  ({ day: monday } = await load("2026-12-28"));
  const [first, ...others] = monday.exercises;
  await ok(wk("PATCH", `/day-exercises/${first.id}`, { ...first, name: "Rowing" }));
  await ok(wk("DELETE", `/day-exercises/${others[0].id}`));
  const { id } = await ok(wk("POST", "/days/2026-12-28/exercises", { name: "Lunge", category: "strength" }));
  await ok(wk("PUT", "/days/2026-12-28/order", { ids: [id, first.id, ...others.slice(1).map((item) => item.id)] }));

  const after = await load("2026-12-28");
  assert.deepEqual(after.day.exercises.slice(0, 2).map((item) => item.name), ["Lunge", "Rowing"]);
  assert.deepEqual(after.recentDays.map((entry) => entry.day), ["2026-12-28", "2026-12-26"]);
  assert.equal((await load("2026-12-26")).day.exercises[0].name, plans[0].exercises[0].name);
  assert.equal(after.plans[0].exercises[0].name, plans[0].exercises[0].name);
  assert.equal((await load("2026-12-27")).day.exercises.length, 0);

  await ok(wk("DELETE", "/days/2026-12-28"));
  assert.equal((await load("2026-12-28")).day.exercises.length, 0);
  assert.equal((await wk("GET", "/workout?day=2026-02-30")).status, 400);
  assert.equal((await wk("POST", "/days/2026-12-29/copy", {})).status, 400);
});

test("a meal's calories are worked out from its foods", async () => {
  const load = () => ok(wk("GET", "/meals"));
  const { foods } = await load();
  const rice = foods.find((food) => food.name === "White rice (nasi putih)");
  const chicken = foods.find((food) => food.name === "Fried chicken (ayam goreng)");
  const meal = { slot: "lunch", name: "Lunch", foods: [{ id: rice.id, servings: 1.5 }, { id: chicken.id, servings: 1 }] };
  const { id } = await ok(wk("POST", "/meals", meal));
  const calories = async () => (await load()).meals.find((item) => item.id === id).calories;
  assert.equal(await calories(), 1.5 * 200 + 270);

  await ok(partner("PATCH", `/foods/${chicken.id}`, { ...chicken, calories: 300 }));
  assert.equal(await calories(), 600);
  await ok(wk("DELETE", `/foods/${chicken.id}`));
  assert.equal(await calories(), 600);
  await ok(partner("PATCH", `/meals/${id}`, { ...meal, foods: [], calories: 450 }));
  assert.equal(await calories(), 450);

  const soup = { name: "Mum's soup", serving: "1 bowl", calories: 90 };
  await ok(wk("POST", "/foods", soup));
  assert.equal((await wk("POST", "/foods", { ...soup, name: "MUM'S SOUP" })).status, 409);
  assert.equal((await wk("POST", "/meals", { ...meal, foods: [{ id: rice.id, servings: 0 }] })).status, 400);
  assert.equal((await wk("POST", "/meals", { ...meal, foods: [{ id: 999999, servings: 1 }] })).status, 404);
  assert.equal((await load()).meals.length, 1);
  await ok(wk("DELETE", `/meals/${id}`));
  assert.equal((await load()).meals.length, 0);
});

test("photo posts, likes, comments, and only the author can delete", async () => {
  assert.equal((await wk("POST", "/photos", Buffer.from("<script>"))).status, 400);
  const photo = await ok(wk("POST", "/photos", PNG));
  assert.deepEqual(Buffer.from((await partner("GET", `/photos/${photo.id}`)).body), PNG);
  assert.equal((await client()("GET", `/photos/${photo.id}`)).status, 401);

  assert.equal((await wk("POST", "/posts", {})).status, 400);
  const post = await ok(wk("POST", "/posts", { caption: "Leg day", photo_id: photo.id }));
  await ok(partner("PUT", `/posts/${post.id}/like`));
  const comment = await ok(partner("POST", `/posts/${post.id}/comments`, { body: "Nice!" }));
  const { posts } = await ok(wk("GET", "/posts"));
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
