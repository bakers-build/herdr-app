import { afterEach, beforeEach, expect, test } from "bun:test";
import { bakersLayout } from "../../scripts/layout.js";
import { activeSpace, applies, live, resetMod, ticketPanel } from "../fixtures/shop";
import { env, flush, reset, sent } from "../harness";

const terminal: any = await import("../../mods/bakers/ticket/terminal.js");
const { findNode, hidePanel, showPanel, withoutNode }: any = await import(
  "../../mods/bakers/core/herdr.js"
);
const machineState: any = await import("../../mods/bakers/machine/state.js");
const commands: any = await import("../../mods/bakers/ticket/view/commands.js");
const tabs: any = await import("../../mods/bakers/ticket/tabs.js");
const registry: any = await import("../../mods/bakers/core/registry.js");
const main = await Bun.file(new URL("../fixtures/herdr-main.json", import.meta.url)).json();
const main21 = await Bun.file(
  new URL("../fixtures/herdr-main-0.1.21.json", import.meta.url),
).json();

beforeEach(() => {
  reset();
  resetMod();
});

test("runTerminal finds a live run by identifier or UUID, local or remote", () => {
  env.terminals = [live("vps/t7", "uuid-41")];
  expect(terminal.runTerminal("SHOP-41", "uuid-41")?.address).toBe("vps/t7");
  expect(terminal.runTerminal("SHOP-41")).toBeUndefined();
  env.terminals = [live("t7")];
  expect(terminal.runTerminal("SHOP-41")?.address).toBe("t7");
});

test("runTerminal prefers the live terminal that waits, else the first live one", () => {
  const first = live("t7", "SHOP-41", { status: "working" });
  const vps = live("vps/t2", "uuid-41", { status: "blocked" });
  env.terminals = [first, vps];
  expect(terminal.runTerminal("SHOP-41", "uuid-41")?.address).toBe("vps/t2");
  env.terminals = [first, { ...vps, status: "idle" }];
  expect(terminal.runTerminal("SHOP-41", "uuid-41")?.address).toBe("t7");
  env.terminals = [first, { ...vps, state: "exited" }];
  expect(terminal.runTerminal("SHOP-41", "uuid-41")?.address).toBe("t7");
});

test("runTerminal skips a finished run", () => {
  env.terminals = [live("t6", "SHOP-41", { state: "exited" }), live("t7")];
  expect(terminal.runTerminal("SHOP-41")?.address).toBe("t7");
  env.terminals = [live("t6", "SHOP-41", { state: "exited" })];
  expect(terminal.runTerminal("SHOP-41")).toBeUndefined();
});

const active = { runs: [{ uuid: "r1", closed: false }], claim_machine: "studio-mac" };

test("runReason names a machine Herdr is not connected to", () => {
  env.machines = [{ name: null, layout: "ready" }];
  expect(terminal.runReason(active, undefined)).toBe(
    "The run is on studio-mac, which Herdr is not connected to",
  );
});

test("runReason on a connected machine, without a run or without a machine: no live terminal", async () => {
  env.machines = [
    { name: null, layout: "ready" },
    { name: "studio-mac", layout: "ready" },
  ];
  expect(terminal.runReason(active, undefined)).toBe("No live run terminal");
  env.machines = [];
  expect(terminal.runReason({ runs: [], claim_machine: "studio-mac" }, undefined)).toBe(
    "No live run terminal",
  );
  expect(terminal.runReason({ ...active, claim_machine: null }, undefined)).toBe(
    "No live run terminal",
  );
  expect(terminal.runReason(active, live("t7"))).toBe(null);
});

test("runReason: a machine Herdr has under another name is connected", () => {
  const m = { uuid: "0b7c1f0e-1111-4222-8333-444455556666", hostKey: "k1", name: "studio-mac" };
  machineState.setMachines({ machines: [{ ...m, address: "ssh://cw@studio" }], updated: 1 });
  env.shared["bakers.sshNames"] = { [m.uuid]: "bb-studio-mac" };
  env.machines = [
    { name: null, layout: "ready" },
    { name: "bb-studio-mac", layout: "ready" },
  ];
  expect(terminal.runReason(active, undefined)).toBe("No live run terminal");
  env.machines = [{ name: "worker", layout: "ready" }];
  expect(terminal.runReason(active, undefined)).toContain("not connected to");
  env.shared["bakers.machineIds"] = { worker: "k1" };
  expect(terminal.runReason(active, undefined)).toBe("No live run terminal");
});

const foreign = (executor: string | null, closed = false) => ({
  runs: [{ uuid: "r1", closed, executor }],
  claim_machine: "studio-mac", // Herdr is not connected to it
});

test("runReason names another executor, before the machine", () => {
  expect(terminal.runReason(foreign("orca"), undefined)).toBe(
    "The run's terminal is in orca, not in Herdr",
  );
});

test("runReason: herdr-core and an unknown executor behave as before", () => {
  for (const e of ["herdr-core", null])
    expect(terminal.runReason(foreign(e), undefined)).toBe(
      "The run is on studio-mac, which Herdr is not connected to",
    );
});

