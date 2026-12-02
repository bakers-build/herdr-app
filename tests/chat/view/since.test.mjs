// The Since you left card: the sinceCard case of summary.test.mjs.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, agent, space, textOf, useBakery } from "../../fixtures/bakery.ts";

const { theme } = await import("herdr");
const { forgetCommands } = await import("../../../mods/bakers/core/helper.js");
const { KEY_CONFIG } = await import("../../../mods/bakers/shell/store.js");
const { KEY_GLANCE, KEY_SUMMARY, forgetGlance, summaryFor } = await import(
  "../../../mods/bakers/chat/glance.js"
);
const { sinceCard } = await import("../../../mods/bakers/chat/view/since.js");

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

test("the Since you left card names a summary as a model's words, and keeps the line from the log", () => {
  on();
  fake.agents = [agent("t1", "done", { tab_name: "importer" })];
  fake.shared[KEY_GLANCE] = { on: true, by: { t1: gline("t1") } };
  fake.shared[KEY_SUMMARY] = {
    t1: {
      id: "t1-last",
      by: "own/",
      state: "The importer is fixed.",
      needs: "Answer the changelog question.",
    },
  };
  const s = { away: "47 minutes", messages: 2, words: 40, facts: "Edited 2 files", said: null };
  const card = textOf(
    sinceCard(
      theme(),
      s,
      summaryFor("t1"),
      () => {},
      () => {},
    ),
  );
  assert.match(
    card,
    /Summary · written by a model, may be wrong The importer is fixed\. Needs you: Answer the changelog question\. From the log, not from the summary: Edited 2 files/,
  );
  assert.match(
    textOf(
      sinceCard(
        theme(),
        s,
        null,
        () => {},
        () => {},
      ),
    ),
    /words From the log: Edited 2 files/,
  );
});
