// The Asks' question state in shared("bakers-ask.state") and its terminal helpers: the state cases of bakers-ask-io.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fake, log, useBakery } from "../fixtures/bakery.ts";

const st = await import("../../mods/bakers/ask/state.js");

useBakery();

test("the state is empty until a current record is stored", () => {
  assert.deepEqual(st.readState(), { schema: 1, asks: [], answered: [] });
  fake.shared[st.KEY] = { schema: 9, asks: [] };
  assert.deepEqual(st.readState().asks, []);
  fake.shared[st.KEY] = { schema: 1, asks: [{ id: "a" }], answered: [] };
  assert.equal(st.readState().asks.length, 1);
});

test("update stores a change and writes nothing when nothing changed", () => {
  st.update(() => {});
  assert.equal(log.shared.length, 0);
  const out = st.update((s) => {
    s.asks.push({ id: "a" });
    return "r";
  });
  assert.equal(out, "r");
  assert.equal(log.shared.length, 1);
  assert.equal(st.readState().asks[0].id, "a");
});

test("hash is stable and tells texts apart", () => {
  assert.equal(st.hash("abc"), st.hash("abc"));
  assert.notEqual(st.hash("abc"), st.hash("abd"));
});

test("an agent's status is a word or an object, and its report the report or the status object", () => {
  assert.equal(st.statusOf({ status: "blocked" }), "blocked");
  assert.equal(st.statusOf({ status: { state: "working" } }), "working");
  assert.equal(st.statusOf(null), null);
  assert.deepEqual(st.reportOf({ report: { msg: "r" }, status: { msg: "s" } }), { msg: "r" });
  assert.deepEqual(st.reportOf({ status: { msg: "s" } }), { msg: "s" });
  assert.equal(st.reportOf({ status: "blocked" }), null);
  assert.equal(st.msgOf({ status: { msg: "s" } }), "s");
  assert.equal(st.msgOf({}), "");
});

test("a live terminal is found by address; a closed one is not", () => {
  fake.terminals = [
    { address: "a", state: "live" },
    { address: "b", state: "closed" },
  ];
  assert.equal(st.liveTerminal("a").address, "a");
  assert.equal(st.liveTerminal("b"), null);
});

test("an app ask is still asking while its terminal is blocked on the same message", () => {
  fake.terminals = [{ address: "a", state: "live", status: { state: "blocked", msg: "m" } }];
  assert.equal(st.stillAsking({ address: "a", msg: "m" }), true);
  assert.equal(st.stillAsking({ address: "a", msg: "other" }), false);
  assert.equal(st.stillAsking({ address: "zz", msg: "m" }), false);
});

test("a herdr CLI ask is still asking while its pane is blocked", () => {
  assert.equal(st.stillAsking({ address: "cli:p1" }), false);
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "blocked" }];
  assert.equal(st.stillAsking({ address: "cli:p1" }), true);
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "working" }];
  assert.equal(st.stillAsking({ address: "cli:p1" }), false);
});

test("agentFor finds the agent of a terminal", () => {
  fake.agents = [{ address: "a", pane: "p" }];
  assert.equal(st.agentFor("a").pane, "p");
  assert.equal(st.agentFor("b"), null);
});

test("an agent is named by its tab, else its terminal title, else its program", () => {
  assert.equal(st.agentName(null, { name: "T", address: "a" }), "T");
  assert.equal(st.agentName(null, { address: "a" }), "a");
  assert.equal(st.agentName(null, null), "agent");
  assert.equal(st.agentName({ tab_name: "Readme" }, null), "Readme");
  assert.equal(
    st.agentName({ tab_name: "3", title: "* Fix login", program: { name: "claude" } }, null),
    "Fix login",
  );
  assert.equal(
    st.agentName({ tab_name: "3", title: "claude", program: { name: "claude" } }, null),
    "claude",
  );
  assert.equal(st.agentName({ tab_name: "3", address: "a" }, null), "3");
  assert.equal(st.agentName({ tab_name: "", address: "a" }, null), "a");
});

test("age says now, minutes, hours and days", () => {
  assert.equal(st.age(30_000), "now");
  assert.equal(st.age(5 * 60000), "5m");
  assert.equal(st.age(3 * 3600000), "3h");
  assert.equal(st.age(50 * 3600000), "2d");
});