test("runReason: an ended run's executor does not count", () => {
  expect(terminal.runReason({ ...foreign("orca", true), claim_machine: null }, undefined)).toBe(
    "No live run terminal",
  );
});

test("runReason: a live terminal here shows whatever the executor says", () => {
  expect(terminal.runReason(foreign("orca"), live("t7"))).toBe(null);
});

// The run inside the panel: the selection, Herdr's layout and its terminals, as the window task
// sees them.

/** Selects a ticket (or none) with the panel shown on `child`. */
function select(id: string | null, child = "ticket") {
  activeSpace();
  env.shared["bakers.selected"] = id;
  env.focused = { space: "s1", tab: "t0", pane: "p1" };
  findNode(env.layout, "panel").hidden = false;
  findNode(env.layout, "panel-body").active = child;
}

const col = () => findNode(env.layout, "run");
const panel = () => findNode(env.layout, "panel");
const sets = () => sent().filter(([c]) => c === "layout.set") as [string, any][];
const HEADER = {
  id: "run-header",
  type: "block",
  size: { px: 32 },
  resizable: false,
  content: { mod: "bakers", props: { view: "ticket.run" } },
};

/** The selected SHOP-41's run t7 shown in the panel, applied. */
async function shown() {
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.syncRun();
  await applies();
}

beforeEach(() => {
  env.layout = bakersLayout(structuredClone(main));
});

afterEach(() => {
  // Herdr never takes the run over: no terminal command, no relabel, no close, no agent.focus, no hc.
  for (const [c] of sent() as [string][]) {
    expect(c.startsWith("terminal.")).toBe(false);
    expect(c.startsWith("pane.close")).toBe(false);
    expect(c.includes("label")).toBe(false);
    expect(c).not.toBe("agent.focus");
  }
  // the layout is the only thing written outside run()
  expect(
    env.calls.filter((c) => c.fn === "exec" && !String(c.args[0]).endsWith("herdr-app")),
  ).toEqual([]);
});

test("a live run of the selected ticket shows below the panel body, 1:1, focus untouched", () => {
  select("SHOP-41");
  const before = structuredClone(env.layout);
  env.terminals = [live("t7")];
  terminal.syncRun();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  const tree = sets()[0][1].layout;
  const p = findNode(tree, "panel");
  expect(p.children.map((c: any) => c.id)).toEqual(["panel-body", "run"]);
  expect(findNode(tree, "panel-body").size).toEqual({ weight: 1 });
  expect(findNode(tree, "work-body").children.map((c: any) => c.id)).toEqual(["main", "panel"]);
  const { children, ...column } = findNode(tree, "run");
  expect(column).toEqual({ id: "run", type: "column", size: { weight: 1 }, hidden: false });
  expect(children).toEqual([
    HEADER,
    {
      id: "run-stack",
      type: "stack",
      size: { weight: 1 },
      active: "run-terminal",
      children: [{ id: "run-terminal", type: "block", content: { terminal: "t7" } }],
    },
  ]);
  // the rest of the tree is as read, the panel's size included
  const rest = structuredClone(tree);
  findNode(rest, "panel").children = findNode(before, "panel").children;
  expect(rest).toEqual(before);
  expect(p.size).toEqual({ weight: 7 });
});

test("a remote run shows by its address", () => {
  select("SHOP-41");
  env.terminals = [live("vps/t7")];
  terminal.syncRun();
  expect(findNode(sets()[0][1].layout, "run-terminal").content).toEqual({ terminal: "vps/t7" });
});

test("an unchanged tick writes nothing", async () => {
  await shown();
  terminal.syncRun();
  terminal.syncRun(Date.now() + 5000);
  expect(sent()).toEqual([]);
});

test("another selected ticket shows its run, keeping the split the user dragged", async () => {
  await shown();
  col().size = { weight: 2 };
  findNode(env.layout, "panel-body").size = { weight: 3 };
  select("SHOP-56");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  const tree = sets()[0][1].layout;
  expect(findNode(tree, "run").size).toEqual({ weight: 2 });
  expect(findNode(tree, "panel-body").size).toEqual({ weight: 3 });
  expect(findNode(tree, "run-terminal").content).toEqual({ terminal: "t9" });
});

test("no run, another ticket without one, or the panel on Files hides the run once", async () => {
  for (const away of [
    () => select(null),
    () => select("SHOP-56"),
    () => select("SHOP-41", "files"),
  ]) {
    await shown();
    panel().size = { px: 600 };
    away();
    terminal.syncRun();
    expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
    await applies();
    terminal.syncRun();
    expect(sent()).toEqual([]);
    expect(env.terminals).toEqual([live("t7")]);
  }
});

test("a hidden run comes back with layout.show only", async () => {
  await shown();
  col().hidden = true;
  terminal.syncRun();
  expect(sent()).toEqual([["layout.show", { id: "run" }]]);
});

test("a finished run never shows", () => {
  select("SHOP-41");
  env.terminals = [live("t7", "SHOP-41", { state: "exited" })];
  terminal.syncRun();
  expect(sent()).toEqual([]);
});

