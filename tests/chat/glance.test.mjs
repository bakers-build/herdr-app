// The setting Summaries (off by default): two lines by a model on the Since you left card, above the line from the log.
// The glance cases of summary.test.mjs: the helper's glance and summary asks, and what summaryFor gives.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, fakeCx, agent, space, useBakery } from "../fixtures/bakery.ts";

const { forgetCommands } = await import("../../mods/bakers/core/helper.js");
const { KEY_CONFIG, setting } = await import("../../mods/bakers/shell/store.js");
const { KEY_GLANCE, KEY_SUMMARY, SUMMARY_BATCH, forgetGlance, pollGlance, summarize, summaryFor } =
  await import("../../mods/bakers/chat/glance.js");

useBakery();

const now = Date.now();
const gline = (terminal, extra = {}) => ({
  type: "glance",
  terminal,
  agent: "claude",
  path: "/l.jsonl",
  id: `${terminal}-last`,
  edited: 2,
  commands: 1,
  tests: "passed",
  test: "pytest",
  said: "The parser skips empty lines.",
  ended: now - 60000,
  ...extra,
});
const on = (yes = true) => {
  fake.shared[KEY_CONFIG] = { file: yes ? { summaries: "on" } : {}, bad: false, text: "{}" };
};
// A helper with `glance` and `summary`. `answers`: terminal → the helper's line or error for it.
const helper =
  (lines, answers, commands = ["version", "glance", "summary"]) =>
  (_cmd, argv) => {
    const which = argv[0];
    const body =
      which === "version"
        ? [{ type: "version", commands }]
        : which === "glance"
          ? lines
          : which === "summary"
            ? [answers[argv[2]] ?? { type: "error", code: "summary-failed", message: "no" }]
            : which === "summary-usage"
              ? (answers.usage ?? [])
              : which === "summary-models"
                ? [
                    answers.models?.[argv[2]] ?? {
                      type: "error",
                      code: "models-failed",
                      message: "no",
                    },
                  ]
                : [];
    return {
      code: 0,
      stdout: [
        { type: "header", protocol: 1, sidecar: "0.1.0", cmd: which },
        ...body,
        { type: "end", ok: true, ms: 1 },
      ]
        .map((o) => JSON.stringify(o))
        .join("\n"),
    };
  };
const asked = () => log.exec.filter((e) => e[1][0] === "summary").map((e) => e[1][2]);
const sum = (terminal, state, needs = null) => ({
  type: "summary",
  terminal,
  id: `${terminal}-last`,
  state,
  needs,
  model: "claude-haiku-5-5",
  cached: false,
});

beforeEach(() => {
  forgetGlance();
  forgetCommands();
  fake.spaces = [
    space("sp1", {
      name: "shop",
      tabs: [
        { id: "a", status: "done", name: "importer" },
        { id: "b", status: "done", name: "docs" },
      ],
    }),
  ];
  fake.agents = [
    agent("t1", "done", { tab: "a", tab_name: "importer" }),
    agent("t2", "done", { tab: "b", tab_name: "docs" }),
  ];
});

test("summaries off: the helper is never asked, and no card changes", async () => {
  on(false);
  fake.exec = helper([gline("t1"), gline("t2")], { t1: sum("t1", "x") });
  const cx = fakeCx();
  await pollGlance(cx, true);
  assert.deepEqual(asked(), []);
  assert.equal(fake.shared[KEY_SUMMARY], undefined);
  assert.equal(summaryFor("t1"), null);
  // A summary kept from before it was turned off is not shown.
  fake.shared[KEY_SUMMARY] = {
    t1: { id: "t1-last", by: "own/", state: "Old words.", needs: null },
  };
  assert.equal(summaryFor("t1"), null);
});

test("summaries on: each stopped turn is asked once, a few agents at a time; a failure keeps the facts", async () => {
  on();
  fake.agents.push(
    agent("t3", "working"),
    agent("t4", "done"),
    agent("t5", "done"),
    agent("t6", "blocked"),
  );
  const lines = [
    gline("t1"),
    gline("t2"),
    gline("t3"),
    gline("t4", { agent: "agy" }),
    gline("t5", { ended: now - 13 * 3600000 }),
    gline("t6"),
  ];
  fake.exec = helper(lines, {
    t1: sum("t1", "The importer is fixed and tested.", "Say whether to update the changelog."),
  });
  const cx = fakeCx();
  await pollGlance(cx, true);
  assert.deepEqual(
    asked(),
    ["t1", "t2", "t5"],
    "the agents that stopped, the newest first, in one batch: one agent a call; one that stopped 13 hours ago too",
  );
  assert.deepEqual(log.exec.find((e) => e[1][0] === "summary")[1].slice(0, 5), [
    "summary",
    "--terminal",
    "t1",
    "--cache",
    "/home/test/.config/herdr-app/flockbook/cache.json",
  ]);
  assert.deepEqual(summaryFor("t1"), {
    id: "t1-last",
    by: "own/",
    v: 5,
    state: "The importer is fixed and tested.",
    needs: "Say whether to update the changelog.",
    model: "claude-haiku-5-5",
  });
  assert.deepEqual(fake.shared[KEY_SUMMARY].t2, { id: "t2-last", by: "own/", v: 5, failed: true });
  assert.equal(summaryFor("t2"), null, "a failed summary shows nothing");
  await pollGlance(cx, true);
  await pollGlance(cx, true);
  assert.deepEqual(
    asked(),
    ["t1", "t2", "t5"],
    "not again for the same turns; none for a working or waiting agent, or one whose program writes none",
  );
  // The agent wrote more: the old words are for another turn, and the new turn is asked.
  fake.shared[KEY_GLANCE] = {
    on: true,
    by: { ...fake.shared[KEY_GLANCE].by, t1: gline("t1", { id: "t1-next" }) },
  };
  assert.equal(summaryFor("t1"), null);
  await summarize(cx);
  assert.deepEqual(asked(), ["t1", "t2", "t5", "t1"]);
  // A summary kept by an older mod (it asked for other lines): it shows, and its turn is asked once more.
  fake.shared[KEY_GLANCE] = { on: true, by: { ...fake.shared[KEY_GLANCE].by, t1: gline("t1") } };
  fake.shared[KEY_SUMMARY] = {
    ...fake.shared[KEY_SUMMARY],
    t1: { id: "t1-last", by: "own/", state: "Old words.", needs: null },
  };
  assert.equal(summaryFor("t1").state, "Old words.");
  await summarize(cx);
  await summarize(cx);
  assert.deepEqual(asked(), ["t1", "t2", "t5", "t1", "t1"]);
  assert.equal(summaryFor("t1").v, 5);
});

