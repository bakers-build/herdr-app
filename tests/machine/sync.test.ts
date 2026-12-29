// machine/sync: Herdr's machines follow the bakers machines.
import { beforeEach, expect, test } from "bun:test";
import { hcWorld, loaded, machine } from "../fixtures/machines";
import { resetMod } from "../fixtures/shop";
import { env, flush, reset, runs } from "../harness";

const state: any = await import("../../mods/bakers/machine/state.js");
const s: any = await import("../../mods/bakers/machine/sync.js");
const { viaLine, parseAddress }: any = await import("../../mods/bakers/machine/address.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

const line = (m: any) => viaLine(m.uuid, parseAddress(m.address));
const fw = machine(1, "cw-framework");
const moved = { ...fw, address: "ssh://cw@bb-2" };
const own = (m: any, name = m.name, extra: any = {}) => ({
  name,
  target: line(m),
  via: true,
  id: `core-bb-${m.address.at(-1)}`,
  state: "connected",
  ...extra,
});
const byHand = (name: string, id: string) => ({
  name,
  target: "me@box",
  via: false,
  id,
  state: "connected",
});
const worker = byHand("worker", "core-fw");
const herdr = (...names: string[]) => {
  env.machines = [
    { name: null, layout: "ready" },
    ...names.map((name) => ({ name, layout: "ready" })),
  ];
};
const hcCalls = () => env.calls.filter((c) => c.fn === "hc").map((c) => c.args[0] as string[]);
const names = (w: any) => w.entries.map((e: any) => e.name);
const asked = () => env.calls.filter((c) => c.fn === "exec" && c.args[0] === "tailscale").length;
const unreachable = (message: string) => ({ kind: "unreachable", message });

test("AC1: after a good load the machine is added with the mod's line; the next sync changes nothing", async () => {
  const w = hcWorld();
  loaded([fw]);
  await s.tick();
  expect(hcCalls().filter((a) => a[1] === "add")).toEqual([
    ["machine", "add", "--name", "cw-framework", "--via", line(fw), "--json"],
  ]);
  await s.sync();
  expect(w.changed()).toHaveLength(1);
});

test("AC1: a Mac with the Tailscale app but without its command connects the machines", async () => {
  const w = hcWorld();
  const answer = env.exec;
  env.platform = "macos";
  env.exec = async (cmd, args, opts) => {
    if (cmd === "tailscale") throw new Error("No such file or directory");
    return cmd === "/usr/bin/env"
      ? answer("tailscale", args.slice(2), opts)
      : answer(cmd, args, opts);
  };
  loaded([fw]);
  await s.sync();
  expect(w.changed()).toEqual([["add", "cw-framework", "bb-1"]]);
});

test("AC13: nothing is installed, no key is made or sent, no file is written", async () => {
  hcWorld();
  loaded([fw]);
  await s.sync();
  const all = JSON.stringify(env.calls.map((c) => c.args));
  expect(all).not.toMatch(/--install|ssh-keygen|ssh-copy-id|\.ssh\//);
  expect(env.calls.filter((c) => c.fn === "writeTextFile")).toEqual([]);
});

test("AC2: a machine that is gone from a good load loses its entry; a hand-added one stays", async () => {
  const b = machine(2, "vps");
  const w = hcWorld([own(fw), own(b), worker]);
  env.shared["bakers.machineIds"] = { "cw-framework": "key-1", worker: "key-7" };
  loaded([b]);
  await s.sync();
  expect(w.changed()).toEqual([["rm", "cw-framework"]]);
  expect(names(w)).toEqual(["vps", "worker"]);
  // the name may mean another machine tomorrow
  expect(env.shared["bakers.machineIds"]).toEqual({ worker: "key-7" });
});

test("AC2: a failed load removes nothing", async () => {
  const w = hcWorld([own(fw)]);
  loaded([fw]);
  await s.tick();
  state.setMachines({ machines: [], error: new Error("offline") }); // updated has not moved
  await s.tick();
  expect(w.changed()).toEqual([]);
});

test("AC2: a list without any machine counts only when the next load agrees, for a known user", async () => {
  const w = hcWorld([own(fw)]);
  loaded([], { me: null });
  await s.tick();
  loaded([], { me: null });
  await s.tick();
  expect(w.changed()).toEqual([]);
  loaded([]);
  await s.tick();
  await s.sync(); // the same load again is no second answer
  expect(w.changed()).toEqual([]);
  loaded([fw]);
  await s.tick();
  loaded([]);
  await s.tick();
  expect(w.changed()).toEqual([]);
  loaded([]);
  await s.tick();
  expect(w.changed()).toEqual([["rm", "cw-framework"]]);
});

test("AC2: an empty load that lands during a sync removes nothing", async () => {
  const w = hcWorld([own(fw)]);
  loaded([fw]);
  const hc = env.hc;
  let landed = false;
  env.hc = async (args) => {
    if (!landed) loaded([]);
    landed = true;
    return hc(args);
  };
  await s.tick();
  await s.tick(); // the empty load's own sync
  expect(w.changed()).toEqual([]);
});

test("herdr-core that does not answer: nothing is changed", async () => {
  const w = hcWorld([own(fw)]);
  env.hc = () => ({ code: 1, stdout: "", stderr: "no server" });
  loaded([machine(2, "vps")]);
  await s.sync();
  expect(w.changed()).toEqual([]);
});

test("AC2: a new address: the old entry goes, the new one gets its name", async () => {
  const w = hcWorld([own(fw, "my-box")]);
  loaded([moved]);
  await s.sync();
  expect(w.changed()).toEqual([
    ["rm", "my-box"],
    ["add", "my-box", "bb-2"],
  ]);
  expect(w.entries[0].target).toBe(line(moved));
});

test("AC3: an entry to remove that the user replaced meanwhile stays", async () => {
  const w = hcWorld([own(fw, "my-box")]);
  loaded([machine(2, "vps")]);
  const hc = env.hc;
  let lists = 0;
  env.hc = async (args) => {
    if (args[1] === "ls" && ++lists === 2) w.entries = [byHand("my-box", "core-x")];
    return hc(args);
  };
  await s.sync();
  expect(names(w)).toEqual(["my-box", "vps"]);
});

test("a removal that fails is tried again by the next sync, and stops nothing else", async () => {
  const w = hcWorld([own(fw)]);
  const hc = env.hc;
  env.hc = (args) => {
    if (args[1] === "rm") throw new Error("hc is gone");
    return hc(args);
  };
  loaded([machine(2, "vps")]);
  await s.sync();
  expect(names(w)).toEqual(["cw-framework", "vps"]);
  env.hc = hc;
  await s.sync();
  expect(names(w)).toEqual(["vps"]);
});

test("AC4: the core that is already added as worker is remembered, and not asked again", async () => {
  const w = hcWorld([worker]);
  w.cores["bb-1"] = "core-fw";
  herdr("worker");
  loaded([fw]);
  await s.sync();
  expect(env.shared["bakers.machineCores"]).toEqual({
    "core-fw": { uuid: fw.uuid, address: fw.address },
  });
  expect(state.connectionTo(fw.uuid)).toMatchObject({ state: "connected", herdr: "worker" });
  await s.sync();
  expect(w.changed()).toEqual([["add", "cw-framework", "bb-1"]]);
  expect(names(w)).toEqual(["worker"]);
});

test("AC4: worker is another bakers machine by its machine_id: no link, the core's words are the reason", async () => {
  const w = hcWorld([worker]);
  w.cores["bb-1"] = "core-fw";
  env.shared["bakers.machineIds"] = { worker: "key-2" };
  loaded([fw, machine(2, "vps")]);
  await s.sync();
  expect(env.shared["bakers.machineCores"]).toBeUndefined();
  expect(state.connectionTo(fw.uuid)).toMatchObject({
    state: "not-set-up",
    reason: "It answers as worker's core: it looks like a copy of worker",
  });
});

test("AC5: another window that added the machine first is no problem", async () => {
  const w = hcWorld();
  w.slow["bb-1"] = Promise.resolve().then(() => {
    w.entries = [own(fw, "fw")];
  });
  loaded([fw]);
  await s.sync();
  expect(names(w)).toEqual(["fw"]);
  expect(state.getMachines().problems.size).toBe(0);
});

test("AC1: a core that is this computer's is not tried again, but a corrected address is", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "invalid_params", message: `${line(fw)} is this core` };
  herdr();
  loaded([fw]);
  await s.sync();
  await s.sync();
  expect(w.changed()).toHaveLength(1);
  expect(state.connectionTo(fw.uuid)).toMatchObject({ state: "connected", herdr: null });
  loaded([moved]);
  await s.sync();
  expect(names(w)).toEqual(["cw-framework"]);
  expect(state.getMachines().self).toBeNull();
});