test("the header left alone gets a new run's terminal", async () => {
  await shown();
  col().children = col().children.filter((c: any) => c.id !== "run-terminal");
  env.terminals = [live("t8")];
  terminal.syncRun();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  const run = findNode(sets()[0][1].layout, "run");
  expect(run.children.map((c: any) => c.id)).toEqual(["run-header", "run-stack"]);
  expect(findNode(run, "run-terminal").content).toEqual({ terminal: "t8" });
});

test("Hide keeps the run hidden across selections and new runs", async () => {
  await shown();
  panel().size = { px: 600 };
  terminal.hideRun();
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
  await applies();
  terminal.syncRun();
  select("SHOP-56");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  select("SHOP-41");
  env.terminals = [live("t8")];
  terminal.syncRun();
  expect(sent()).toEqual([]);
});

test("a shown or hidden run never changes the panel's size; a dragged width stays", async () => {
  expect(panel().size).toEqual({ weight: 7 });
  await shown();
  expect(panel().size).toEqual({ weight: 7 });
  select("SHOP-56");
  terminal.syncRun();
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
  await applies();
  expect(panel().size).toEqual({ weight: 7 });
  expect(col().hidden).toBe(true);
  panel().size = { px: 462 };
  select("SHOP-41");
  terminal.syncRun();
  expect(sent()).toEqual([["layout.show", { id: "run" }]]);
  await applies();
  expect(panel().size).toEqual({ px: 462 });
  expect(col().hidden).toBe(false);
  select("SHOP-56");
  terminal.syncRun();
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
  await applies();
  expect(panel().size).toEqual({ px: 462 });
});

test("a panel dragged to 368 px stays 368 px while a run shows and goes", async () => {
  panel().size = { px: 368 };
  await shown();
  expect(panel().size).toEqual({ px: 368 });
  panel().size = { px: 480 };
  select("SHOP-56");
  terminal.syncRun();
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
  await applies();
  expect(panel().size).toEqual({ px: 480 });
});

test("a layout.set for a new run copies the panel's weight unchanged", async () => {
  await shown();
  env.terminals = [live("t9")];
  terminal.syncRun();
  expect(sets().length).toBe(1);
  expect(findNode(sets()[0][1].layout, "panel").size).toEqual({ weight: 7 });
});

test("the module no longer exports a panel width", () => {
  expect("PANEL_PX" in terminal).toBe(false);
  expect("RUN_PX" in terminal).toBe(false);
});

test("a run column an older version put into work-body moves into the panel in one write", () => {
  const body = findNode(env.layout, "work-body");
  env.layout = withoutNode(env.layout, "run");
  findNode(env.layout, "work-body").children.splice(1, 0, {
    id: "run",
    type: "column",
    size: { weight: 1 },
    children: [HEADER, { id: "run-terminal", type: "block", content: { terminal: "t7" } }],
  });
  expect(body).toBeDefined();
  select("SHOP-56");
  terminal.syncRun();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  const tree = sets()[0][1].layout;
  expect(findNode(tree, "work-body").children.map((c: any) => c.id)).toEqual(["main", "panel"]);
  expect(findNode(tree, "panel").children.map((c: any) => c.id)).toEqual(["panel-body", "run"]);
  expect(findNode(tree, "run").hidden).toBe(true);
});

test("without a run column and nothing to show, no write; a run adds the column", () => {
  env.layout = withoutNode(env.layout, "run");
  select("SHOP-41");
  terminal.syncRun();
  expect(sent()).toEqual([]);
  env.terminals = [live("t7")];
  terminal.syncRun();
  expect(findNode(sets()[0][1].layout, "panel").children.map((c: any) => c.id)).toEqual([
    "panel-body",
    "run",
  ]);
});

test("no panel or no panel-body, no call", () => {
  select("SHOP-41");
  env.terminals = [live("t7")];
  env.layout = withoutNode(env.layout, "panel-body");
  terminal.syncRun();
  env.layout = { id: "root", children: [] };
  terminal.syncRun();
  expect(sent()).toEqual([]);
});

test("a run labelled with the ticket's UUID shows once the store knows it", async () => {
  env.terminals = [live("t7", "u41")];
  select("SHOP-41");
  terminal.syncRun();
  expect(sent()).toEqual([]);
  await ticketPanel();
  env.layout = bakersLayout(structuredClone(main));
  select("SHOP-41");
  env.calls.length = 0;
  terminal.syncRun();
  expect(findNode(sets()[0][1].layout, "run-terminal").content).toEqual({ terminal: "t7" });
});

test("does not repeat a write while layout() lags", async () => {
  select("SHOP-41");
  env.terminals = [live("t7")];
  const t0 = Date.now();
  terminal.syncRun(t0);
  await flush(2); // Herdr took it, layout() does not show it yet
  terminal.syncRun(t0 + 1000);
  expect(sets()).toHaveLength(1);
  terminal.syncRun(t0 + 3000);
  expect(sets()).toHaveLength(2);
});

test("the task is registered synchronous, every second", () => {
  const task = registry.get("window.task", "ticket.run");
  expect(task.every).toBe(1000);
  expect(task.run()).toBeUndefined();
});

// The run stack: the agent's run first, then the ticket's Execute shells, switched with
// layout.select.

