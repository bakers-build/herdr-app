// machine/plan: which entries to add and remove, and why a machine has none.
import { expect, test } from "bun:test";
import { machine } from "../fixtures/machines";

const { changes }: any = await import("../../mods/bakers/machine/plan.js");
const { viaLine, parseAddress }: any = await import("../../mods/bakers/machine/address.js");

const joined = {
  state: "joined",
  reason: null,
  self: { names: ["bb-9"], ips: ["100.64.0.9"] },
};
const line = (m: any) => viaLine(m.uuid, parseAddress(m.address));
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
    network: joined,
    self: null,
    again: new Set(),
    ...o,
  });
const fw = machine(1, "cw-framework");
const moved = { ...fw, address: "ssh://cw@bb-old" };
const add = (m: any, name = m.name) => ({ machine: m, name, via: line(m) });
const nothing = { remove: [], add: [] };

test("a machine with an address is added", () => {
  const r = work({ machines: [fw] });
  expect(r).toMatchObject({ add: [add(fw)], remove: [] });
  expect(r.problems.size).toBe(0);
});

test("a machine without an address is neither added nor a problem", () => {
  const r = work({
    machines: [machine(1, "a", { address: null }), machine(2, "b", { address: undefined })],
  });
  expect(r).toMatchObject(nothing);
  expect(r.problems.size).toBe(0);
});

test("AC1: this computer is never added: by its machine_id, its address, or its core's word", () => {
  expect(work({ machines: [fw], ids: { "": "KEY-1" } })).toMatchObject(nothing);
  const me = machine(9, "me");
  const r = work({ machines: [me], entries: [own(me)] });
  expect(r).toMatchObject({ remove: [own(me)], add: [] });
  expect(r.problems.size).toBe(0);
  expect(work({ machines: [fw], self: fw.uuid })).toMatchObject(nothing);
});

test("AC2, AC3: the mod's entry of a machine that is gone goes; a hand-added one of its name stays", () => {
  expect(work({ entries: [own(fw)] }).remove).toEqual([own(fw)]);
  expect(work({ entries: [hand("cw-framework")] })).toMatchObject(nothing);
  const sshByHand = { ...hand("x"), via: true, target: "ssh -o ProxyJump=b cw@x" };
  expect(work({ entries: [sshByHand] })).toMatchObject(nothing);
});

test("AC2: an entry with another address is removed and added again under the name it had", () => {
  const old = own(fw, "my-box", line(moved));
  expect(work({ machines: [fw], entries: [old] })).toMatchObject({
    remove: [old],
    add: [add(fw, "my-box")],
  });
  // renamed by the user, and right
  expect(work({ machines: [fw], entries: [own(fw, "my-box")] })).toMatchObject(nothing);
});

test("two entries of the mod for one machine: the right one stays", () => {
  const old = own(fw, "a", line(moved));
  expect(work({ machines: [fw], entries: [old, own(fw, "b")] })).toMatchObject({
    add: [],
    remove: [old],
  });
});

test("two machines of one name each get an entry of their own", () => {
  const [a, b] = [machine(1, "keytec-prod"), machine(2, "keytec-prod")];
  expect(work({ machines: [a, b] }).add).toEqual([add(a), add(b, "keytec-prod-2")]);
  const entries = [own(a, "keytec-prod"), own(b, "keytec-prod-2")];
  expect(work({ machines: [a, b], entries })).toMatchObject(nothing);
  expect(work({ machines: [b], entries })).toMatchObject({ add: [], remove: [entries[0]] });
});

test("AC1: a name in use gets a suffix; one that an entry gives up is free again", () => {
  expect(work({ machines: [fw], entries: [hand("CW-Framework")] }).add).toEqual([
    add(fw, "cw-framework-2"),
  ]);
  const anew = machine(2, "cw-framework");
  expect(work({ machines: [anew], entries: [own(fw)] })).toMatchObject({
    remove: [own(fw)],
    add: [add(anew)],
  });
});

test("AC4: worker is cw-framework: it is not added, and the mod's extra entry goes", () => {
  const ids = { worker: "KEY-1" };
  expect(work({ machines: [fw], ids, entries: [hand("worker")] })).toMatchObject(nothing);
  expect(work({ machines: [fw], ids, entries: [hand("worker"), own(fw)] })).toMatchObject({
    add: [],
    remove: [own(fw)],
  });
  // an identity remembered for an entry that is gone says nothing
  expect(work({ machines: [fw], ids }).add).toEqual([add(fw)]);
});

test("AC4: a remembered core counts at the address it was found at", () => {
  const entries = [hand("worker")];
  const at = (address: string) => ({ "core-worker": { uuid: fw.uuid, address } });
  expect(work({ machines: [fw], entries, cores: at(fw.address) })).toMatchObject(nothing);
  expect(work({ machines: [fw], entries, cores: at(moved.address) }).add).toEqual([add(fw)]);
});

test("a machine that lost its address loses its entry; one the server is silent about keeps it", () => {
  const gone = { ...fw, address: null };
  expect(work({ machines: [gone], entries: [own(fw)] }).remove).toEqual([own(fw)]);
  const silent = { ...fw, address: undefined };
  expect(work({ machines: [silent], entries: [own(fw)] })).toMatchObject(nothing);
});

test.each([
  ["signed out", { ...joined, state: "signed-out", reason: "R" }, {}, "R"],
  ["address", joined, { address: "ssh://a;rm@x" }, "Its SSH address is not understood"],
  ["id", joined, { uuid: "x; id" }, "This machine has no usable id"],
])("%s: the reason, and no new entry", (_n, network, extra, reason) => {
  const m = { ...fw, ...(extra as any) };
  const r = work({ machines: [m], network });
  expect(r).toMatchObject(nothing);
  expect(r.problems.get(m.uuid)).toBe(reason);
});

test("outside the private network an entry stays, with the network's reason", () => {
  const network = { ...joined, state: "signed-out", reason: "R" };
  for (const entry of [own(fw), own(fw, "cw-framework", line(moved))]) {
    const r = work({ machines: [fw], entries: [entry], network });
    expect(r).toMatchObject(nothing);
    expect(r.problems.get(fw.uuid)).toBe("R");
  }
});

test.each(["joined", "signed-out", "missing", "other", "none", "waiting", "unknown"])(
  "AC1: network %s: a machine with a direct address is added, one in the network only when joined",
  (state) => {
    const network = { state, reason: state === "joined" ? null : "R", self: null };
    const krew = machine(2, "krew", { address: "ssh://cw@krew.example.com:2222" });
    const r = work({ machines: [fw, krew], network });
    expect(r.add).toEqual(state === "joined" ? [add(fw), add(krew)] : [add(krew)]);
    expect([...r.problems]).toEqual(state === "joined" ? [] : [[fw.uuid, "R"]]);
  },
);

test("AC12: connect again removes the mod's right entry, too, and adds it anew", () => {
  const again = new Set([fw.uuid]);
  expect(work({ machines: [fw], entries: [own(fw, "my-box")], again })).toMatchObject({
    remove: [own(fw, "my-box")],
    add: [add(fw, "my-box")],
  });
});