const taken = (name: string) => ({
  kind: "name_taken",
  message: `"${name}" is already a machine here`,
});

test("AC1: a machine named like this computer's own core gets the next free name", async () => {
  const w = hcWorld();
  // herdr-core keeps its own name, which `hc machine ls` does not list
  w.refuse["cw-framework"] = taken("cw-framework");
  const twin = machine(2, "CW Framework");
  loaded([fw, twin]);
  await s.sync();
  expect(names(w).sort()).toEqual(["cw-framework-2", "cw-framework-3"]);
  expect(state.getMachines().problems.size).toBe(0);
  const before = w.changed().length;
  await s.sync();
  expect(w.changed()).toHaveLength(before);
});

test("a name that is always taken is not tried without end, and the reason shows", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = taken("cw-framework");
  loaded([fw]);
  await s.sync();
  expect(w.changed()).toHaveLength(5);
  expect(state.connectionTo(fw.uuid).text).toBe(
    'Not connected: "cw-framework" is already a machine here',
  );
});

test("AC5: a slow machine does not hold up another; no second sync starts meanwhile", async () => {
  const w = hcWorld();
  let go = () => {};
  w.slow["bb-1"] = new Promise((r) => {
    go = r;
  });
  const vps = machine(2, "Krew Prod");
  loaded([fw, vps]);
  const running = s.sync();
  await flush(20);
  expect(names(w)).toEqual(["krew-prod"]);
  expect(state.connectionTo(fw.uuid)).toMatchObject({ state: "connecting", text: "Connecting" });
  // the one that connected is shown and its identity read at once
  herdr("krew-prod");
  const exec = env.exec;
  env.exec = async (cmd, args, o: any) =>
    cmd === "sh" && o?.on === "krew-prod"
      ? { code: 0, stdout: "key-2\n", stderr: "" }
      : exec(cmd, args, o);
  loaded([fw, vps]);
  await s.tick();
  expect(state.connectionTo(vps.uuid)).toMatchObject({ state: "connected", verified: true });
  expect(w.changed()).toHaveLength(2);
  go();
  await running;
  expect(names(w)).toEqual(["krew-prod", "cw-framework"]);
});

