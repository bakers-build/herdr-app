// machine/sync: when Herdr starts, its machines follow the bakers machines, one to one.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const state: any = await import("../../mods/bakers/machine/state.js");
const { syncOnce }: any = await import("../../mods/bakers/machine/sync.js");
const { parseAddress, viaLine }: any = await import("../../mods/bakers/machine/address.js");
const { registerAll }: any = await import("../../mods/bakers/main.js");
const { get }: any = await import("../../mods/bakers/core/registry.js");

const uuid = (n: number) => `0b7c1f0e-1111-4222-8333-44445555666${n}`;
const machine = (
  n: number,
  name: string,
  address: string | null | undefined = `ssh://cw@bb-${n}`,
) => ({
  uuid: uuid(n),
  hostKey: `key-${n}`,
  name,
  address,
});
const line = (m: any) => viaLine(m.uuid, parseAddress(m.address));
/** The mod's entry of a machine in Herdr. */
const own = (m: any, name = m.name) => ({ name, target: line(m), via: true });
const byHand = { name: "worker", target: "me@box", via: false };

const ok = (stdout = "{}") => ({ code: 0, stdout, stderr: "" });
const refused = (kind: string) => ({
  code: 1,
  stdout: "",
  stderr: JSON.stringify({ error: { kind, message: kind, hint: "" } }),
});

/** Herdr's machines as `hc machine` keeps them; `answer` may answer a changing call instead. */
function herdr(entries: any[], answer: (args: string[]) => any = () => undefined) {
  const h = { entries };
  env.hc = async ([, verb, ...rest]) => {
    if (verb === "ls") return ok(JSON.stringify({ machines: h.entries }));
    const own = await answer([verb, ...rest]);
    if (own) return own;
    if (verb === "rm") h.entries = h.entries.filter((e) => e.name !== rest[0]);
    else if (h.entries.some((e) => e.name === rest[1])) return refused("name_taken");
    else h.entries = [...h.entries, { name: rest[1], target: rest[3], via: true }];
    return ok();
  };
  return h;
}
const loaded = (...machines: any[]) =>
  state.setMachines({ machines, me: { uuid: "u-me" }, error: null, updated: Date.now() });
const calls = () => env.calls.filter((c) => c.fn === "hc").map((c) => c.args[0] as string[]);
/** The calls that change Herdr. */
const changing = () => calls().filter((a) => a[1] !== "ls");
const add = (m: any, name = m.name) => [
  "machine",
  "add",
  "--name",
  name,
  "--via",
  line(m),
  "--json",
];
const rm = (name: string) => ["machine", "rm", name];

const fw = machine(1, "cw-framework");
const vps = machine(2, "vps");

beforeEach(() => {
  reset();
  resetMod();
});

test("a machine Herdr does not have is added", async () => {
  herdr([own(vps)]);
  loaded(fw, vps);
  await syncOnce();
  expect(changing()).toEqual([add(fw)]);
});

test("a machine bakers no longer shows loses its entry; one added by hand stays", async () => {
  const h = herdr([own(fw), own(vps), byHand]);
  loaded(vps);
  await syncOnce();
  expect(changing()).toEqual([rm("cw-framework")]);
  expect(h.entries).toEqual([own(vps), byHand]);
});

test("a changed address: the entry is removed, then added anew under the name it had", async () => {
  herdr([own(fw, "mybox")]);
  const moved = { ...fw, address: "ssh://cw@bb-9" };
  loaded(moved);
  await syncOnce();
  expect(changing()).toEqual([rm("mybox"), add(moved, "mybox")]);
});

test("an entry that could not be removed is not added a second time", async () => {
  herdr([own(fw)], ([verb]) => (verb === "rm" ? refused("failed") : undefined));
  loaded({ ...fw, address: "ssh://cw@bb-9" });
  await syncOnce();
  expect(changing()).toEqual([rm("cw-framework")]);
});

