// machine/state: which bakers machine a Herdr machine is, and how Herdr reaches it.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const state: any = await import("../../mods/bakers/machine/state.js");

beforeEach(() => {
  reset();
  state._resetForTests();
});

const machine = (uuid: string, name: string, extra: any = {}) => ({
  uuid,
  hostKey: name,
  name,
  max: null,
  taken: null,
  owner: null,
  address: "ssh://box",
  sshUser: null,
  privateNetwork: null,
  ...extra,
});
const herdr = (name: string | null, layout = "ready") => ({ name, layout });
const framework = machine("m1", "cw-framework");
const of = (m: any, all: any[] = [m]) => state.connectionOf(m, all, state.identities());

/** Answers the identity command per Herdr machine; null rejects as an unreachable machine does. */
function answers(by: Record<string, string | null>) {
  env.exec = async (_cmd, _args, opts: any) => {
    const v = by[opts?.on ?? ""];
    if (v === null) throw new Error("ssh: connect to host box port 22: No route to host");
    return { code: v === undefined ? 1 : 0, stdout: v ? `${v}\n` : "", stderr: "" };
  };
}

test("worker with the identity cw-framework is connected as worker, verified, once", async () => {
  env.machines = [herdr(null), herdr("worker")];
  answers({ worker: "cw-framework" });
  await state.readIdentities();
  const all = [framework, machine("m2", "worker")];
  expect(of(framework, all)).toEqual({
    state: "connected",
    herdr: "worker",
    verified: true,
    reason: null,
    text: "Connected as worker",
  });
  // its identity says cw-framework, so the bakers machine that is named worker is another one
  expect(of(all[1], all).state).toBe("not-set-up");
});

test("worker stays cw-framework while its layout is unavailable: unreachable, with Herdr's reason", async () => {
  env.machines = [herdr("worker")];
  answers({ worker: "cw-framework" });
  await state.readIdentities();
  answers({ worker: null });
  await state.readIdentities();
  env.machines = [herdr("worker", "unavailable")];
  await state.readIdentities();
  expect(of(framework)).toMatchObject({
    state: "unreachable",
    herdr: "worker",
    verified: true,
    reason: "ssh: connect to host box port 22: No route to host",
    text: "Not reachable: ssh: connect to host box port 22: No route to host",
  });
});

test("an unreachable machine Herdr gave no reason for says that Herdr cannot reach it", () => {
  env.shared["bakers.machineIds"] = { worker: "cw-framework" };
  env.machines = [herdr("worker", "unavailable")];
  expect(of(framework).text).toBe("Not reachable: Herdr cannot reach it");
});

test("two machines keytec-prod: a Herdr machine of that name matches neither", () => {
  env.machines = [herdr("keytec-prod")];
  const a = machine("m3", "keytec-prod", { hostKey: "7F3A0000-0000-4000-8000-000000000001" });
  const b = machine("m4", "keytec-prod", { hostKey: "7f3a0000-0000-4000-8000-000000000002" });
  for (const m of [a, b]) {
    const c = of(m, [a, b]);
    expect(c.state).toBe("not-set-up");
    expect(c.herdr).toBeUndefined();
    expect(c.reason).toBe("Not matched: keytec-prod (2 bakers machines have this name)");
  }
});

test("two machines keytec-prod: two identities match each its own, a UUID in any case", () => {
  env.machines = [herdr("prod-a"), herdr("prod-b", "unavailable")];
  env.shared["bakers.machineIds"] = {
    "prod-a": "7f3a0000-0000-4000-8000-000000000001",
    "prod-b": "7f3a0000-0000-4000-8000-000000000002",
  };
  const a = machine("m3", "keytec-prod", { hostKey: "7F3A0000-0000-4000-8000-000000000001" });
  const b = machine("m4", "keytec-prod", { hostKey: "7f3a0000-0000-4000-8000-000000000002" });
  expect(of(a, [a, b])).toMatchObject({ state: "connected", herdr: "prod-a", verified: true });
  expect(of(b, [a, b])).toMatchObject({ state: "unreachable", herdr: "prod-b" });
});