test("AC5: no second sync starts while one runs; an hc that Herdr stopped ends it", async () => {
  const w = hcWorld();
  let stop = (_: Error) => {};
  w.slow["bb-1"] = new Promise((_, r) => {
    stop = r;
  });
  loaded([fw]);
  const now = Date.now();
  const running = s.tick(now);
  await flush(20);
  loaded([machine(2, "vps")]);
  await s.tick(now + 91_000);
  expect(names(w)).toEqual([]);
  stop(new Error("hc took longer than 30 s and was stopped"));
  await running;
  await s.tick(now + 92_000);
  expect(names(w)).toEqual(["vps"]);
});

test("nothing runs while Herdr checks the mod", async () => {
  const w = hcWorld();
  env.checking = true;
  loaded([fw]);
  await s.tick();
  await s.sync();
  expect(w.changed()).toEqual([]);
  expect(env.calls.filter((c) => c.fn === "hc" || c.fn === "exec")).toEqual([]);
});

test("Herdr on Windows with its core in WSL connects nothing and says so, also when asked again", async () => {
  const w = hcWorld();
  env.platform = "windows";
  env.wsl = "Ubuntu";
  loaded([fw]);
  await s.tick();
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(w.changed()).toEqual([]);
  expect(state.connectionTo(fw.uuid).reason).toBe(
    "Herdr with its core in WSL is not connected automatically",
  );
});

test("AC11: after the sign-in tailscale is asked every 3 s, and once joined the machines connect", async () => {
  const w = hcWorld();
  w.tailscale.status.BackendState = "NeedsLogin";
  loaded([fw]);
  await s.tick();
  expect(state.connectionTo(fw.uuid)).toMatchObject({
    state: "not-set-up",
    text: "Not connected: This computer is not in the private network",
  });
  s.signIn(null);
  expect(runs()).toEqual([
    ["tab.new", { name: "Private network", argv: ["bakers", "tailscale", "up"] }],
  ]);
  const at = env.shared["bakers.networkAskedAt"] as number;
  env.calls.length = 0;
  await s.tick(at + 1000);
  await s.tick(at + 2000);
  expect(asked()).toBe(2); // status and prefs, once
  await s.tick(at + 4000);
  expect(asked()).toBe(4);
  expect(w.changed()).toEqual([]);
  w.tailscale.status.BackendState = "Running";
  await s.tick(at + 7000);
  expect(names(w)).toEqual(["cw-framework"]);
});

