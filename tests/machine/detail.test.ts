// The machine in the overlay: its connection, load and runners, and its fields.
import { beforeEach, expect, test } from "bun:test";
import { world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { click, env, find, flush, reset, texts } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const View: any = await import("../../mods/bakers/machine/view/detail.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

async function detail(id: string, extra: any = {}) {
  const w = world(extra);
  await store.load();
  const view = new View.default({ id, focus() {} });
  return { w, view, root: () => view.render() };
}
const field = (root: any, k: string) => texts(find(root, `field-${k}`));
const WEB = "Can only be changed on the web";
const updates = () =>
  env.calls
    .filter((c) => c.fn === "exec" && (c.args[1] as string[])[1] === "update")
    .map((c) => c.args[1]);

test("connection, load, runners, name, parallel runs, private network, SSH user", async () => {
  const { root } = await detail("m1");
  expect(field(root(), "connection")).toEqual(["Connection in Herdr", "Connected as worker"]);
  expect(field(root(), "load")).toEqual(["Load", "7 of 20"]);
  expect(field(root(), "name")).toEqual(["Name", "cw-framework"]);
  expect(field(root(), "max")).toEqual(["Parallel runs", "20"]);
  expect(field(root(), "privateNetwork")).toEqual([
    "Private network",
    "Not reported by bakers",
    WEB,
  ]);
  expect(field(root(), "sshUser")).toEqual(["SSH user", "Not reported by bakers", WEB]);
  const related = find(root(), "related-machine-runners");
  expect(texts(related)).toEqual(["Runners", "cw-framework · acme-shop", "offline"]);
  click(find(related, "related-c1"));
  await flush();
  const spec = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(spec.props).toEqual({ view: "shell.manage", list: "runners", id: "c1" });
});

test("another's machine is read only and names its owner; why it is not set up is said", async () => {
  env.machines = [];
  const { root } = await detail("m3");
  expect(field(root(), "name")).toEqual(["Name", "vps", "Only pg can change it"]);
  expect(field(root(), "connection")).toEqual(["Connection in Herdr", "Not set up in Herdr"]);
});

test("a writable field of my machine is edited in place, saved and read back", async () => {
  const d = await detail("m1");
  const cli = env.exec;
  env.exec = async (cmd, args, o) =>
    args[1] === "update" ? { code: 0, stdout: "{}", stderr: "" } : cli(cmd, args, o);
  click(find(d.root(), "field-value-name"));
  d.view.fields.input.text = "framework 13";
  d.view.fields.input.submit();
  await flush();
  expect(updates()).toEqual([
    ["dropsh", "update", "bb_machine/bb_machine/m1", "--json", 'name="framework 13"'],
  ]);
  expect(field(d.root(), "name")).toEqual(["Name", "cw-framework", "Saved"]);
  d.w.machines[0].name = "framework 13";
  await store.serveRequested();
  expect(field(d.root(), "name")[1]).toBe("framework 13");
});

test("private network and SSH user are changed under the server's names", async () => {
  const d = await detail("m1", {
    jsonapi: {
      machines: [
        { id: "m1", name: "box", max: 5, ssh_user: "bakers", vpn_opt_in: false, owner: "u-me" },
      ],
    },
  });
  const cli = env.exec;
  env.exec = async (cmd, args, o) =>
    args[1] === "update" ? { code: 0, stdout: "{}", stderr: "" } : cli(cmd, args, o);
  click(find(d.root(), "field-privateNetwork-yes"));
  await flush();
  click(find(d.root(), "field-value-sshUser"));
  d.view.fields.input.text = " ";
  d.view.fields.input.submit();
  expect(field(d.root(), "sshUser")).toContain("Enter a user name.");
  d.view.fields.input.text = "dev";
  d.view.fields.input.submit();
  await flush();
  const to = ["dropsh", "update", "bb_machine/bb_machine/m1", "--json"];
  expect(updates()).toEqual([
    [...to, "vpn_opt_in=true"],
    [...to, 'ssh_user="dev"'],
  ]);
});

test("unchanged text and Esc write nothing", async () => {
  const d = await detail("m1");
  click(find(d.root(), "field-value-name"));
  d.view.fields.input.submit();
  click(find(d.root(), "field-value-name"));
  d.view.fields.input.text = "other";
  expect(d.view.escape()).toBe(true);
  expect(d.view.escape()).toBe(false);
  await flush();
  expect(updates()).toEqual([]);
});

test("parallel runs takes a whole number from 1; other text writes nothing and says so", async () => {
  const d = await detail("m1");
  for (const text of ["0", "2.5", "many", ""]) {
    click(find(d.root(), "field-value-max") ?? find(d.root(), "field-input-max") ?? {});
    d.view.fields.input.text = text;
    d.view.fields.input.submit();
    expect(field(d.root(), "max")).toContain("Enter a whole number from 1.");
    d.view.escape();
  }
  await flush();
  expect(updates()).toEqual([]);
});

test("every machine has exactly one of the five states in the list", async () => {
  await detail("m1", {
    jsonapi: {
      machines: [
        { id: "a", name: "cw-framework", address: "x", owner: "u-me" },
        { id: "b", name: "loading", address: "x" },
        { id: "c", name: "gone", address: "x" },
        { id: "d", name: "bare" },
        { id: "e", name: "far", address: "x" },
      ],
    },
  });
  env.machines = [
    { name: "worker", layout: "ready" },
    { name: "loading", layout: "loading" },
    { name: "gone", layout: "unavailable" },
  ];
  const rows = registry.get("manage.section", "machines").rows();
  expect(rows.map((r: any) => [r.label, r.note])).toEqual([
    ["cw-framework", "Connected as worker"],
    ["loading", "Connecting"],
    ["gone", "Not reachable: Herdr cannot reach it"],
    ["bare", "No SSH address"],
    ["far", "Not set up in Herdr"],
  ]);
});

// HERDRAPP-52: connect again and the private network
const state: any = await import("../../mods/bakers/machine/state.js");
const performed: any[] = [];
/** Records what the buttons perform. */
function record() {
  performed.length = 0;
  for (const name of ["machine.connect", "machine.signin"])
    registry.define("action", name, { run: (...args: any[]) => performed.push([name, ...args]) });
}
const network = (o: any = {}) => ({
  state: "joined",
  reason: null,
  login: null,
  several: false,
  self: null,
  peers: [],
  ...o,
});
const A = { uuid: "w1", name: "acme", login: "https://vpn.a" };
const B = { uuid: "w2", name: "beta", login: "https://vpn.b" };

test("a machine that is not connected offers Connect again; a connected one and this computer do not", async () => {
  const { root, view } = await detail("m3");
  record();
  state.setMachines({ problems: new Map([["m3", "It is offline in the private network"]]) });
  expect(field(root(), "connection")).toEqual([
    "Connection in Herdr",
    "Not connected: It is offline in the private network",
  ]);
  click(find(root(), "machine-connect"));
  expect(performed).toEqual([["machine.connect", "m3"]]);
  expect(texts(find(root(), "machine-connect"))).toEqual(["Connect again"]);
  state.setMachines({ adding: new Set(["m3"]) });
  expect(find(root(), "machine-connect")).toBeUndefined();
  for (const id of ["m1", "m2"]) {
    view.show(id);
    expect(find(root(), "machine-connect")).toBeUndefined();
  }
});

test("a machine without an address has nothing to connect to", async () => {
  const { root } = await detail("d", { jsonapi: { machines: [{ id: "d", name: "bare" }] } });
  expect(find(root(), "machine-connect")).toBeUndefined();
});

test("the private network of this computer: joined, or why not and the sign-in", async () => {
  const { root } = await detail("m1");
  record();
  expect(find(root(), "field-network")).toBeUndefined(); // not read yet
  state.setMachines({ network: network() });
  expect(field(root(), "network")).toEqual(["This computer", "In the private network"]);
  expect(find(root(), "network-join")).toBeUndefined();
  const out = network({
    state: "signed-out",
    reason: "This computer is not in the private network",
  });
  state.setMachines({ network: out, logins: [A] });
  expect(field(root(), "network")[1]).toBe("This computer is not in the private network");
  expect(texts(find(root(), "network-join"))).toEqual(["Join private network"]);
  click(find(root(), "network-join"));
  expect(performed).toEqual([["machine.signin", null]]);
});

test("with two login servers the sign-in asks whose network", async () => {
  const { root } = await detail("m1");
  state.setMachines({ network: network({ state: "signed-out", reason: "R" }), logins: [A, B] });
  env.calls.length = 0;
  click(find(root(), "network-join"));
  const spec = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(spec.props.items).toEqual([
    { label: "acme", action: ["machine.signin", "w1"] },
    { label: "beta", action: ["machine.signin", "w2"] },
  ]);
});

test("without tailscale: how to install it, no button", async () => {
  const { root } = await detail("m1");
  const reason = "tailscale is not installed. Install it from https://tailscale.com/download";
  state.setMachines({ network: network({ state: "missing", reason }) });
  expect(field(root(), "network")[1]).toBe(reason);
  expect(find(root(), "network-join")).toBeUndefined();
});