/** A live Execute shell of a ticket, opened at `opened` ms. */
const shell = (address: string, opened: string, id = "SHOP-41") => ({
  address,
  state: "live",
  labels: { "bakers.exec": id, "bakers.opened": opened },
});
const stack = () => findNode(env.layout, "run-stack");
const kids = (node: any) => node.children.map((c: any) => [c.id, c.content?.terminal]);

test("the run sits in run-stack with the ticket's shells after it, the agent active", () => {
  select("SHOP-41");
  env.terminals = [live("t7"), shell("vps/t21", "2000"), shell("t20", "1000")];
  terminal.syncRun();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  const run = findNode(sets()[0][1].layout, "run");
  expect(run.children.map((c: any) => c.id)).toEqual(["run-header", "run-stack"]);
  const s = findNode(run, "run-stack");
  expect(s.type).toBe("stack");
  expect(s.size).toEqual({ weight: 1 });
  expect(s.active).toBe("run-terminal");
  expect(kids(s)).toEqual([
    ["run-terminal", "t7"],
    ["run-x-t20", "t20"],
    ["run-x-vps-t21", "vps/t21"],
  ]);
  expect(terminal.STACK).toBe("run-stack");
});

test('only the active tab changed: layout.select {stack: "run-stack", child}, no layout.set', async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), shell("t20", "1000"), shell("vps/t21", "2000")];
  terminal.syncRun();
  await applies();
  env.shared["bakers.runTab"] = { "SHOP-41": "2000" };
  terminal.syncRun();
  expect(sent()).toEqual([["layout.select", { stack: "run-stack", child: "run-x-vps-t21" }]]);
  await applies();
  terminal.syncRun();
  expect(sent()).toEqual([]);
  env.shared["bakers.runTab"] = {};
  terminal.syncRun();
  expect(sent()).toEqual([["layout.select", { stack: "run-stack", child: "run-terminal" }]]);
});

test("a shell that ended leaves in one layout.set, the agent active again", async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), shell("t20", "1000"), shell("t21", "2000")];
  env.shared["bakers.runTab"] = { "SHOP-41": "2000" };
  terminal.syncRun();
  await applies();
  expect(stack().active).toBe("run-x-t21");
  env.terminals = [live("t7"), shell("t20", "1000"), { ...shell("t21", "2000"), state: "exited" }];
  terminal.syncRun();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  const s = findNode(sets()[0][1].layout, "run-stack");
  expect(s.active).toBe("run-terminal");
  expect(kids(s)).toEqual([
    ["run-terminal", "t7"],
    ["run-x-t20", "t20"],
  ]);
});

test("another ticket's shells never show; its selection stays in bakers.runTab", async () => {
  select("SHOP-56");
  env.terminals = [live("t7"), live("t9", "SHOP-56"), shell("t20", "1000")];
  env.shared["bakers.runTab"] = { "SHOP-41": "1000" };
  terminal.syncRun();
  await applies();
  expect(kids(stack())).toEqual([["run-terminal", "t9"]]);
  expect(stack().active).toBe("run-terminal");
  select("SHOP-41");
  terminal.syncRun();
  await applies();
  expect(kids(stack())).toEqual([
    ["run-terminal", "t7"],
    ["run-x-t20", "t20"],
  ]);
  expect(stack().active).toBe("run-x-t20");
  expect(env.shared["bakers.runTab"]).toEqual({ "SHOP-41": "1000" });
});

test("a run column without run-stack is rebuilt once", async () => {
  // the shape HERDRAPP-13 stored: the run terminal directly in the shown column
  select("SHOP-41");
  panel().size = { px: 462 };
  col().hidden = false;
  col().children = [HEADER, { id: "run-terminal", type: "block", content: { terminal: "t7" } }];
  env.terminals = [live("t7")];
  terminal.syncRun();
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  await applies();
  expect(col().children.map((c: any) => c.id)).toEqual(["run-header", "run-stack"]);
  expect(kids(stack())).toEqual([["run-terminal", "t7"]]);
  expect(panel().size).toEqual({ px: 462 });
  terminal.syncRun(Date.now() + 5000);
  expect(sent()).toEqual([]);
});

test("the run ends while shells live: the column hides, no terminal.kill", async () => {
  select("SHOP-41");
  panel().size = { px: 600 };
  env.terminals = [live("t7"), shell("t20", "1000")];
  terminal.syncRun();
  await applies();
  env.terminals = [live("t7", "SHOP-41", { state: "exited" }), shell("t20", "1000")];
  terminal.syncRun();
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
  await applies();
  // the next run of the ticket brings the shell back as a tab
  env.terminals = [live("t8"), shell("t20", "1000")];
  terminal.syncRun();
  await applies();
  expect(col().hidden).toBe(false);
  expect(kids(stack())).toEqual([
    ["run-terminal", "t8"],
    ["run-x-t20", "t20"],
  ]);
});

test("an unchanged tick with shells writes nothing", async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), shell("t20", "1000"), shell("vps/t21", "2000")];
  env.shared["bakers.runTab"] = { "SHOP-41": "1000" };
  terminal.syncRun();
  await applies();
  terminal.syncRun();
  terminal.syncRun(Date.now() + 5000);
  expect(sent()).toEqual([]);
});