test("AC11: ten minutes after the sign-in tailscale is asked no more", async () => {
  const w = hcWorld();
  w.tailscale.status.BackendState = "NeedsLogin";
  loaded([fw]);
  await s.tick();
  s.signIn(null);
  env.calls.length = 0;
  await s.tick((env.shared["bakers.networkAskedAt"] as number) + 601_000);
  expect(asked()).toBe(0);
});

test("the sign-in names the workspace only when the login servers differ", async () => {
  const { signInArgs }: any = await import("../../mods/bakers/machine/commands.js");
  const plain = ["bakers", "tailscale", "up"];
  const a = { uuid: "w1", name: "acme", login: "https://vpn.a" };
  const b = { uuid: "w2", name: "beta", login: "https://vpn.b" };
  expect(signInArgs(null, "w1")).toEqual(plain);
  expect(signInArgs([a, { ...a, uuid: "w3" }], "w1")).toEqual(plain);
  expect(signInArgs([a, b], "w2")).toEqual([...plain, "--workspace", "w2"]);
  expect(signInArgs([a, b], "w9")).toEqual(plain);
  expect(signInArgs([a, b], null)).toEqual(plain);
});

test("the actions are registered under their names", () => {
  expect(registry.get("action", "machine.connect")).not.toBeNull();
  expect(registry.get("action", "machine.signin")).not.toBeNull();
  expect(registry.get("window.task", "machine.sync").every).toBe(1000);
});

test("why an entry is down is read again when Herdr's machines change, and every 10 s", async () => {
  const w = hcWorld([own(fw)]);
  herdr("cw-framework");
  loaded([fw]);
  await s.tick();
  w.entries = [own(fw, "cw-framework", { state: "unreachable", why: "No route to host" })];
  env.machines = [{ name: "cw-framework", layout: "unavailable" }];
  const now = Date.now();
  await s.tick(now);
  expect(state.connectionTo(fw.uuid).text).toBe("Not reachable: No route to host");
  w.entries[0].why = "Connection refused";
  await s.tick(now + 5000);
  expect(state.connectionTo(fw.uuid).text).toBe("Not reachable: No route to host");
  await s.tick(now + 10_000);
  expect(state.connectionTo(fw.uuid).text).toBe("Not reachable: Connection refused");
});

test("AC10: the reason stays while the next sync tries the machine again", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = unreachable(`cannot reach ${line(fw)}: No route to host`);
  loaded([fw]);
  await s.sync();
  expect(state.connectionTo(fw.uuid).text).toBe("Not connected: No route to host");
  w.slow["bb-1"] = new Promise(() => {});
  void s.sync();
  await flush(20);
  expect(w.changed()).toHaveLength(2);
  expect(state.connectionTo(fw.uuid).text).toBe("Not connected: No route to host");
});

test("AC11: once joined a machine reads Connecting, not the network's last reason", async () => {
  const w = hcWorld();
  // a try at the machine, then the network is gone, then it is back
  w.refuse["bb-1"] = unreachable(`cannot reach ${line(fw)}: No route to host`);
  loaded([fw]);
  await s.sync();
  w.tailscale.status.BackendState = "NeedsLogin";
  await s.sync();
  expect(state.connectionTo(fw.uuid).text).toBe(
    "Not connected: This computer is not in the private network",
  );
  w.tailscale.status.BackendState = "Running";
  w.slow["bb-1"] = new Promise(() => {});
  void s.sync();
  await flush(20);
  expect(w.changed()).toHaveLength(2);
  expect(state.connectionTo(fw.uuid)).toMatchObject({ state: "connecting", text: "Connecting" });
});

test("AC10: a machine without herdr-core says how to install it", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "hc_missing", message: `hc is not installed on ${line(fw)}` };
  loaded([fw]);
  await s.sync();
  expect(state.connectionTo(fw.uuid).text).toBe(
    "Not connected: herdr-core is not installed there. Run: hc machine add cw@bb-1 --install",
  );
});

test("AC6: a changed host key is refused with the reason, and connects once the old key is gone", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = unreachable(`cannot reach ${line(fw)}: Host key verification failed.`);
  loaded([fw]);
  await s.tick();
  expect(names(w)).toEqual([]);
  expect(state.connectionTo(fw.uuid).text).toBe(
    `Not connected: Its host key changed. If that is right, run: ssh-keygen -R bakers-${fw.uuid}`,
  );
  w.refuse = {};
  s.connectAgain(fw.uuid);
  expect(state.connectionTo(fw.uuid).state).toBe("connecting");
  await s.tick();
  expect(names(w)).toEqual(["cw-framework"]);
  expect(state.getMachines().problems.size).toBe(0);
});