test('a name that exactly one machine has matches, unverified, and reads "Connected, matched by name only"', () => {
  env.machines = [herdr("CW-Framework")];
  expect(of(framework, [framework, machine("m2", "vps")])).toMatchObject({
    state: "connected",
    herdr: "CW-Framework",
    verified: false,
    text: "Connected, matched by name only",
  });
});

test("a match by identity wins over another Herdr machine that only has the name", () => {
  env.machines = [herdr("cw-framework"), herdr("worker", "unavailable")];
  env.shared["bakers.machineIds"] = { worker: "cw-framework" };
  expect(of(framework)).toMatchObject({ state: "unreachable", herdr: "worker", verified: true });
});

test("layout loading: connecting", () => {
  env.machines = [herdr("cw-framework", "loading")];
  expect(of(framework)).toMatchObject({ state: "connecting", text: "Connecting" });
});

test("no match with an address: not-set-up, naming the unmatched Herdr machines", () => {
  env.machines = [herdr("vps")];
  expect(of(framework)).toEqual({
    state: "not-set-up",
    herdr: undefined,
    verified: false,
    reason: "Not matched: vps (no bakers machine has this name)",
    text: "Not set up in Herdr",
  });
});

test("no match without an address: no-address; an address the server does not serve is not called missing", () => {
  expect(of(machine("m1", "cw-framework", { address: null }))).toMatchObject({
    state: "no-address",
    text: "No SSH address",
  });
  expect(of(machine("m1", "cw-framework", { address: undefined })).state).toBe("not-set-up");
});

test("two Herdr machines with one identity: the connected one counts", () => {
  env.machines = [herdr("old", "unavailable"), herdr("new")];
  env.shared["bakers.machineIds"] = { old: "cw-framework", new: "cw-framework" };
  expect(of(framework)).toMatchObject({ state: "connected", herdr: "new" });
});

test("this computer is matched by its own machine_id", async () => {
  env.machines = [herdr(null)];
  answers({ "": "cw-framework" });
  await state.readIdentities();
  expect(of(framework)).toMatchObject({
    state: "connected",
    herdr: null,
    verified: true,
    text: "Connected, this computer",
  });
});

test("on Windows this computer's file is read, and only its machine_id kept", async () => {
  env.platform = "windows";
  env.machines = [herdr(null)];
  env.files["/home/dev/.bakers/machine.config.js"] =
    "export default {\n  machine_id: 'cw-framework',\n  secret: 'x',\n};\n";
  await state.readIdentities();
  expect(env.shared["bakers.machineIds"]).toEqual({ "": "cw-framework" });
});

test("only the machine_id leaves the machine; an answer without an id stores nothing", async () => {
  env.machines = [herdr("worker"), herdr("off", "unavailable")];
  answers({ worker: "" });
  await state.readIdentities();
  const calls = env.calls.filter((c) => c.fn === "exec");
  expect(calls.length).toBe(1); // no process for the machine Herdr does not reach
  const script = (calls[0].args[1] as string[])[1];
  expect(script).not.toContain("cat");
  expect(script).toContain('"${BAKERS_HOME:-$HOME/.bakers}/machine.config.js"');
  expect(env.shared["bakers.machineIds"]).toBeUndefined();
});

test("the identity command finds the machine_id in the file the CLI writes", async () => {
  env.machines = [herdr("worker")];
  await state.readIdentities();
  const [cmd, args] = env.calls.filter((c) => c.fn === "exec")[0].args as [string, string[]];
  const dir = `${process.env.TMPDIR ?? "/tmp"}/bakers-home-${process.pid}`;
  for (const line of ["  machine_id: 'a b',", '"machine_id" : "a b",']) {
    await Bun.write(`${dir}/machine.config.js`, `export default {\n${line}\n  token: 'x',\n};\n`);
    const r = Bun.spawnSync([cmd, ...args], { env: { ...process.env, BAKERS_HOME: dir } });
    expect(r.stdout.toString()).toBe("a b\n");
  }
});