// Show agent: selects the ticket, shows the panel and the run, and focuses the run.

test("Show agent selects the ticket, shows the panel and its run and focuses it", async () => {
  select("SHOP-56", "files");
  findNode(env.layout, "panel").hidden = true;
  env.terminals = [live("t7")];
  env.shared["bakers.runHidden"] = true;
  terminal.showAgent("SHOP-41");
  expect(env.shared["bakers.selected"]).toBe("SHOP-41");
  // before Herdr applies the select, the same tick writes the run into the shown panel
  expect(sent().map(([c]) => c)).toEqual(["layout.select", "layout.show", "layout.set"]);
  expect(env.shared["bakers.runHidden"]).toBe(false);
  await applies();
  // the focus follows once layout() shows the run
  expect(sent()).toEqual([["pane.focus", { terminal: "t7" }]]);
  expect(env.shared["bakers.runFocus"]).toBe(null);
  expect(findNode(env.layout, "panel").hidden).toBe(false);
  expect(col().hidden).toBe(false);
});

test("Show, Hide, then Show agent within 2 s shows the run again (F1)", async () => {
  await shown();
  col().hidden = true;
  terminal.syncRun();
  expect(sent()).toEqual([["layout.show", { id: "run" }]]);
  await applies();
  terminal.hideRun();
  await applies();
  terminal.showAgent("SHOP-41");
  expect(sent()).toContainEqual(["layout.show", { id: "run" }]);
  expect(sent().at(-1)).toEqual(["pane.focus", { terminal: "t7" }]);
});

test("selection changes never focus the run", async () => {
  await shown();
  select("SHOP-56");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  expect(sent().filter(([c]) => String(c).startsWith("pane."))).toEqual([]);
});

test("a focus request older than 5 s is dropped", () => {
  const now = Date.now();
  select("SHOP-41");
  env.terminals = [live("t7")];
  env.shared["bakers.runFocus"] = { id: "SHOP-41", at: now - 6000 };
  terminal.syncRun(now);
  expect(sent().filter(([c]) => c === "pane.focus")).toEqual([]);
  expect(env.shared["bakers.runFocus"]).toBe(null);
});

test("a selection moved elsewhere drops the request without focusing", () => {
  select("SHOP-41");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  env.shared["bakers.runFocus"] = { id: "SHOP-56", at: Date.now() };
  terminal.syncRun();
  expect(sent().filter(([c]) => c === "pane.focus")).toEqual([]);
  expect(env.shared["bakers.runFocus"]).toBe(null);
});

test("Show agent with the panel hidden: the same tick's layout.set never hides it again", async () => {
  await shown();
  terminal.hideRun();
  await applies();
  terminal.syncRun();
  await applies(); // the run column hides through layout.hide
  findNode(env.layout, "panel").hidden = true; // cmd-shift-T
  env.shared["bakers.runHidden"] = true;
  terminal.showAgent("SHOP-41");
  // Herdr applies the queued commands in order
  await applies();
  expect(findNode(env.layout, "panel").hidden).toBe(false);
  expect(findNode(env.layout, "panel-body").active).toBe("ticket");
  expect(col().hidden).toBe(false);
});

test("Show agent with a shell tab shown goes back to the agent's tab and focuses it", async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), shell("t20", "1000")];
  env.shared["bakers.runTab"] = { "SHOP-41": "1000", "SHOP-56": "3000" };
  terminal.syncRun();
  await applies();
  expect(stack().active).toBe("run-x-t20");
  terminal.showAgent("SHOP-41");
  expect(env.shared["bakers.runTab"]).toEqual({ "SHOP-56": "3000" });
  expect(sent().filter(([c, a]: any) => c === "pane.focus" || a?.stack === "run-stack")).toEqual([
    ["layout.select", { stack: "run-stack", child: "run-terminal" }],
    ["pane.focus", { terminal: "t7" }],
  ]);
  await applies();
  expect(stack().active).toBe("run-terminal");
});

test("a hidden column with another tab: layout.show first, layout.select on a later tick", async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), shell("t20", "1000")];
  terminal.syncRun();
  await applies();
  col().hidden = true;
  env.shared["bakers.runTab"] = { "SHOP-41": "1000" };
  const t0 = Date.now() + 10000;
  terminal.syncRun(t0);
  expect(sent()).toEqual([["layout.show", { id: "run" }]]);
  // layout() lags: still hidden, so nothing within 2 s
  env.calls.length = 0;
  terminal.syncRun(t0 + 500);
  terminal.syncRun(t0 + 1000);
  expect(sent()).toEqual([]);
  // layout() shows the column: the tab switches
  col().hidden = false;
  terminal.syncRun(t0 + 1500);
  expect(sent()).toEqual([["layout.select", { stack: "run-stack", child: "run-x-t20" }]]);
});

// Herdr 0.1.21's own layout nests the panel deeper than run("layout.set") takes (16 levels): the
// harness refuses such an argument as Herdr does.

