// The Bakery's row rules, the pure cases of bk-data: how a row is lit, worded and whether its agent waits.
import { test } from "node:test";
import assert from "node:assert/strict";
import "../../harness.ts";

// Loaded once the harness has mocked "herdr" (cliOf reads the herdr CLI's agents).
const d = await import("../../../mods/bakers/ticket/presenter/bakery.js");

test("the light shows a blocked agent or a question as blocked, an attention as waiting, the agent's status, else the run", () => {
  const T = (status) => ({ terminal: { status } });
  assert.equal(d.light(T("blocked")), "blocked");
  assert.equal(d.light({ cli: { status: "blocked" } }), "blocked");
  assert.equal(d.light({ attention: "question" }), "blocked");
  assert.equal(d.light({ attention: "review" }), "waiting");
  assert.equal(d.light(T("working")), "working");
  assert.equal(d.light({ cli: { status: "working" } }), "working");
  assert.equal(d.light(T("idle")), "idle");
  assert.equal(d.light({ run: { state: "running" } }), "running");
  assert.equal(d.light({ run: { state: "done" } }), "idle");
  assert.equal(d.light({}), "idle");
});

test("an agent that ended its turn with its run open waits for the developer", () => {
  assert.equal(d.turnWaits({ run: {}, terminal: { status: "idle" } }), true);
  assert.equal(d.turnWaits({ run: {}, cli: { status: "done" } }), true);
  assert.equal(d.turnWaits({ run: {}, terminal: { status: "working" } }), false);
  assert.equal(d.turnWaits({ terminal: { status: "idle" } }), false);
});

test("the run line says the ticket's state, where the agent runs and what it does, and how long the run is on", () => {
  const ago = (min) => Date.now() - min * 60000;
  assert.equal(
    d.runLine({
      state: "working",
      terminal: { status: "blocked" },
      run: { started: ago(5) },
    }),
    "working · waits for you · 5m",
  );
  assert.equal(d.runLine({ state: "working", terminal: { status: "live2" } }), "working · live2");
  assert.equal(d.runLine({ state: "working", terminal: { status: null } }), "working · live");
  assert.equal(
    d.runLine({
      state: "working",
      cli: { status: "idle" },
      run: { started: ago(120) },
    }),
    "working · herdr CLI · idle · 2h",
  );
  assert.equal(
    d.runLine({
      state: "working",
      run: { state: "running", started: ago(3000) },
    }),
    "working · running, no terminal here · 2d",
  );
  assert.equal(
    d.runLine({
      state: "review",
      run: { state: "failed", started: Date.now() },
    }),
    "review · failed · now",
  );
  assert.equal(d.runLine({ state: "todo" }), "todo");
});

test("why says what the row waits for: the agent in the app, in the herdr CLI, or the attention", () => {
  assert.equal(d.why({ terminal: { status: "blocked" } }), "Agent waits for you");
  assert.equal(d.why({ cli: { status: "blocked" } }), "Agent waits for you (herdr CLI)");
  assert.equal(d.why({ attention: "plan_ready" }), "Plan ready");
  assert.equal(d.why({ attention: "question" }), "Asked a question");
  assert.equal(d.why({}), null);
});