test("nothing changed: no call that changes Herdr", async () => {
  herdr([own(fw), own(vps, "my-vps"), byHand]);
  loaded(fw, vps);
  await syncOnce();
  expect(calls()).toEqual([["machine", "ls", "--json"]]);
});

test("a second entry of the mod for the same machine is removed", async () => {
  herdr([own(fw), own(fw, "cw-framework-2")]);
  loaded(fw);
  await syncOnce();
  expect(changing()).toEqual([rm("cw-framework-2")]);
});

test.each([null, undefined, "https://x", "ssh://a;rm@x"])(
  "a machine with the address %p is not added, and an entry it has stays",
  async (address) => {
    herdr([own(vps)]);
    loaded({ ...fw, address }, { ...vps, address });
    await syncOnce();
    expect(changing()).toEqual([]);
  },
);

test("no machine at all in bakers changes nothing", async () => {
  herdr([own(fw)]);
  loaded();
  await syncOnce();
  expect(changing()).toEqual([]);
});

test("nothing happens before the machines are loaded, then once", async () => {
  herdr([own(fw)]);
  await syncOnce();
  state.setMachines({ error: new Error("offline") });
  await syncOnce();
  expect(calls()).toEqual([]);
  loaded(fw, vps);
  await syncOnce();
  expect(changing()).toEqual([add(vps)]);
  loaded(fw);
  await syncOnce();
  expect(changing()).toEqual([add(vps)]);
});

test.each([
  ["an error", () => refused("failed")],
  ["no list", () => ok("{}")],
  ["no JSON", () => ok("hc")],
  ["a rejection", () => Promise.reject(new Error("took longer than 30 s and was stopped"))],
])("Herdr's list cannot be read (%s): nothing changes", async (_, answer) => {
  env.hc = answer as any;
  loaded(fw);
  await syncOnce();
  expect(changing()).toEqual([]);
});

test("a taken name gets the next free one", async () => {
  // herdr-core refuses its own name, which it does not list
  const h = herdr([{ ...byHand, name: "cw-framework-2" }], ([verb, , name]) =>
    verb === "add" && name === "cw-framework" ? refused("name_taken") : undefined,
  );
  loaded(fw);
  await syncOnce();
  expect(h.entries.map((e) => e.name)).toEqual(["cw-framework-2", "cw-framework-3"]);
});

test("two machines with one name get two names", async () => {
  const h = herdr([]);
  loaded(machine(1, "box"), machine(2, "box"));
  await syncOnce();
  expect(h.entries.map((e) => e.name)).toEqual(["box", "box-2"]);
});

test("a name that is always taken is tried five times", async () => {
  herdr([], () => refused("name_taken"));
  loaded(fw);
  await syncOnce();
  expect(changing()).toHaveLength(5);
});

test("a refused machine is tried once, says nothing and does not hold up the others", async () => {
  const h = herdr([], (args) => (args.includes(line(fw)) ? refused("unreachable") : undefined));
  loaded(fw, vps);
  await syncOnce();
  expect(changing()).toHaveLength(2);
  expect(h.entries.map((e) => e.name)).toEqual(["vps"]);
  expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
});

test("a machine that hangs does not hold up the others", async () => {
  let stop = (_: Error) => {};
  const hangs = new Promise((_, reject) => {
    stop = reject;
  });
  const h = herdr([], (args) => (args.includes(line(fw)) ? hangs : undefined));
  loaded(fw, vps);
  const done = syncOnce();
  await Bun.sleep(0);
  expect(h.entries.map((e) => e.name)).toEqual(["vps"]);
  stop(new Error("took longer than 30 s and was stopped"));
  await done;
});

test("herdr-app check changes no machine", async () => {
  herdr([]);
  env.checking = true;
  loaded(fw);
  await syncOnce();
  expect(calls()).toEqual([]);
});

test("the window runs it as a task", () => {
  registerAll();
  expect(get("window.task", "machine.sync")).toMatchObject({ every: 1000, run: syncOnce });
});