/** Wraps the node `id` in rows, as a developer's own layout may. */
function wrapped(tree: any, id: string, rows: number) {
  const copy = structuredClone(tree);
  const visit = (n: any) => {
    n.children = n.children?.map((c: any) => {
      if (c.id !== id) return visit(c);
      let node = c;
      for (let i = 0; i < rows; i++)
        node = { id: `wrap-${i}`, type: "row", size: { weight: 1 }, children: [node] };
      return node;
    });
    return n;
  };
  return visit(copy);
}

/** A run column in work-body, as an older version installed it. */
function oldColumn(tree: any) {
  const l = withoutNode(tree, "run");
  findNode(l, "work-body").children.splice(1, 0, {
    id: "run",
    type: "column",
    size: { weight: 1 },
    children: [HEADER, { id: "run-terminal", type: "block", content: { terminal: "t1" } }],
  });
  return l;
}

const toasts = () => env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0] as any);
const focuses = () => sent().filter(([c]) => c === "pane.focus");
const refuse = (error: string) => {
  env.herdrApp = async () => ({ code: 1, stdout: JSON.stringify({ error }), stderr: "" });
};
/** Holds back Herdr's answers: each call of the returned function lets the oldest one arrive. */
function slow() {
  const waiting: (() => void)[] = [];
  env.herdrApp = () =>
    new Promise((r) => waiting.push(() => r({ code: 0, stdout: '{"ok":true}', stderr: "" })));
  return async () => {
    waiting.shift()?.();
    await flush(2);
  };
}

const LAYOUTS: [string, () => any][] = [
  ["Herdr 0.1.21's main", () => bakersLayout(structuredClone(main21))],
  [
    "Herdr 0.1.21's main with extra rows around the panel",
    () => wrapped(bakersLayout(structuredClone(main21)), "panel", 4),
  ],
  [
    "Herdr 0.1.21's main with an older version's run column",
    () => oldColumn(bakersLayout(structuredClone(main21))),
  ],
];

for (const [name, make] of LAYOUTS) {
  for (const address of ["t7", "vps/t7"])
    test(`Show agent writes, shows and then focuses ${address} on ${name}`, async () => {
      env.layout = make();
      select(null, "files");
      panel().hidden = true;
      env.terminals = [live(address)];
      terminal.showAgent("SHOP-41");
      expect(focuses()).toEqual([]);
      await applies();
      expect(findNode(panel(), "run-terminal").content).toEqual({ terminal: address });
      expect(col().hidden).toBe(false);
      expect(panel().hidden).toBe(false);
      expect(sent()).toEqual([["pane.focus", { terminal: address }]]);
      expect(toasts()).toEqual([]);
      env.calls.length = 0;
      terminal.syncRun(Date.now() + 5000);
      expect(sent()).toEqual([]);
    });

  test(`a shell tab is added, switched and closed on ${name}`, async () => {
    env.layout = make();
    select("SHOP-41");
    env.terminals = [live("t7")];
    terminal.syncRun();
    await applies();
    env.terminals = [live("t7"), shell("t20", "1000")];
    env.shared["bakers.runTab"] = { "SHOP-41": "1000" };
    terminal.syncRun();
    await applies();
    expect(kids(stack())).toEqual([
      ["run-terminal", "t7"],
      ["run-x-t20", "t20"],
    ]);
    expect(stack().active).toBe("run-x-t20");
    env.shared["bakers.runTab"] = {};
    terminal.syncRun();
    expect(sent()).toEqual([["layout.select", { stack: "run-stack", child: "run-terminal" }]]);
    await applies();
    env.terminals = [live("t7")];
    terminal.syncRun();
    await applies();
    expect(kids(stack())).toEqual([["run-terminal", "t7"]]);
    expect(toasts()).toEqual([]);
  });
}

test("the run is focused on a later tick when layout() shows it late", async () => {
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.showAgent("SHOP-41");
  await flush(2);
  terminal.syncRun();
  expect(focuses()).toEqual([]);
  await applies();
  terminal.syncRun();
  expect(focuses()).toEqual([["pane.focus", { terminal: "t7" }]]);
});

test("Show agent on a hidden area with a shell in front focuses only once the agent's tab shows", async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), shell("t20", "1000")];
  env.shared["bakers.runTab"] = { "SHOP-41": "1000" };
  terminal.syncRun();
  await applies();
  terminal.hideRun();
  await applies();
  terminal.showAgent("SHOP-41");
  expect(focuses()).toEqual([]);
  await applies();
  terminal.syncRun();
  expect(sent()).toEqual([
    ["layout.select", { stack: "run-stack", child: "run-terminal" }],
    ["pane.focus", { terminal: "t7" }],
  ]);
});

test("one write at a time: a selection made meanwhile is written after the answer and wins", async () => {
  const answer = slow();
  select("SHOP-41");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  expect(sets()).toHaveLength(1);
  select("SHOP-56");
  terminal.syncRun();
  terminal.syncRun(Date.now() + 1000);
  expect(sets()).toHaveLength(1);
  // Herdr applies the first, then answers
  await applies();
  select("SHOP-56");
  await answer();
  expect(sets()).toHaveLength(1);
  await applies();
  await answer();
  expect(kids(stack())).toEqual([["run-terminal", "t9"]]);
  expect(sent()).toEqual([]);
});