test("a machine that answers without its earlier identity loses it", async () => {
  env.machines = [herdr("worker")];
  env.shared["bakers.machineIds"] = { worker: "cw-framework" };
  answers({});
  await state.readIdentities();
  expect(env.shared["bakers.machineIds"]).toEqual({});
});

const U = "0b7c1f0e-1111-4222-8333-444455556666";
const marked = machine(U, "krew-prod", { address: "ssh://bakers@bb-krew" });
const entry = (name: string, extra: any = {}) => ({
  name,
  target: `ssh -o HostKeyAlias=bakers-${U} -l bakers bb-krew`,
  via: true,
  id: "core1",
  state: "connected",
  why: null,
  ...extra,
});

test("the mod's own entry is its machine without a readable machine_id, not verified", () => {
  env.machines = [herdr("krew-prod")];
  state.setMachines({ entries: [entry("krew-prod")] });
  // a second machine of that name: the mark decides, not the name
  expect(of(marked, [marked, machine("m2", "krew-prod")])).toEqual({
    state: "connected",
    herdr: "krew-prod",
    verified: false,
    reason: null,
    text: "Connected",
  });
});

test("a remembered core is its machine at that address", () => {
  env.machines = [herdr("prod")];
  state.setMachines({ entries: [entry("prod", { via: false, target: "x@y" })] });
  env.shared["bakers.machineCores"] = { core1: { uuid: U, address: marked.address } };
  expect(of(marked)).toMatchObject({ herdr: "prod", verified: false, text: "Connected as prod" });
  env.shared["bakers.machineCores"] = { core1: { uuid: U, address: "ssh://old" } };
  expect(of(marked).state).toBe("not-set-up");
});

test("why an entry is down: the network's reason for the mod's own, else herdr-core's words", () => {
  env.machines = [herdr("krew-prod", "unavailable")];
  state.setMachines({ entries: [entry("krew-prod", { state: "unreachable", why: "timed out" })] });
  expect(of(marked).text).toBe("Not reachable: timed out");
  state.setMachines({ entries: [entry("krew-prod", { state: "needs_login", why: "denied" })] });
  expect(of(marked).text).toBe("Not reachable: It does not let you in as bakers");
  state.setMachines({ problems: new Map([[U, "It is offline in the private network"]]) });
  expect(of(marked).text).toBe("Not reachable: It is offline in the private network");
});

test("a machine that cannot be connected says why; one being added is connecting", () => {
  state.setMachines({ problems: new Map([[U, "It is offline in the private network"]]) });
  expect(of(marked)).toEqual({
    state: "not-set-up",
    herdr: undefined,
    verified: false,
    reason: "It is offline in the private network",
    text: "Not connected: It is offline in the private network",
  });
  state.setMachines({ adding: new Set([U]) });
  expect(of(marked)).toMatchObject({ state: "connecting", text: "Connecting" });
});

test("an entry that is down reads connecting while it is tried again", () => {
  env.machines = [herdr("krew-prod", "unavailable")];
  state.setMachines({ entries: [entry("krew-prod")], adding: new Set([U]) });
  expect(of(marked)).toMatchObject({ state: "connecting", herdr: "krew-prod" });
});

test("AC9, AC10: the mod's own entry counts more than another computer of the machine's name", () => {
  env.machines = [herdr("krew-prod"), herdr("krew-prod-2", "unavailable")];
  state.setMachines({
    entries: [
      entry("krew-prod", { via: false, target: "me@other", id: "core9" }),
      entry("krew-prod-2", { state: "unreachable", why: "timed out" }),
    ],
  });
  expect(of(marked)).toMatchObject({
    state: "unreachable",
    herdr: "krew-prod-2",
    text: "Not reachable: timed out",
  });
});

test("a machine_id counts more than the mod's entry", () => {
  env.machines = [herdr("krew-prod"), herdr("box", "unavailable")];
  env.shared["bakers.machineIds"] = { box: marked.hostKey };
  state.setMachines({ entries: [entry("krew-prod")] });
  expect(of(marked)).toMatchObject({ state: "unreachable", herdr: "box", verified: true });
});