const down = (extra: any = {}) => {
  env.machines = [{ name: "cw-framework", layout: "unavailable" }];
  return hcWorld([own(fw, "cw-framework", { state: "unreachable", why: "timed out", ...extra })]);
};

test("AC12: connect again on the mod's entry that is down makes it anew, under its name", async () => {
  const w = down();
  loaded([fw]);
  await s.tick();
  s.connectAgain(fw.uuid);
  expect(state.connectionTo(fw.uuid).state).toBe("connecting");
  await s.tick();
  expect(w.changed()).toEqual([
    ["rm", "cw-framework"],
    ["add", "cw-framework", "bb-1"],
  ]);
  await s.tick();
  expect(w.changed()).toHaveLength(2);
});

test("AC12: connect again outlasts a list that Herdr could not give, with its error and a pause", async () => {
  const w = down();
  loaded([fw]);
  await s.tick();
  const { hc } = env;
  env.hc = () => ({ code: 1, stdout: "", stderr: "no server" });
  s.connectAgain(fw.uuid);
  expect(state.connectionTo(fw.uuid).state).toBe("connecting");
  const now = Date.now();
  env.calls.length = 0;
  await s.tick(now);
  expect(hcCalls()).toHaveLength(1);
  expect(state.connectionTo(fw.uuid).text).toBe(
    "Not reachable: herdr-core does not answer: no server",
  );
  env.hc = hc;
  for (let n = 1; n < 5; n++) await s.tick(now + n * 1000);
  expect(w.changed()).toEqual([]);
  await s.tick(now + 5000);
  expect(w.changed()).toEqual([
    ["rm", "cw-framework"],
    ["add", "cw-framework", "bb-1"],
  ]);
  expect(state.getMachines().problems.size).toBe(0);
});

test("AC12: a click on connect again does not wait for the pause", async () => {
  const w = down();
  loaded([fw]);
  await s.tick();
  const { hc } = env;
  env.hc = () => ({ code: 1, stdout: "", stderr: "no server" });
  s.connectAgain(fw.uuid);
  const now = Date.now();
  await s.tick(now);
  env.hc = hc;
  s.connectAgain(fw.uuid);
  await s.tick(now + 1000);
  expect(w.changed()).toHaveLength(2);
});

test("connect again on a machine that is connected meanwhile leaves it alone", async () => {
  const w = down();
  loaded([fw]);
  await s.tick();
  s.connectAgain(fw.uuid);
  herdr("cw-framework");
  await s.tick();
  expect(w.changed()).toEqual([]);
  expect(state.connectionTo(fw.uuid).state).toBe("connected");
});

test("AC12: connect again opens the login in a tab for a hand-added entry", async () => {
  const w = hcWorld([worker]);
  env.machines = [{ name: "worker", layout: "unavailable" }];
  env.shared["bakers.machineIds"] = { worker: "key-1" };
  loaded([fw]);
  await s.sync();
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(runs()).toEqual([
    ["tab.new", { name: "Connect worker", argv: ["hc", "machine", "login", "worker"] }],
  ]);
  expect(w.changed()).toEqual([]);
});

test("AC12: the mod's entry that wants a login is tried anew, without a tab, and says why again", async () => {
  // herdr-core skips the login for a --via entry, so a tab could not sign in
  const w = down({ state: "needs_login", why: null });
  w.refuse["bb-1"] = {
    kind: "needs_login",
    message: `${line(fw)} wants a login typed by a person`,
  };
  loaded([fw]);
  await s.sync();
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(runs()).toEqual([]);
  expect(w.changed()).toEqual([
    ["rm", "cw-framework"],
    ["add", "cw-framework", "bb-1"],
  ]);
  env.machines = [];
  expect(state.connectionTo(fw.uuid).text).toBe("Not connected: It does not let you in as cw");
});

test("AC1: outside the private network a machine with a direct address connects, one in it does not", async () => {
  const w = hcWorld();
  w.tailscale.status.BackendState = "NeedsLogin";
  const krew = machine(2, "krew", { address: "ssh://cw@krew.example.com:2222" });
  loaded([fw, krew]);
  await s.sync();
  expect(w.changed()).toEqual([["add", "krew", "krew.example.com"]]);
  expect(state.connectionTo(fw.uuid).reason).toBe("This computer is not in the private network");
});