test("summaries on, many agents stopped: at most three are asked at a time, the rest the next time", async () => {
  on();
  assert.equal(SUMMARY_BATCH, 3);
  fake.agents = ["t1", "t2", "t3", "t4", "t5"].map((t) => agent(t, "done"));
  const answers = Object.fromEntries(
    ["t1", "t2", "t3", "t4"].map((t) => [t, sum(t, `About ${t}.`)]),
  );
  fake.exec = helper(
    fake.agents.map((a) => gline(a.address.replace(/^hc:/, ""))),
    answers,
  );
  const cx = fakeCx();
  await pollGlance(cx, true);
  assert.deepEqual(asked(), ["t1", "t2", "t3"]);
  assert.deepEqual(
    ["t1", "t2", "t3", "t4"].map((t) => summaryFor(t)?.state ?? null),
    ["About t1.", "About t2.", "About t3.", null],
  );
  await summarize(cx);
  assert.deepEqual(asked(), ["t1", "t2", "t3", "t4", "t5"]);
  assert.equal(summaryFor("t4").state, "About t4.");
  assert.deepEqual(
    fake.shared[KEY_SUMMARY].t5,
    { id: "t5-last", by: "own/", v: 5, failed: true },
    "one that fails does not stop the others",
  );
  await summarize(cx);
  assert.equal(asked().length, 5);
});

test("summaries on, two copies of the mod look at the same time: one asks, the other sees it busy", async () => {
  fake.exec = helper([gline("t1"), gline("t2")], {
    t1: sum("t1", "About t1."),
    t2: sum("t2", "About t2."),
  });
  const cx = fakeCx();
  await pollGlance(cx, true);
  on();
  forgetCommands();
  await Promise.all([summarize(cx), summarize(cx)]);
  assert.deepEqual(asked(), ["t1", "t2"], "each turn once");
  await summarize(cx);
  assert.deepEqual(asked(), ["t1", "t2"], "free again after: nothing new to ask");
});

test("summaries on, an older helper without `summary`: nothing is asked", async () => {
  on();
  fake.exec = helper([gline("t1")], {}, ["version", "glance"]);
  await pollGlance(fakeCx(), true);
  assert.deepEqual(asked(), []);
});

test("summaries on, but off in the helper's file: the turn is not marked as failed", async () => {
  on();
  fake.exec = helper([gline("t1")], {
    t1: { type: "error", code: "summaries-off", message: "off" },
  });
  await pollGlance(fakeCx(), true);
  assert.equal(fake.shared[KEY_SUMMARY]?.t1, undefined);
});

test("summary written by: each agent's own program by default; one program reads every agent, with the model named", async () => {
  on();
  forgetGlance();
  fake.agents = [agent("t1", "done"), agent("t2", "done"), agent("t3", "done")];
  const lines = [gline("t1"), gline("t2", { agent: "codex" }), gline("t3", { agent: "agy" })];
  fake.exec = helper(lines, {
    t1: sum("t1", "One."),
    t2: sum("t2", "Two."),
    t3: sum("t3", "Three."),
  });
  const cx = fakeCx();
  await pollGlance(cx, true);
  for (let i = 0; i < 4; i++) await summarize(cx);
  assert.deepEqual(
    asked(),
    ["t1", "t2"],
    "own: Claude Code, Codex and pi agents; no program can write for the fourth",
  );
  // One program for all: every agent's turn is asked again, by it.
  fake.shared[KEY_CONFIG] = {
    file: { summaries: "on", summary_by: "pi", summary_model: " opencode-go/glm-5.3-flash " },
    bad: false,
    text: "{}",
  };
  assert.equal(setting("summary_model"), "opencode-go/glm-5.3-flash");
  assert.equal(
    summaryFor("t1"),
    null,
    "the words of the program before are not shown as this one's",
  );
  for (let i = 0; i < 4; i++) await summarize(cx);
  assert.deepEqual(asked(), ["t1", "t2", "t1", "t2", "t3"]);
  assert.equal(summaryFor("t3").by, "pi/opencode-go/glm-5.3-flash");
});
