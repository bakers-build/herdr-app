// The machine a ticket's run is on: named with the reason when Herdr does not reach it.
import { beforeEach, expect, test } from "bun:test";
import { loaded, machine, uuid } from "../fixtures/machines";
import { world } from "../fixtures/runners";
import { activeSpace, list, live, resetMod } from "../fixtures/shop";
import { click, env, find, flush, load, mount, reset, texts } from "../harness";

const terminal: any = await import("../../mods/bakers/ticket/terminal.js");
const { machineLine }: any = await import("../../mods/bakers/ticket/presenter/machine.js");
const state: any = await import("../../mods/bakers/machine/state.js");
const store: any = await import("../../mods/bakers/runner/store.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

const ticket = (runner: string | null, claim: string | null = null) => ({
  runs: [{ uuid: "r1", closed: false, runner }],
  claim_machine: claim,
  project: "p1",
});
const OFFLINE = "It is offline in the private network";
const net = (s: string) => ({ state: s, reason: OFFLINE, self: null });

/** cw-framework is "worker" in Herdr and connected; krew-prod is not connected. */
async function known(extra: any = {}) {
  world({
    jsonapi: {
      runners: [
        { id: "c1", label: "fw", machineId: uuid(1), project: "p1" },
        { id: "c2", label: "krew", machineId: uuid(2), project: "p1" },
      ],
      machines: [
        { id: uuid(1), name: "cw-framework", address: "ssh://cw@bb-1" },
        { id: uuid(2), name: "krew-prod", address: "ssh://bakers@bb-2" },
      ],
    },
  });
  await store.load();
  state.setMachines({ problems: new Map([[uuid(2), OFFLINE]]), ...extra });
}

test("AC7: the run's machine is connected under another Herdr name: no line, its terminal is awaited", async () => {
  await known();
  expect(machineLine(ticket("c1"), undefined)).toBeNull();
  expect(terminal.runReason(ticket("c1"), undefined)).toBe("No live run terminal");
  expect(terminal.runReason(ticket("c1"), live("worker/t7"))).toBeNull();
});

test("AC10: an unreachable machine is named with the reason", async () => {
  await known();
  expect(machineLine(ticket("c2"), undefined)).toEqual({
    text: "Runs on krew-prod, not reachable",
    reason: OFFLINE,
    join: false,
    workspace: null,
  });
  expect(terminal.runReason(ticket("c2"), undefined)).toBe(
    `The run is on krew-prod, which is not reachable: ${OFFLINE}`,
  );
  expect(machineLine(ticket("c2"), live("krew/t7"))).toBeNull();
  expect(machineLine({ ...ticket("c2"), runs: [] }, undefined)).toBeNull();
});

test("the run's own runner counts, not the machine the ticket was moved to", async () => {
  await known();
  expect(machineLine(ticket("c2", "cw-framework"), undefined)?.text).toContain("krew-prod");
});

test("a runner that is not readable: the claimed machine when exactly one fits, else why not", async () => {
  await known();
  expect(machineLine(ticket("gone", "Krew-Prod"), undefined)?.text).toBe(
    "Runs on krew-prod, not reachable",
  );
  expect(machineLine(ticket(null, "elsewhere"), undefined)).toMatchObject({
    text: "Runs on elsewhere, not reachable",
    reason: "It is not among your bakers machines",
    join: false,
  });
  // Herdr has a machine of that name: it is connected, whatever bakers knows
  env.machines = [{ name: "elsewhere", layout: "ready" }];
  expect(machineLine(ticket(null, "elsewhere"), undefined)).toBeNull();
  expect(machineLine(ticket(null, null), undefined)).toBeNull();
});

test("two bakers machines of the claimed name: neither is guessed", async () => {
  await known();
  loaded([machine(1, "keytec-prod"), machine(2, "keytec-prod")]);
  expect(machineLine(ticket(null, "keytec-prod"), undefined)?.reason).toBe(
    "2 of your bakers machines have this name",
  );
});

test("a machine being connected says so", async () => {
  await known({ adding: new Set([uuid(2)]) });
  expect(machineLine(ticket("c2"), undefined)?.text).toBe("Runs on krew-prod, connecting");
  expect(terminal.runReason(ticket("c2"), undefined)).toBe(
    "The run is on krew-prod, which Herdr is connecting to",
  );
});

test("a machine without an address says so", async () => {
  await known();
  loaded([machine(2, "krew-prod", { address: null })]);
  expect(machineLine(ticket("c2"), undefined)).toMatchObject({
    text: "Runs on krew-prod, not reachable",
    reason: "It has no SSH address in bakers",
    join: false,
  });
});

test("signed in as another user than the run's: Show agent says as whom", async () => {
  await known({
    entries: [
      {
        name: "krew-prod",
        target: `ssh -o HostKeyAlias=bakers-${uuid(2)} -l bakers bb-2`,
        via: true,
        id: "k",
        state: "connected",
        why: null,
      },
    ],
  });
  env.machines = [{ name: "krew-prod", layout: "ready" }];
  expect(machineLine(ticket("c2"), undefined)).toBeNull();
  expect(terminal.runReason(ticket("c2"), undefined)).toBe(
    "Herdr is signed in to krew-prod as bakers, not as the user its runs belong to. Its owner can change SSH user in Manage bakers",
  );
});

test("AC11: the sign-in is offered where it helps, and only there", async () => {
  for (const [s, join] of [
    ["signed-out", true],
    ["other", true],
    ["missing", false],
    ["none", false],
    ["joined", false],
  ] as const) {
    resetMod();
    await known({ network: net(s) });
    expect(machineLine(ticket("c2"), undefined)?.join).toBe(join);
  }
});

test("AC11: without the terminal command the sign-in cannot run, so it is not offered", async () => {
  await known({ network: { ...net("signed-out"), noCommand: true } });
  expect(machineLine(ticket("c2"), undefined)?.join).toBe(false);
});

test("AC11: a machine with a direct address is not helped by the sign-in, so it is not offered", async () => {
  await known({ network: net("signed-out") });
  const all = state.getMachines().machines.map((m: any) => ({
    ...m,
    address: "ssh://cw@krew.example.com",
  }));
  state.setMachines({ machines: all });
  expect(machineLine(ticket("c2"), undefined)).toMatchObject({ reason: OFFLINE, join: false });
});

test("AC10, AC11: the panel shows the machine, the reason and Join private network", async () => {
  const machines = [{ id: uuid(2), name: "krew-prod", address: "ssh://bakers@bb-2" }];
  world({
    jsonapi: {
      tickets: list,
      runners: [{ id: "c1", label: "krew", machineId: uuid(2), project: "p1" }],
      machines,
    },
  });
  await store.load();
  const reason = "This computer is not in the private network";
  state.setMachines({
    problems: new Map([[uuid(2), reason]]),
    network: { ...net("signed-out"), reason },
  });
  activeSpace();
  env.shared["bakers.selected"] = "SHOP-41";
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.context" });
  await flush();
  const section = find(copy.render(), "agent-section");
  expect(texts(find(section, "ticket-machine"))).toEqual([
    "Runs on krew-prod, not reachable",
    reason,
    "Join private network",
  ]);
  const performed: any[] = [];
  registry.define("action", "machine.signin", { run: (w: any) => performed.push(w) });
  const { loadChoices }: any = await import("../../mods/bakers/project/state.js");
  await loadChoices();
  click(find(find(copy.render(), "agent-section"), "ticket-join"));
  expect(performed).toEqual(["w1"]);
  state.setMachines({ network: net("missing") });
  expect(find(copy.render(), "ticket-join")).toBeUndefined();
});