test("a ticket without a run selected while a write is under way ends hidden", async () => {
  const answer = slow();
  await shown();
  await answer();
  select("SHOP-56");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  const [, late] = sets()[0];
  env.calls.length = 0;
  select("SHOP-57");
  terminal.syncRun();
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
  await applies();
  // the write lands after the hide and shows the column again
  env.layout = structuredClone(late.layout);
  select("SHOP-57");
  await answer();
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
});

test("a write that is never answered (its copy closed) blocks the next one for 3.5 s only", () => {
  slow();
  select("SHOP-41");
  env.terminals = [live("t7")];
  const t0 = Date.now();
  terminal.syncRun(t0);
  terminal.syncRun(t0 + 3000);
  expect(sets()).toHaveLength(1);
  terminal.syncRun(t0 + 3600);
  expect(sets()).toHaveLength(2);
});

test("a refused write shows Herdr's reason once and focuses nothing; Show agent tries again", async () => {
  refuse("cannot write layouts/bakers.json");
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.showAgent("SHOP-41");
  await flush(2);
  const t0 = Date.now();
  for (const ms of [0, 1000, 2500, 4000, 60000]) terminal.syncRun(t0 + ms);
  await flush(2);
  const failed = {
    title: "Run area not updated",
    body: "cannot write layouts/bakers.json",
    level: "error",
  };
  expect(toasts()).toEqual([failed]);
  expect(sets()).toHaveLength(1);
  expect(focuses()).toEqual([]);
  expect(env.shared["bakers.runFocus"]).toBe(null);
  terminal.showAgent("SHOP-41");
  await flush(2);
  expect(sets()).toHaveLength(2);
  expect(toasts()).toEqual([failed, failed]);
  expect(focuses()).toEqual([]);
});

test("after a refused write, coming back to the ticket tries again", async () => {
  await shown();
  refuse("no");
  select("SHOP-56");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  await flush(2);
  env.calls.length = 0;
  col().hidden = true; // the refused write's layout.hide
  select("SHOP-41");
  terminal.syncRun();
  select("SHOP-56");
  env.herdrApp = async () => ({ code: 0, stdout: '{"ok":true}', stderr: "" });
  terminal.syncRun();
  expect(sets()).toHaveLength(1);
});

test("a refused write hides another ticket's terminal, once", async () => {
  await shown();
  refuse("no");
  select("SHOP-56");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  env.calls.length = 0;
  await flush(2);
  expect(sent()).toEqual([["layout.hide", { id: "run" }]]);
  await applies();
  terminal.syncRun();
  terminal.syncRun(Date.now() + 5000);
  expect(sent()).toEqual([]);
  expect(toasts()).toEqual([]); // the one toast came with the refusal
  expect(col().hidden).toBe(true);
});

test("a refused write that only misses a shell keeps the ticket's own agent visible", async () => {
  await shown();
  refuse("no");
  env.terminals = [live("t7"), shell("t20", "1000")];
  env.shared["bakers.runTab"] = { "SHOP-41": "1000" };
  terminal.syncRun();
  await flush(2);
  expect(toasts()).toHaveLength(1);
  expect(sent().map(([c]) => c)).toEqual(["layout.set"]);
  expect(col().hidden).toBe(false);
  // hidden meanwhile, the right agent comes back
  env.calls.length = 0;
  col().hidden = true;
  terminal.syncRun(Date.now() + 5000);
  expect(sent()).toEqual([["layout.show", { id: "run" }]]);
});

test("a failure for a ticket left meanwhile keeps the next ticket's focus request", async () => {
  let fail = () => {};
  env.herdrApp = () =>
    new Promise((r) => {
      fail = () => r({ code: 1, stdout: '{"error":"no"}', stderr: "" });
    });
  select("SHOP-41");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
  terminal.showAgent("SHOP-56");
  env.herdrApp = async () => ({ code: 0, stdout: '{"ok":true}', stderr: "" });
  env.calls.length = 0;
  fail();
  await flush(2);
  await applies();
  terminal.syncRun();
  expect(focuses()).toEqual([["pane.focus", { terminal: "t9" }]]);
});

test("a panel whose stack sits in a row of its own has no place for the run: it says so once", async () => {
  env.layout = wrapped(env.layout, "panel-body", 1);
  env.layout = withoutNode(env.layout, "run");
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.showAgent("SHOP-41");
  terminal.syncRun(Date.now() + 3000);
  expect(toasts()).toEqual([
    {
      title: "Run area not updated",
      body: "the layout's panel-body is not directly in its panel",
      level: "error",
    },
  ]);
  expect(sets()).toEqual([]);
  expect(focuses()).toEqual([]);
});

// The panel opened or hidden while a tree is being written: the written tree is a copy from before
// the command ran, so it must not undo what the user did meanwhile.

/** The panel hidden on SHOP-41's run, then SHOP-56 (with a run too) selected; one tick. */
function hiddenThenSelected() {
  panel().hidden = true;
  env.shared["bakers.selected"] = "SHOP-56";
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  terminal.syncRun();
}

/** Applies every command sent so far, the written trees last: their command takes longer. */
async function landsLate() {
  const trees = sets();
  env.calls = env.calls.filter((c) => c.fn !== "exec");
  await applies();
  for (const [, a] of trees) env.layout = structuredClone(a.layout);
}

