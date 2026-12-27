// machine/plan: which entries to add, remove and replace, and why a machine has none.
import { expect, test } from "bun:test";
import "../harness";

const { changes }: any = await import("../../mods/bakers/machine/plan.js");
const { viaLine, parseAddress }: any = await import("../../mods/bakers/machine/address.js");

const id = (n: number) => `0b7c1f0e-1111-4222-8333-44445555666${n}`;
const FILE = "/h/bakers-known-hosts";
const KEY = "ssh-ed25519 AAAA1";
const machine = (n: number, name: string, extra: any = {}) => ({
  uuid: id(n),
  hostKey: `key-${n}`,
  name,
  address: `ssh://cw@bb-${n}`,
  ...extra,
});
const peer = (n: number, extra: any = {}) => ({
  names: [`bb-${n}`],
  ips: [`100.64.0.${n}`],
  online: true,
  keys: [KEY],
  ...extra,
});
const joined = (peers: any[] = [peer(1), peer(2)]) => ({
  state: "joined",
  reason: null,
  login: "https://vpn.a",
  several: false,
  self: { names: ["bb-9"], ips: ["100.64.0.9"], online: true, keys: [] },
  peers,
});
const line = (m: any) => viaLine(m.uuid, parseAddress(m.address), FILE);
const own = (m: any, name = m.name, target = line(m)) => ({
  name,
  target,
  via: true,
  id: `core-${name}`,
  state: "connected",
  why: null,
});
const hand = (name: string) => ({ ...own(machine(1, name)), target: "cw@fw", via: false });
const work = (o: any) =>
  changes({
    machines: [],
    entries: [],
    ids: {},
    cores: {},
    network: joined(),
    known: new Map(),
    knownHosts: FILE,
    ...o,
  });
const fw = machine(1, "cw-framework");
const nothing = { remove: [], add: [], replace: [] };

test("a machine with an address, an online peer and keys is added; its keys are kept", () => {
  const r = work({ machines: [fw] });
  expect(r).toMatchObject({ add: [fw], remove: [], replace: [] });
  expect(r.problems.size).toBe(0);
  expect(r.keys).toEqual(new Map([[fw.uuid, [KEY]]]));
});

test("a machine without an address is neither added nor a problem", () => {
  const r = work({
    machines: [machine(1, "a", { address: null }), machine(2, "b", { address: undefined })],
  });
  expect(r).toMatchObject(nothing);
  expect(r.problems.size).toBe(0);
});

test("AC1: this computer is never added, by its machine_id or its address in the network", () => {
  expect(work({ machines: [fw], ids: { "": "key-1" } })).toMatchObject(nothing);
  const self = machine(9, "me");
  const r = work({ machines: [self], entries: [own(self)] });
  expect(r).toMatchObject({ remove: ["me"], add: [], replace: [] });
  expect(r.problems.size).toBe(0);
});

test("AC2, AC3: the mod's entry of a machine that is gone goes; a hand-added one of its name stays", () => {
  expect(work({ entries: [own(fw)] }).remove).toEqual(["cw-framework"]);
  expect(work({ entries: [hand("cw-framework")] })).toMatchObject(nothing);
  const sshByHand = { ...hand("x"), via: true, target: "ssh -o ProxyJump=b cw@x" };
  expect(work({ entries: [sshByHand] })).toMatchObject(nothing);
});

test("an entry with another command than wanted is replaced; a renamed one is left alone", () => {
  const old = own(fw, "cw-framework", line({ ...fw, address: "ssh://cw@bb-old" }));
  expect(work({ machines: [fw], entries: [old] })).toMatchObject({
    ...nothing,
    replace: [{ entry: old, machine: fw }],
  });
  expect(work({ machines: [fw], entries: [own(fw, "my-box")] })).toMatchObject(nothing);
});

test("two entries of the mod for one machine: the right one stays", () => {
  const old = own(fw, "a", line({ ...fw, address: "ssh://cw@bb-old" }));
  expect(work({ machines: [fw], entries: [old, own(fw, "b")] })).toMatchObject({
    ...nothing,
    remove: ["a"],
  });
});

test("two machines of one name each keep an entry of their own", () => {
  const [a, b] = [machine(1, "keytec-prod"), machine(2, "keytec-prod")];
  expect(work({ machines: [a, b] }).add).toEqual([a, b]);
  const entries = [own(a, "keytec-prod"), own(b, "keytec-prod-2")];
  expect(work({ machines: [a, b], entries })).toMatchObject(nothing);
  expect(work({ machines: [b], entries })).toMatchObject({ ...nothing, remove: ["keytec-prod"] });
});

