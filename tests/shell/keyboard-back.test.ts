// Each view of the mod that can have the keyboard has it again after an overlay with a terminal (rule K18
// in docs/architecture.md), and not when it is hidden by then. tests/core/keyboard.test.ts has the rule.
import { beforeEach, expect, test } from "bun:test";
import { inFront } from "../fixtures/front";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { asCopy, env, flush, load, mount, reset, retire } from "../harness";

const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const { openRoute, openTerminal }: any = await import("../../mods/bakers/core/router.js");

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
  backend({});
  env.shared["bakers.selected"] = "SHOP-41";
  env.shared["bakers.project"] = "p1";
});

type Case = {
  front: "ticket" | "project";
  props: Record<string, unknown>;
  /** What of the view has the keyboard; its handle unless named. */
  part?: string;
  /** What is chosen beside or above it. */
  tab?: Record<string, unknown>;
  hide: () => void;
};
const hideSide = () => {
  env.shared["bakers.sideHidden"] = true;
};
const hideTree = () => {
  findNode(env.layout, "sidebar").hidden = true;
};
const other = (key: string, kind: string, tab: string) => () => {
  env.shared[key] = { [kind]: tab };
};
const side = (kind: string, tab: string) => ({ "bakers.sideTab": { [kind]: tab } });

const CASES: Record<string, Case> = {
  "the ticket's text": {
    front: "ticket",
    props: { view: "ticket.context" },
    hide: () => inFront.showDetail("project"),
  },
  "the tabs above the project": {
    front: "project",
    props: { view: "shell.left", kind: "project" },
    hide: () => inFront.showDetail("ticket"),
  },
  "the project's overview": {
    front: "project",
    props: { view: "project.context" },
    tab: { "bakers.leftTab": { project: "overview" } },
    hide: other("bakers.leftTab", "project", "conversation"),
  },
  "the ticket's Properties": {
    front: "ticket",
    props: { view: "ticket.properties" },
    tab: side("ticket", "properties"),
    hide: hideSide,
  },
  "the ticket's Comments": {
    front: "ticket",
    props: { view: "ticket.comments" },
    tab: side("ticket", "comments"),
    hide: other("bakers.sideTab", "ticket", "properties"),
  },
  "the ticket's earlier runs": {
    front: "ticket",
    props: { view: "ticket.runs" },
    tab: side("ticket", "run"),
    hide: hideSide,
  },
  "the project's Properties": {
    front: "project",
    props: { view: "project.properties" },
    tab: side("project", "project-properties"),
    hide: other("bakers.sideTab", "project", "threads"),
  },
  "the project's Threads": {
    front: "project",
    props: { view: "thread.list" },
    tab: side("project", "threads"),
    hide: hideSide,
  },
  "the active runs": {
    front: "ticket",
    props: { view: "ticket.active-runs" },
    hide: hideTree,
  },
  "the tree": { front: "ticket", props: { view: "ticket.tree" }, hide: hideTree },
  "the tree's search": {
    front: "ticket",
    props: { view: "ticket.tree" },
    part: "search",
    hide: hideTree,
  },
};

/** The view has the keyboard, and a terminal is opened over it from cmd-K. */
async function opened({ front, props, tab, part = "handle" }: Case) {
  Object.assign(env.shared, tab);
  inFront.showDetail(front);
  const Bakers = await load("bakers/main.js");
  const view = mount(Bakers, props);
  await flush(3);
  inFront.returnKeyboard(); // takes note of an overlay that an earlier test closed
  await flush(3);
  const it = view.inner[part];
  for (const name of ["handle", "search"]) if (view.inner[name]) view.inner[name].focused = false;
  it.focus();
  const over = (id: string, route: string) =>
    asCopy(id, () => mount(Bakers, { view: route, overlay: id }));
  const palette = openRoute("ticket.actions", { ticket: "SHOP-41" });
  over(palette, "ticket.actions");
  // the overlay takes it
  if (part === "handle") it.focused = false;
  else it.blur();
  retire(palette);
  const id = openTerminal("ticket.run-bar", { ticket: "SHOP-41" }, "t9");
  over(id, "ticket.run-bar");
  inFront.returnKeyboard();
  return {
    it,
    close: async () => {
      retire(id);
      inFront.returnKeyboard();
      await flush(3);
    },
  };
}

test.each(Object.keys(CASES))(
  "after a terminal's overlay %s has the keyboard again",
  async (name) => {
    const { it, close } = await opened(CASES[name]);
    expect(it.focused).toBe(false);
    await close();
    expect(it.focused).toBe(true);
  },
);

test.each(Object.keys(CASES))("but not once %s is hidden", async (name) => {
  const { it, close } = await opened(CASES[name]);
  CASES[name].hide();
  await close();
  expect(it.focused).toBe(false);
});
