// machine/sync: Herdr's machines follow the bakers machines.
import { beforeEach, expect, spyOn, test } from "bun:test";
import { FILE, hcWorld, KEY, loaded, machine, peer, uuid } from "../fixtures/machines";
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

const line = (m: any) => viaLine(m.uuid, parseAddress(m.address), FILE);
const fw = machine(1, "cw-framework");
const own = (m: any, name = m.name, extra: any = {}) => ({
  name,
  target: line(m),
  via: true,
  id: `core-bb-${m.address.at(-1)}`,
  state: "connected",
  ...extra,
});
const worker = { name: "worker", target: "cw@fw", via: false, id: "core-fw", state: "connected" };
const herdr = (...names: string[]) => {
  env.machines = [
    { name: null, layout: "ready" },
    ...names.map((name) => ({ name, layout: "ready" })),
  ];
};
const hcCalls = () => env.calls.filter((c) => c.fn === "hc").map((c) => c.args[0] as string[]);
const names = (w: any) => w.entries.map((e: any) => e.name);
const asked = () => env.calls.filter((c) => c.fn === "exec" && c.args[0] === "tailscale").length;

test("AC1, AC6: after a good load the machine is added with the checked line, its keys written before", async () => {
  hcWorld();
  loaded([fw]);
  await s.tick();
  const add = hcCalls().find((a) => a[1] === "add");
  expect(add).toEqual(["machine", "add", "--name", "cw-framework", "--via", line(fw), "--json"]);
  expect(env.files[FILE]).toBe(`bakers-${fw.uuid} ${KEY}\n`);
  const order = env.calls.map((c) => (c.fn === "hc" ? (c.args[0] as string[])[1] : c.fn));
  expect(order.indexOf("writeTextFile")).toBeLessThan(order.indexOf("add"));
  expect(env.shared["bakers.machineSync"]).toBeNull();
});

test("AC6: an ssh that knows the option is told to take no host key from a command; an entry without it stays", async () => {
  const w = hcWorld([own(fw)]);
  const answer = env.exec;
  env.exec = async (cmd, args, opts) =>
    cmd === "ssh"
      ? { code: 0, stdout: "", stderr: "OpenSSH_9.9p1, LibreSSL 3.3.6" }
      : answer(cmd, args, opts);
  loaded([fw, machine(2, "vps")]);
  await s.sync();
  expect(w.changed()).toEqual([["add", "vps", "bb-2"]]);
  expect(w.entries.find((e) => e.name === "vps").target).toContain(" -o KnownHostsCommand=none ");
});