test("AC4: worker is cw-framework: it is not added, and the mod's extra entry goes", () => {
  const ids = { worker: "KEY-1" };
  const m = { ...fw, hostKey: "KEY-1" };
  expect(work({ machines: [m], ids, entries: [hand("worker")] })).toMatchObject(nothing);
  expect(work({ machines: [m], ids, entries: [hand("worker"), own(m)] })).toMatchObject({
    ...nothing,
    remove: ["cw-framework"],
  });
  // an identity remembered for an entry that is gone says nothing
  expect(work({ machines: [m], ids }).add).toEqual([m]);
});

test("AC4: a remembered core counts at the address it was found at", () => {
  const entries = [hand("worker")];
  const at = (address: string) => ({ "core-worker": { uuid: fw.uuid, address } });
  expect(work({ machines: [fw], entries, cores: at(fw.address) })).toMatchObject(nothing);
  expect(work({ machines: [fw], entries, cores: at("ssh://cw@bb-old") }).add).toEqual([fw]);
});

test("a machine that lost its address loses its entry; one the server is silent about keeps it", () => {
  const gone = { ...fw, address: null };
  expect(work({ machines: [gone], entries: [own(fw)] }).remove).toEqual(["cw-framework"]);
  const silent = { ...fw, address: undefined };
  expect(work({ machines: [silent], entries: [own(fw)] })).toMatchObject(nothing);
});

const network = (o: any) => ({ ...joined(), ...o });
test.each([
  ["signed out", network({ state: "signed-out", reason: "R" }), {}, "R"],
  ["tailscale missing", network({ state: "missing", reason: "I" }), {}, "I"],
  ["address", joined(), { address: "ssh://a;rm@x" }, "Its SSH address is not understood"],
  ["no peer", joined([]), {}, "The private network does not show it to you"],
  [
    "no peer, several networks",
    { ...joined([]), several: true },
    {},
    "The private network does not show it to you, this computer is signed in to https://vpn.a",
  ],
  [
    "no keys",
    joined([peer(1, { keys: [] })]),
    {},
    "The private network reports no host key for it",
  ],
  ["offline", joined([peer(1, { online: false })]), {}, "It is offline in the private network"],
])("%s: the reason, no new entry, and an existing one stays", (_n, net, extra, reason) => {
  const m = { ...fw, ...(extra as any) };
  for (const entries of [[], [own(fw)]]) {
    const r = work({ machines: [m], entries, network: net });
    expect(r).toMatchObject(nothing);
    expect(r.problems.get(m.uuid)).toBe(reason);
  }
});

test("AC6: a changed host key is refused; one that is still there is updated quietly", () => {
  const known = new Map([[fw.uuid, ["ssh-ed25519 OLD"]]]);
  const old = own(fw, "cw-framework", line({ ...fw, address: "ssh://cw@bb-old" }));
  for (const entries of [[], [old]]) {
    const r = work({ machines: [fw], entries, known });
    expect(r).toMatchObject(nothing);
    expect(r.problems.get(fw.uuid)).toBe("Its host key changed. Connect again if that is right");
    expect(r.keys).toEqual(known);
  }
  const more = joined([peer(1, { keys: ["ssh-ed25519 OLD", KEY] })]);
  expect(work({ machines: [fw], known, network: more }).keys.get(fw.uuid)).toEqual([
    "ssh-ed25519 OLD",
    KEY,
  ]);
});

test("a Herdr folder no command can name is the reason, not a crash", () => {
  const r = work({ machines: [fw], knownHosts: "/a$b" });
  expect(r.add).toEqual([]);
  expect(r.problems.get(fw.uuid)).toBe("The Herdr folder's path cannot be used in a command");
});

test("AC5: another Herdr folder's entry of the machine is left alone while it is connected", () => {
  const there = (path: string, state = "connected") => ({
    ...own(fw, "cw-framework", viaLine(fw.uuid, parseAddress(fw.address), path)),
    state,
  });
  for (const path of ["/other/bakers-known-hosts", "/o t/bakers-known-hosts"]) {
    for (const state of ["connected", "connecting"])
      expect(work({ machines: [fw], entries: [there(path, state)] })).toMatchObject(nothing);
    // a folder that is gone: the host keys are, too
    const down = there(path, "unreachable");
    expect(work({ machines: [fw], entries: [down] }).replace).toEqual([
      { entry: down, machine: fw },
    ]);
  }
});

test("AC5: of two folders' entries every window keeps the same one", () => {
  const [a, b] = ["/a/k", "/b/k"].map((path) =>
    own(fw, path[1], viaLine(fw.uuid, parseAddress(fw.address), path)),
  );
  for (const knownHosts of ["/a/k", "/b/k"])
    expect(work({ machines: [fw], entries: [a, b], knownHosts })).toMatchObject({
      ...nothing,
      remove: ["b"],
    });
});
