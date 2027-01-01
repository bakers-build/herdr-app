import { afterEach, beforeEach, expect, test } from "bun:test";
import { bakersLayout } from "../../scripts/layout.js";
import { live, refuseLayouts, resetMod, settled, ticketPanel } from "../fixtures/shop";
import { env, reset, sent } from "../harness";

const terminal: any = await import("../../mods/bakers/ticket/terminal.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const { syncAreas }: any = await import("../../mods/bakers/core/areas.js");
const { keyboardAsked }: any = await import("../../mods/bakers/core/keyboard.js");
const machineState: any = await import("../../mods/bakers/machine/state.js");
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

const active = {
  runs: [{ uuid: "r1", state: "running", closed: false }],
  claim_machine: "studio-mac",
};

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
  runs: [{ uuid: "r1", state: closed ? "done" : "running", closed, executor }],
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

// The run's place in the panel (the area ticket.run, written by core/areas.js).

/** Selects a ticket and has it in front on its Run tab. */
function select(id: string | null) {
  env.shared["bakers.selected"] = id;
  findNode(env.layout, "center").active = "detail-ticket";
}
/** A live Execute shell of a ticket, opened at `opened` ms. */
const shell = (address: string, opened: string, id = "SHOP-41") => ({
  address,
  state: "live",
  labels: { "bakers.exec": id, "bakers.opened": opened },
});
const area = () => registry.get("layout.area", "ticket.run").want();
const kids = () => findNode(env.layout, "run-stack").children.map((c: any) => c.content.terminal);
const focuses = () => sent().filter(([c]) => c === "pane.focus");
afterEach(() => {
  // Herdr never takes the run over: no terminal command, no relabel, no close, no hc.
  for (const [c] of sent() as [string][])
    expect(c).not.toMatch(/^terminal\.|^pane\.close|label|^agent\./);
});

test("the run area wants the selected ticket's live run, then its shells, oldest first", () => {
  select("SHOP-41");
  env.terminals = [
    live("vps/t7"),
    shell("vps/t21", "2000"),
    shell("t20", "1000"),
    shell("t30", "500", "SHOP-56"),
  ];
  expect(area()).toEqual({
    kids: [
      { id: "run-terminal", terminal: "vps/t7" },
      { id: "run-x-t20", terminal: "t20" },
      { id: "run-x-vps-t21", terminal: "vps/t21" },
    ],
    active: "run-terminal",
    visible: true,
  });
  env.shared["bakers.runTab"] = { "SHOP-41": "2000", "SHOP-56": "500" };
  expect(area().active).toBe("run-x-vps-t21");
});

test("the header over the run shows only with a shell beside it", async () => {
  await ticketPanel();
  env.layout = bakersLayout(structuredClone(main));
  select("SHOP-41");
  const hidden = () => Boolean(findNode(env.layout, "run-header").hidden);
  env.terminals = [live("t7")];
  await settled();
  expect(hidden()).toBe(true);
  env.terminals = [live("t7"), shell("t20", "1000")];
  await settled();
  expect(kids()).toEqual(["t7", "t20"]);
  expect(hidden()).toBe(false);
  env.terminals = [live("t7")];
  await settled();
  expect(hidden()).toBe(true);
  // a layout of an older version has it shown over the same terminal
  delete findNode(env.layout, "run-header").hidden;
  await settled();
  expect(hidden()).toBe(true);
});

test("without a ticket or a live run the area is left alone", () => {
  select(null);
  env.terminals = [live("t7")];
  expect(area()).toBe(null);
  select("SHOP-56");
  expect(area()).toBe(null);
  env.terminals = [live("t9", "SHOP-56", { state: "exited" })];
  expect(area()).toBe(null);
});

test("the run shows only while its ticket is in front, on Run, with the side shown", () => {
  select("SHOP-41");
  env.terminals = [live("t7")];
  findNode(env.layout, "center").active = "main";
  expect(area().visible).toBe(false);
  findNode(env.layout, "center").active = "detail-ticket";
  expect(area().visible).toBe(true);
  env.shared["bakers.sideHidden"] = true;
  expect(area().visible).toBe(false);
});

test("a run labelled with the ticket's UUID shows once the store knows it", async () => {
  await ticketPanel();
  select("SHOP-41");
  env.terminals = [live("t7", "u41")];
  expect(area().kids[0].terminal).toBe("t7");
});

const LAYOUTS: [string, any][] = [
  ["Herdr's main", main],
  ["Herdr 0.1.21's main", main21],
];
for (const [name, source] of LAYOUTS)
  for (const address of ["t7", "vps/t7"])
    test(`Show agent shows and then focuses ${address} on ${name}`, async () => {
      env.layout = bakersLayout(source);
      env.shared["bakers.sideHidden"] = true;
      env.shared["bakers.runTab"] = { "SHOP-41": "1000", "SHOP-56": "3000" };
      env.terminals = [live(address), shell("t20", "1000")];
      terminal.showAgent("SHOP-41");
      expect(env.shared["bakers.selected"]).toBe("SHOP-41");
      expect(env.shared["bakers.runTab"]).toEqual({ "SHOP-56": "3000" });
      expect(keyboardAsked()).toBe(null); // the run takes it
      expect(focuses()).toEqual([]);
      expect(await settled()).toEqual([address]);
      expect(kids()).toEqual([address, "t20"]);
      expect(findNode(env.layout, "center").active).toBe("detail-ticket");
      expect(findNode(env.layout, "panel").hidden).toBe(false);
      expect(findNode(env.layout, "panel-body").active).toBe("run");
      expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
    });

test("another ticket's run replaces the shown one; one that is quickly passed never lands last", async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), live("t8", "SHOP-56"), live("t9", "SHOP-57")];
  await settled();
  expect(kids()).toEqual(["t7"]);
  tabs.openTicket("SHOP-56");
  syncAreas();
  tabs.openTicket("SHOP-57");
  syncAreas();
  await settled();
  expect(kids()).toEqual(["t9"]);
  expect(focuses()).toEqual([]);
});