test("AC1: a Mac with the Tailscale app but without its command connects the machines", async () => {
  const w = hcWorld();
  const answer = env.exec;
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

test("AC13: nothing is installed, no key is made or sent, ~/.ssh is not touched", async () => {
  hcWorld();
  loaded([fw]);
  await s.sync();
  const all = JSON.stringify(env.calls.map((c) => c.args));
  expect(all).not.toMatch(/--install|ssh-keygen|ssh-copy-id|\.ssh\//);
});

test("a second sync without a change changes nothing", async () => {
  const w = hcWorld();
  loaded([fw]);
  await s.sync();
  await s.sync();
  expect(w.changed()).toEqual([["add", "cw-framework", "bb-1"]]);
  expect(env.calls.filter((c) => c.fn === "writeTextFile")).toHaveLength(1);
});

test("AC2: a machine that is gone from a good load loses its entry; a hand-added one stays", async () => {
  const b = machine(2, "vps");
  const w = hcWorld([own(fw), own(b), worker]);
  loaded([b]);
  await s.sync();
  expect(w.changed()).toEqual([["rm", "cw-framework"]]);
  expect(names(w)).toEqual(["vps", "worker"]);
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

test("herdr-core that does not answer: nothing is changed", async () => {
  const w = hcWorld([own(fw)]);
  env.hc = () => ({ code: 1, stdout: "", stderr: "no server" });
  loaded([machine(2, "vps")]);
  await s.sync();
  expect(w.changed()).toEqual([]);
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

test("AC1: a core that is this computer's is no problem and not tried again", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "failed", message: "bb-1 is this core" };
  herdr();
  loaded([fw]);
  await s.sync();
  await s.sync();
  expect(w.changed()).toHaveLength(1);
  expect(state.connectionTo(fw.uuid)).toMatchObject({ state: "connected", herdr: null });
});

test("AC1: a taken name gets the next suffix, at most 5 tries", async () => {
  const w = hcWorld();
  const taken = { kind: "name_taken", message: "that name is taken" };
  w.refuse["cw-framework"] = taken;
  loaded([fw]);
  await s.sync();
  expect(names(w)).toEqual(["cw-framework-2"]);
  const v = hcWorld();
  v.refuse["bb-1"] = taken;
  await s.sync();
  expect(v.changed().map((c) => c[1])).toEqual(
    ["", "-2", "-3", "-4", "-5"].map((x) => `cw-framework${x}`),
  );
  expect(state.connectionTo(fw.uuid).reason).toBe("that name is taken");
});

test("two machines of one name are added side by side under two names", async () => {
  const w = hcWorld();
  loaded([machine(1, "keytec-prod"), machine(2, "keytec-prod")]);
  await s.sync();
  expect(names(w).sort()).toEqual(["keytec-prod", "keytec-prod-2"]);
});

const moved = { ...fw, address: "ssh://cw@bb-2" };

test("AC2: a new address that answers: the new entry first, then the old one goes and gives its name", async () => {
  const w = hcWorld([own(fw, "my-box")]);
  env.shared["bakers.machineIds"] = { "my-box": "key-1", worker: "key-7" };
  loaded([moved]);
  await s.sync();
  expect(w.changed()).toEqual([
    ["add", "cw-framework", "bb-2"],
    ["rm", "my-box"],
    ["rename", "cw-framework", "my-box"],
  ]);
  expect(env.shared["bakers.machineIds"]).toEqual({ worker: "key-7" });
});

test("a new address that does not answer: the working entry stays, the reason is kept", async () => {
  const w = hcWorld([own(fw)]);
  w.refuse["bb-2"] = { kind: "unreachable", message: "No route to host" };
  loaded([moved]);
  await s.sync();
  expect(w.changed()).toEqual([["add", "cw-framework-2", "bb-2"]]);
  expect(names(w)).toEqual(["cw-framework"]);
  expect(state.getMachines().problems.get(fw.uuid)).toBe("No route to host");
});

test("a new address of the same core: the old entry goes, then its name is added again", async () => {
  const w = hcWorld([own(fw)]);
  w.cores["bb-2"] = "core-bb-1";
  loaded([moved]);
  await s.sync();
  expect(w.changed()).toEqual([
    ["add", "cw-framework-2", "bb-2"],
    ["rm", "cw-framework"],
    ["add", "cw-framework", "bb-2"],
  ]);
  expect(w.entries[0].target).toBe(line(moved));
});

test("AC5: another window's lease holds changes back for 90 s, the reading goes on", async () => {
  const w = hcWorld();
  w.tailscale.status.Peer.a.Online = false;
  loaded([fw, machine(2, "vps")]);
  env.shared["bakers.machineSync"] = { by: "other", at: Date.now() - 80_000 };
  await s.sync();
  expect(w.changed()).toEqual([]);
  expect(env.files[FILE]).toBeUndefined();
  expect(state.connectionTo(fw.uuid).reason).toBe("It is offline in the private network");
  expect(env.shared["bakers.machineSync"]).toMatchObject({ by: "other" });
  env.shared["bakers.machineSync"] = { by: "other", at: Date.now() - 91_000 };
  await s.sync();
  expect(names(w)).toEqual(["vps"]);
  expect(env.shared["bakers.machineSync"]).toBeNull();
});

test("the lease is gone after a failure, too, and the next sync runs", async () => {
  const w = hcWorld([own(fw)]);
  const hc = env.hc;
  env.hc = (args) => {
    if (args[1] === "rm") throw new Error("hc is gone");
    return hc(args);
  };
  loaded([machine(2, "vps")]);
  await s.sync();
  expect(env.shared["bakers.machineSync"]).toBeNull();
  env.hc = hc;
  await s.sync();
  expect(names(w)).toEqual(["vps"]);
});

test("the host keys are written over what another window wrote meanwhile, tried again once", async () => {
  const w = hcWorld();
  const other = `bakers-${uuid(5)} ${KEY}\n`;
  loaded([fw]);
  // the other window writes between this one's read and write
  let reads = 0;
  let stored: string | undefined = other;
  Object.defineProperty(env.files, FILE, {
    configurable: true,
    enumerable: true,
    get: () => {
      reads++;
      return reads <= 2 ? undefined : stored; // the plan's read and the first try's
    },
    set: (v) => {
      stored = v;
    },
  });
  await s.sync();
  expect(stored).toBe(`bakers-${fw.uuid} ${KEY}\n${other}`);
  expect(names(w)).toEqual(["cw-framework"]);
});

test("host keys that cannot be written: nothing is dialled, and the reason says so", async () => {
  const w = hcWorld();
  loaded([fw]);
  Object.defineProperty(env.files, FILE, { get: () => String(Math.random()), set() {} });
  await s.sync();
  expect(w.changed()).toEqual([]);
  expect(state.connectionTo(fw.uuid).reason).toBe(
    "Its host key could not be saved: the file changed meanwhile",
  );
});

test("AC5: a slow machine does not hold up another; no second sync starts meanwhile", async () => {
  const w = hcWorld();
  let go = () => {};
  w.slow["bb-1"] = new Promise((r) => {
    go = r;
  });
  loaded([fw, machine(2, "vps")]);
  const running = s.sync();
  await flush(5);
  expect(names(w)).toEqual(["vps"]);
  expect(state.connectionTo(fw.uuid)).toMatchObject({ state: "connecting", text: "Connecting" });
  loaded([fw, machine(2, "vps")]);
  await s.tick();
  expect(w.changed()).toHaveLength(2);
  go();
  await running;
  expect(names(w)).toEqual(["vps", "cw-framework"]);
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

test("Herdr on Windows with its core in WSL connects nothing and says so", async () => {
  const w = hcWorld();
  env.platform = "windows";
  env.wsl = "Ubuntu";
  loaded([fw]);
  await s.sync();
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

test("AC12: connect again on a hand-added entry opens its login in a tab", async () => {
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

const newKey = "ssh-ed25519 NEW";
async function keysChanged(w: any) {
  env.files[FILE] = `bakers-${fw.uuid} ${KEY}\n`;
  w.tailscale.status.Peer.a = peer(1, { sshHostKeys: [newKey] });
  loaded([fw]);
  await s.tick();
  expect(state.getMachines().problems.get(fw.uuid)).toBe(
    "Its host key changed. Connect again if that is right",
  );
  expect(w.changed()).toEqual([]);
  expect(env.files[FILE]).toBe(`bakers-${fw.uuid} ${KEY}\n`);
}

test("AC6, AC12: connect again takes the reported keys, and replaces the entry only once it answers", async () => {
  const w = hcWorld([own(fw)]);
  await keysChanged(w);
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(env.files[FILE]).toBe(`bakers-${fw.uuid} ${newKey}\n`);
  expect(w.changed()).toEqual([
    ["add", "cw-framework-2", "bb-1"],
    ["rm", "cw-framework"],
    ["add", "cw-framework", "bb-1"],
  ]);
});

test("connect again on a machine that does not answer keeps its entry and says why", async () => {
  const w = hcWorld([own(fw)]);
  await keysChanged(w);
  w.refuse["bb-1"] = { kind: "unreachable", message: "Host key verification failed." };
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(names(w)).toEqual(["cw-framework"]);
  expect(state.getMachines().problems.get(fw.uuid)).toBe(
    "Its host key is not the one the private network reports",
  );
});

test("connect again without an entry connects; its reason goes", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "unreachable", message: "No route to host" };
  loaded([fw]);
  await s.tick();
  w.refuse = {};
  s.connectAgain(fw.uuid);
  expect(state.connectionTo(fw.uuid).state).toBe("connecting");
  await s.tick();
  expect(names(w)).toEqual(["cw-framework"]);
  expect(state.getMachines().problems.size).toBe(0);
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

// What happens while a sync waits for an answer

/** Runs `then` once, right before Herdr's list is answered. */
function duringList(then: () => void) {
  const hc = env.hc;
  let done = false;
  env.hc = async (args) => {
    if (args[1] === "ls" && !done) {
      done = true;
      then();
    }
    return hc(args);
  };
}

test("AC2: an empty load that lands during a sync removes nothing", async () => {
  const w = hcWorld([own(fw)]);
  loaded([fw]);
  duringList(() => loaded([]));
  await s.tick();
  expect(w.changed()).toEqual([]);
  await s.tick(); // the empty load's own sync
  expect(w.changed()).toEqual([]);
});

test("AC5: login servers that are never answered do not stop the sync", async () => {
  const w = hcWorld();
  const fetch = env.fetch;
  env.exec = (
    (exec) => async (cmd: string, args: string[], o: any) =>
      args[0] === "auth"
        ? { code: 0, stdout: JSON.stringify({ base_url: "https://x", token: "t" }), stderr: "" }
        : exec(cmd, args, o)
  )(env.exec);
  env.fetch = () => new Promise(() => {});
  loaded([fw]);
  const now = Date.now();
  void s.tick(now);
  await flush(20);
  expect(names(w)).toEqual([]); // they may still come
  void s.tick(now + 11_000);
  await flush(20);
  expect(names(w)).toEqual(["cw-framework"]);
  loaded([fw, machine(2, "vps")]);
  void s.tick(now + 12_000);
  await flush(20);
  void s.tick(now + 24_000);
  await flush(20);
  expect(names(w)).toEqual(["cw-framework", "vps"]);
  env.fetch = fetch;
});

test("an hc that never answers ends with the lease; what it was about to do is not done later", async () => {
  const w = hcWorld([own(machine(3, "gone"))]);
  let go = () => {};
  w.slow["bb-1"] = new Promise((r) => {
    go = r;
  });
  w.refuse["cw-framework"] = { kind: "name_taken", message: "taken" };
  loaded([fw]);
  const now = Date.now();
  void s.tick(now);
  await flush(20);
  expect(w.changed()).toEqual([
    ["rm", "gone"],
    ["add", "cw-framework", "bb-1"],
  ]);
  loaded([machine(2, "vps")]);
  void s.tick(now + 80_000);
  await flush(20);
  expect(names(w)).toEqual([]);
  void s.tick(now + 91_000);
  await flush(20);
  expect(names(w)).toEqual(["vps"]);
  go();
  await flush(20);
  // the old sync does not try cw-framework-2
  expect(w.changed().filter((c) => c[0] === "add")).toHaveLength(2);
});

test("AC5: a machine that connected is shown and read while another is still dialled", async () => {
  const w = hcWorld();
  w.slow["bb-1"] = new Promise(() => {});
  const vps = machine(2, "Krew Prod");
  loaded([fw, vps]);
  void s.tick();
  await flush(20);
  herdr("krew-prod");
  const exec = env.exec;
  env.exec = async (cmd, args, o: any) =>
    cmd === "sh" && o?.on === "krew-prod"
      ? { code: 0, stdout: "key-2\n", stderr: "" }
      : exec(cmd, args, o);
  expect(state.connectionTo(vps.uuid)).toMatchObject({ state: "connected", herdr: "krew-prod" });
  await s.tick();
  expect(state.connectionTo(vps.uuid)).toMatchObject({ state: "connected", verified: true });
});

test("connect again on a machine that is connected meanwhile leaves it alone", async () => {
  const w = hcWorld([own(fw)]);
  herdr("cw-framework");
  loaded([fw]);
  await s.tick();
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(w.changed()).toEqual([]);
  expect(state.connectionTo(fw.uuid).state).toBe("connected");
});

test("AC3: an entry the user made under the old name while the new address was dialled stays", async () => {
  const mineNow = {
    name: "my-box",
    target: "me@box",
    via: false,
    id: "core-x",
    state: "connected",
  };
  const w = hcWorld([own(fw, "my-box")]);
  let go = () => {};
  w.slow["bb-2"] = new Promise((r) => {
    go = r;
  });
  loaded([moved]);
  const running = s.sync();
  await flush(20);
  w.entries = [mineNow];
  go();
  await running;
  expect(w.changed()).toEqual([["add", "cw-framework", "bb-2"]]);
  expect(names(w)).toEqual(["my-box", "cw-framework"]);
});

test("AC3: an entry to remove that the user replaced meanwhile stays", async () => {
  const w = hcWorld([own(fw, "my-box")]);
  loaded([machine(2, "vps")]);
  const hc = env.hc;
  let lists = 0;
  env.hc = async (args) => {
    if (args[1] === "ls" && ++lists === 2)
      w.entries = [
        { name: "my-box", target: "me@box", via: false, id: "core-x", state: "connected" },
      ];
    return hc(args);
  };
  await s.sync();
  expect(names(w)).toEqual(["my-box", "vps"]);
});

// What the review of the first version found

test("AC10: a machine without herdr-core says how to install it", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "hc_missing", message: `hc is not installed on ${line(fw)}` };
  loaded([fw]);
  await s.sync();
  expect(state.connectionTo(fw.uuid).text).toBe(
    "Not connected: herdr-core is not installed there. Run: hc machine add cw@bb-1 --install",
  );
});

test("AC5: a corrected address of a machine that was this computer is tried without a restart", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "invalid_params", message: `${line(fw)} is this core` };
  herdr();
  loaded([fw]);
  await s.sync();
  expect(state.connectionTo(fw.uuid).herdr).toBeNull();
  loaded([moved]);
  await s.sync();
  expect(w.changed().at(-1)).toEqual(["add", "cw-framework", "bb-2"]);
  expect(names(w)).toEqual(["cw-framework"]);
  expect(state.getMachines().self).toBeNull();
});

test("AC6: connect again takes a changed host key only when that was the reason shown", async () => {
  const w = hcWorld();
  env.files[FILE] = `bakers-${fw.uuid} ${KEY}\n`;
  w.refuse["bb-1"] = { kind: "unreachable", message: "No route to host" };
  loaded([fw]);
  await s.tick();
  w.refuse = {};
  w.tailscale.status.Peer.a = peer(1, { sshHostKeys: [newKey] });
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(names(w)).toEqual([]);
  expect(env.files[FILE]).toBe(`bakers-${fw.uuid} ${KEY}\n`);
  expect(state.connectionTo(fw.uuid).reason).toBe(
    "Its host key changed. Connect again if that is right",
  );
  s.connectAgain(fw.uuid);
  await s.tick();
  expect(names(w)).toEqual(["cw-framework"]);
});

test("AC10: a machine that refuses the sign-in keeps its reason and is dialled again after 10 minutes", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "needs_login", message: `${line(fw)} wants a login` };
  loaded([fw]);
  const now = Date.now();
  const clock = spyOn(Date, "now").mockReturnValue(now);
  try {
    await s.sync();
    clock.mockReturnValue(now + 60_000);
    await s.sync();
    expect(w.changed()).toHaveLength(1);
    expect(state.connectionTo(fw.uuid).reason).toBe("It does not let you in as cw");
    // the private network's own reason goes with it
    w.tailscale.status.BackendState = "Stopped";
    await s.sync();
    expect(state.connectionTo(fw.uuid).reason).toBe("This computer is not in the private network");
    w.tailscale.status.BackendState = "Running";
    await s.sync();
    expect(state.connectionTo(fw.uuid).reason).toBe("It does not let you in as cw");
    expect(w.changed()).toHaveLength(1);
    clock.mockReturnValue(now + 600_000);
    await s.sync();
    expect(w.changed()).toHaveLength(2);
    // the user's word, or another address, does not wait
    s.connectAgain(fw.uuid);
    await s.tick();
    expect(w.changed()).toHaveLength(3);
    loaded([moved]);
    await s.sync();
    expect(names(w)).toEqual(["cw-framework"]);
  } finally {
    clock.mockRestore();
  }
});

test("AC10: the last reason stays while another window changes entries", async () => {
  const w = hcWorld();
  w.refuse["bb-1"] = { kind: "unreachable", message: `cannot reach ${line(fw)}: No route to host` };
  loaded([fw]);
  await s.sync();
  env.shared["bakers.machineSync"] = { by: "other", at: Date.now() };
  await s.sync();
  expect(state.connectionTo(fw.uuid).reason).toBe("No route to host");
});

test("a machine registered anew gets the name its old entry gives up", async () => {
  const w = hcWorld([own(fw)]);
  loaded([machine(2, "cw-framework")]);
  await s.sync();
  expect(w.changed()).toEqual([
    ["rm", "cw-framework"],
    ["add", "cw-framework", "bb-2"],
  ]);
});

test("the user's own name of an entry is tried twice", async () => {
  const w = hcWorld([own(fw, "my-box")]);
  const hc = env.hc;
  let tries = 0;
  env.hc = (args) =>
    args[1] === "rename" && ++tries === 1
      ? Promise.resolve({ code: 1, stdout: "", stderr: "busy" })
      : hc(args);
  loaded([moved]);
  await s.sync();
  expect(names(w)).toEqual(["my-box"]);
});

test("connect again on Windows with the core in WSL dials nothing and says so", async () => {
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

test("host keys that cannot be read: nothing is dialled, and the reason says so", async () => {
  const w = hcWorld();
  loaded([fw]);
  Object.defineProperty(env.files, FILE, {
    configurable: true,
    get: () => {
      throw new Error("Permission denied");
    },
  });
  await s.sync();
  expect(w.changed()).toEqual([]);
  expect(state.connectionTo(fw.uuid).reason).toBe(
    "The known host keys could not be read: Permission denied",
  );
});