test("a ticket opened right after a tick with the panel hidden stays open and shows its run", async () => {
  const answer = slow();
  await shown();
  await answer();
  hiddenThenSelected();
  tabs.selectTicket("SHOP-56");
  await landsLate();
  await answer();
  terminal.syncRun();
  await applies();
  await answer();
  expect(panel().hidden).toBe(false);
  expect(kids(stack())).toEqual([["run-terminal", "t9"]]);
});

test("Show agent right after a tick with the panel hidden focuses the run in the open panel", async () => {
  const answer = slow();
  await shown();
  await answer();
  hiddenThenSelected();
  terminal.showAgent("SHOP-56");
  expect(focuses()).toEqual([]);
  await landsLate();
  await answer();
  terminal.syncRun();
  expect(panel().hidden).toBe(false);
  expect(kids(stack())).toEqual([["run-terminal", "t9"]]);
  expect(focuses()).toEqual([["pane.focus", { terminal: "t9" }]]);
});

test("a panel hidden while a tree is being written is hidden again once it landed", async () => {
  const answer = slow();
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.syncRun();
  commands.panel.run();
  await landsLate();
  expect(panel().hidden).toBe(false);
  await answer();
  expect(sent()).toEqual([["layout.hide", { id: "panel" }]]);
  await applies();
  terminal.syncRun();
  expect(sent()).toEqual([]);
  expect(panel().hidden).toBe(true);
});

test("a panel hidden and opened again while a tree is being written stays open", async () => {
  const answer = slow();
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.syncRun();
  hidePanel();
  showPanel("ticket");
  await landsLate();
  await answer();
  expect(sent()).toEqual([]);
  expect(panel().hidden).toBe(false);
});

test("a panel hidden right after its ticket was opened gets no tree that opens it again", async () => {
  select("SHOP-41");
  env.terminals = [live("t7")];
  tabs.selectTicket("SHOP-41");
  hidePanel();
  // layout() lags, then shows it hidden
  terminal.syncRun();
  expect(sets()).toEqual([]);
  await applies();
  terminal.syncRun();
  expect(sets()).toEqual([]);
  expect(panel().hidden).toBe(true);
});

test("a late answer to a write given up starts nothing while the next one is under way", async () => {
  const answer = slow();
  select("SHOP-41");
  env.terminals = [live("t7"), live("t9", "SHOP-56"), live("t11", "SHOP-57")];
  const t0 = Date.now() - 3600;
  terminal.syncRun(t0);
  select("SHOP-56");
  terminal.syncRun(t0 + 3600);
  expect(sets()).toHaveLength(2);
  select("SHOP-57");
  await answer(); // the first one, given up
  expect(sets()).toHaveLength(2);
  await answer();
  expect(sets()).toHaveLength(3);
});

test("a focus request waits while the panel is hidden", async () => {
  await shown();
  panel().hidden = true;
  env.shared["bakers.runFocus"] = { id: "SHOP-41", at: Date.now() };
  terminal.syncRun();
  expect(focuses()).toEqual([]);
  panel().hidden = false;
  terminal.syncRun();
  expect(focuses()).toEqual([["pane.focus", { terminal: "t7" }]]);
});

// The child of the panel asked for last decides, not a selection made just before it.

test("a child shown right after a selection keeps the panel", async () => {
  select("SHOP-56", "files");
  env.terminals = [live("t7")];
  tabs.selectTicket("SHOP-41");
  showPanel("files");
  await applies();
  terminal.syncRun();
  expect(sets().filter(([, a]) => findNode(a.layout, "panel-body").active === "ticket")).toEqual(
    [],
  );
  await applies();
  expect(findNode(env.layout, "panel-body").active).toBe("files");
  expect(col().hidden).toBe(true);
});

test("a child shown during a write is shown again after the answer", async () => {
  const answer = slow();
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.syncRun();
  showPanel("files");
  await landsLate();
  expect(findNode(env.layout, "panel-body").active).toBe("ticket");
  await answer();
  expect(sent().filter(([c]) => c === "layout.select")).toEqual([
    ["layout.select", { stack: "panel-body", child: "files" }],
  ]);
  await applies();
  expect(findNode(env.layout, "panel-body").active).toBe("files");
});

test("a child shown while layout() still says ticket gets no tree that puts ticket back", async () => {
  await shown();
  env.terminals = [live("t7"), shell("t20", "1000")];
  showPanel("files");
  terminal.syncRun(); // layout() lags: the panel is on ticket there
  expect(sets()).toEqual([]);
  await applies();
  expect(findNode(env.layout, "panel-body").active).toBe("files");
});

test("a panel hidden after another child was shown during a write is hidden again", async () => {
  const answer = slow();
  select("SHOP-41");
  env.terminals = [live("t7")];
  terminal.syncRun();
  showPanel("files");
  hidePanel();
  await landsLate();
  await answer();
  expect(sent()).toContainEqual(["layout.hide", { id: "panel" }]);
  expect(sent().filter(([c]) => c === "layout.select")).toEqual([]);
});