test("Show agent without a live run opens the ticket and lets it have the keyboard", () => {
  terminal.showAgent("SHOP-41");
  expect(sent()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
  expect(keyboardAsked()).not.toBe(null);
  expect(env.shared["bakers.focus"] ?? null).toBe(null);
});

const inPanel = () => findNode(env.layout, "panel-body").active;

test("a refused write shows the earlier runs instead of another ticket's terminal, told once", async () => {
  select("SHOP-41");
  env.terminals = [live("t7"), live("t9", "SHOP-56")];
  await settled();
  expect(inPanel()).toBe("run");
  refuseLayouts();
  env.focused = { pane: null, terminal: "t7" };
  tabs.openTicket("SHOP-56");
  env.shared["bakers.keyboard"] = null; // taken; then the old terminal was clicked
  const told: unknown[] = [];
  await settled(told);
  await settled(told);
  expect(kids()).toEqual(["t7"]);
  expect(inPanel()).toBe("side");
  expect(keyboardAsked()).not.toBe(null);
  expect(told).toEqual([{ title: "Run area not updated", body: "no", level: "error" }]);
  // the ticket whose terminal is still there shows it again
  tabs.openTicket("SHOP-41");
  await settled();
  expect(inPanel()).toBe("run");
  // and coming back tries again
  env.herdrApp = async () => ({ code: 0, stdout: '{"ok":true}', stderr: "" });
  tabs.openTicket("SHOP-56");
  await settled();
  expect(kids()).toEqual(["t9"]);
  expect(inPanel()).toBe("run");
});

test("a refused write that only misses a shell keeps the ticket's own agent visible", async () => {
  select("SHOP-41");
  env.terminals = [live("t7")];
  await settled();
  refuseLayouts();
  env.terminals = [live("t7"), shell("t20", "1000")];
  const told: unknown[] = [];
  await settled(told);
  expect(told).toHaveLength(1);
  expect(kids()).toEqual(["t7"]);
  expect(inPanel()).toBe("run");
});

test("a refused Show agent has the keyboard taken from the hidden terminal", async () => {
  refuseLayouts();
  env.terminals = [live("t7")];
  terminal.showAgent("SHOP-41");
  expect(keyboardAsked()).toBe(null);
  await settled();
  expect(keyboardAsked()).not.toBe(null);
  expect(inPanel()).toBe("side");
});

/** Runs Execute on SHOP-41's live run while its tab Properties is in front; `during` runs before the
 *  shell is there. */
async function executed(during = () => {}) {
  await ticketPanel();
  select("SHOP-41");
  env.terminals = [live("t7", "SHOP-41", { cwd: "/w" })];
  env.shared["bakers.sideTab"] = { ticket: "properties" };
  await settled();
  const going = terminal.execute("SHOP-41");
  during();
  await going;
}

test("Execute shows the tab Run, and a hidden side, with its shell", async () => {
  await executed(() => {
    env.shared["bakers.sideHidden"] = true;
  });
  expect(env.shared["bakers.sideTab"]).toEqual({ ticket: "run" });
  expect(env.shared["bakers.sideHidden"]).toBe(false);
});

test("Execute leaves the tab alone once another ticket is selected", async () => {
  await executed(() => tabs.selectTicket("SHOP-56"));
  expect(env.shared["bakers.sideTab"]).toEqual({ ticket: "properties" });
});

test("Execute leaves the side as it is once the user went on to a project", async () => {
  const { showDetail }: any = await import("../../mods/bakers/core/front.js");
  await executed(() => {
    showDetail("project");
    env.shared["bakers.sideHidden"] = true;
  });
  expect(env.shared["bakers.sideHidden"]).toBe(true);
  expect(env.shared["bakers.sideTab"]).toEqual({ ticket: "properties" });
});

test("Execute over the terminals brings the ticket, unless the user went there meanwhile", async () => {
  const { showTerminals, front }: any = await import("../../mods/bakers/core/front.js");
  await executed(() => showTerminals());
  expect(front()).toBe("terminals");
  await terminal.execute("SHOP-41");
  expect(front()).toBe("ticket");
});

test("Execute of a ticket that is not the open one opens it on its shell", async () => {
  const { showDetail, showTerminals, front }: any = await import("../../mods/bakers/core/front.js");
  for (const before of [() => {}, () => showDetail("project"), () => showTerminals()]) {
    reset();
    resetMod();
    await ticketPanel();
    select("SHOP-41");
    env.terminals = [live("t9", "SHOP-56", { cwd: "/w" })];
    env.shared["bakers.sideTab"] = { ticket: "properties" };
    await settled();
    before();
    await terminal.execute("SHOP-56");
    expect(front()).toBe("ticket");
    expect(tabs.selectedTicket()).toBe("SHOP-56");
    expect(env.shared["bakers.sideTab"]).toEqual({ ticket: "run" });
  }
});

test("Execute of another ticket leaves what the user went to meanwhile", async () => {
  await ticketPanel();
  select("SHOP-41");
  env.terminals = [live("t9", "SHOP-56", { cwd: "/w" })];
  env.shared["bakers.sideTab"] = { ticket: "properties" };
  await settled();
  const going = terminal.execute("SHOP-56");
  tabs.selectTicket("SHOP-7");
  await going;
  expect(tabs.selectedTicket()).toBe("SHOP-7");
  expect(env.shared["bakers.sideTab"]).toEqual({ ticket: "properties" });
});

test("Execute over the terminals leaves another tab the user went to meanwhile", async () => {
  const { showTerminals, front }: any = await import("../../mods/bakers/core/front.js");
  await ticketPanel();
  select("SHOP-41");
  env.terminals = [live("t9", "SHOP-56", { cwd: "/w" })];
  await settled();
  showTerminals();
  const going = terminal.execute("SHOP-56");
  const tab = { id: "t1", name: "zsh", index: 2, active: true };
  env.spaces = env.spaces.map((s: any) => ({ ...s, tabs: [{ ...s.tabs[0], active: false }, tab] }));
  await going;
  expect(front()).toBe("terminals");
  expect(tabs.selectedTicket()).toBe("SHOP-41");
});
