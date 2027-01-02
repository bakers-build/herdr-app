// Opening a row of the modal Spaces: shows the Herdr space of its folder, or makes one.
import { beforeEach, expect, test } from "bun:test";
import { RUNNERS, type World, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { env, reset, runs } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const { spaceRows }: any = await import("../../mods/bakers/runner/checkout.js");
const { spaceOf }: any = await import("../../mods/bakers/runner/operations/space.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

beforeEach(() => {
  reset();
  resetMod();
});

let w: World;
/** Reads the runners and forgets the calls that took. */
async function served(runners: any[] = RUNNERS) {
  w = world({ jsonapi: { runners } });
  await store.load();
  env.calls.length = 0;
}
const space = (id: string, folder: string, machine: string | null = null, active = false) => ({
  id,
  name: "renamed",
  folder,
  machine,
  active,
  tabs: [],
});
const mine = (id: string, folder: string) => ({ ...RUNNERS[1], id, folder });
/** The first row of the project: this computer's, when it has one. */
const row = () => spaceRows("p1")[0];
const open = () => perform(["space.show", row()]);
const made = (folder: string, machine = "") => [
  ["space.new", { name: "acme-shop", folder, machine }],
];
/** Opens the row and gives the toast; nothing else may have happened. */
async function refused(r = row()) {
  env.calls.length = 0;
  await perform(["space.show", r]);
  expect(runs()).toEqual([]);
  const said = env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0]);
  expect(said).toMatchObject([{ title: "No space opened", level: "warning" }]);
  return said[0].body;
}

test("AC3: without a space one is made here, also while a space elsewhere is active", async () => {
  for (const spaces of [[], [space("s1", "/srv", "worker", true)]]) {
    reset();
    resetMod();
    await served();
    env.spaces = spaces;
    await open();
    expect(runs()).toEqual(made("/work/acme-shop"));
  }
});

test("AC3: a row of another machine makes the space there", async () => {
  await served([RUNNERS[0]]);
  await open();
  expect(runs()).toEqual(made("/projects/acme-shop", "worker"));
});

test("AC3: the space of the folder is shown, whatever its name", async () => {
  await served();
  env.spaces = [space("s1", "/else"), space("s7", "/work/acme-shop/")];
  await open();
  expect(runs()).toEqual([["space.select", { id: "s7" }]]);
});

test("AC3: the space on another machine is shown by that machine's Herdr name", async () => {
  await served([RUNNERS[0]]);
  env.spaces = [space("s1", "/projects/acme-shop"), space("s2", "/projects/acme-shop", "worker")];
  await open();
  expect(runs()).toEqual([["space.select", { id: "s2" }]]);
});

test("~ is my home, in the runner's folder and in the space's", async () => {
  await served([mine("a", "~/shop")]);
  await open();
  expect(runs()).toEqual(made("/home/dev/shop"));
  for (const folder of ["/home/dev/shop", "~/shop/"]) {
    env.calls.length = 0;
    env.spaces = [space("s7", folder)];
    await open();
    expect(runs()).toEqual([["space.select", { id: "s7" }]]);
  }
});

test("the same folder elsewhere, a longer name or no folder is no match", async () => {
  await served();
  env.spaces = [
    space("s1", "/work/acme-shop", "worker"),
    space("s2", "/work/acme-shop-api"),
    space("s3", ""),
  ];
  expect(spaceOf(row())).toBeNull();
  await open();
  expect(runs()).toEqual(made("/work/acme-shop"));
});

test("a space without a folder starts in the home folder", async () => {
  await served([mine("a", "~")]);
  env.spaces = [space("s7", "")];
  expect(spaceOf(row()).id).toBe("s7");
});

test("a row without a folder has no space", async () => {
  await served();
  env.spaces = [space("s7", "")];
  expect(spaceOf({ ...row(), folder: null })).toBeNull();
});

test("of two matching spaces the active one stays, else the first shows", async () => {
  await served();
  env.spaces = [space("s1", "/work/acme-shop"), space("s2", "/work/acme-shop", null, true)];
  await open();
  expect(runs()).toEqual([["space.select", { id: "s2" }]]);
  env.calls.length = 0;
  env.spaces = env.spaces.map((s) => ({ ...s, active: false }));
  await open();
  expect(runs()).toEqual([["space.select", { id: "s1" }]]);
});

test("the machine went away since the row was drawn: a message with the reason, no space", async () => {
  await served([RUNNERS[0]]);
  const drawn = row();
  env.machines = [{ name: null, layout: "ready" }];
  expect(await refused(drawn)).toBe("cw-framework: Not set up in Herdr");
  expect(env.calls.filter((c) => c.fn === "exec")).toEqual([]); // nothing was asked there
});

test("the machine is gone from bakers since the row was drawn", async () => {
  await served([RUNNERS[0]]);
  expect(await refused({ ...row(), at: "gone" })).toBe("cw-framework: its connection is not known");
});

test("AC12: the folder is asked for on its machine, with a deadline", async () => {
  await served([RUNNERS[0]]);
  const asked: any[] = [];
  const real = env.exec;
  env.exec = async (cmd, args, opts) => {
    asked.push([cmd, args, opts]);
    return real(cmd, args, opts);
  };
  await open();
  expect(asked).toEqual([
    ["test", ["-d", "/projects/acme-shop"], { on: "worker", timeout: 15000 }],
  ]);
});

test("AC12: ~ on another machine is that machine's home", async () => {
  await served([{ ...RUNNERS[0], folder: "~/shop" }]);
  await open();
  expect(env.calls.find((c) => c.fn === "exec")?.args).toEqual([
    "sh",
    ["-c", 'test -d "$HOME$1"', "sh", "/shop"],
  ]);
  expect(runs()).toEqual(made("~/shop", "worker"));
});

test("AC12: a folder that is gone: a message, no space, also with a space left over", async () => {
  await served();
  w.folder = async () => ({ code: 1, stdout: "", stderr: "" });
  expect(await refused()).toBe("The folder is gone: /work/acme-shop");
  env.spaces = [space("s7", "/work/acme-shop")];
  expect(await refused()).toBe("The folder is gone: /work/acme-shop");
});

test("AC12: a folder one may not read is not called gone", async () => {
  await served([{ ...RUNNERS[0], folder: "/home/pg/shop" }]);
  w.folder = async () => ({ code: 1, stdout: "", stderr: "" }); // test says nothing more
  const denied = "ls: cannot access '/home/pg/shop': Permission denied";
  w.ls = async () => ({ code: 2, stdout: "", stderr: `${denied}\n` });
  expect(await refused()).toBe(`The folder could not be checked: ${denied}`);
  w.ls = async () => ({ code: 0, stdout: "/home/pg/shop\n", stderr: "" }); // a file by now
  expect(await refused()).toBe("The folder is gone: /home/pg/shop");
});

test("AC12: a folder that cannot be checked: a message with the error, no space", async () => {
  await served();
  w.folder = async () => ({ code: 255, stdout: "", stderr: "connection closed\n" });
  expect(await refused()).toBe("The folder could not be checked: connection closed");
  w.folder = async () => ({ code: 2, stdout: "", stderr: "" });
  expect(await refused()).toBe("The folder could not be checked: test ended with 2");
  w.folder = async () => {
    throw new Error("timed out");
  };
  expect(await refused()).toBe("The folder could not be checked: timed out");
});

test("on a Windows computer, which has no test, a local folder is left to Herdr", async () => {
  await served([RUNNERS[0], RUNNERS[1]]);
  env.platform = "windows";
  await open();
  expect(env.calls.filter((c) => c.fn === "exec")).toEqual([]);
  expect(runs()).toEqual(made("/work/acme-shop"));
  await perform(["space.show", spaceRows("p1")[1]]);
  expect(env.calls.filter((c) => c.fn === "exec")).toHaveLength(1);
});

test("with an open project in front the terminals come forward, also for the active space", async () => {
  await served();
  findNode(env.layout, "center").active = "detail-project";
  env.spaces = [space("s7", "/work/acme-shop", null, true)];
  await open();
  expect(runs()).toEqual([
    ["layout.select", { stack: "center", child: "main" }],
    ["space.select", { id: "s7" }],
  ]);
  env.calls.length = 0;
  env.shared["bakers.front"] = undefined;
  env.spaces = [];
  await open();
  expect(runs()).toEqual([
    ["layout.select", { stack: "center", child: "main" }],
    ...made("/work/acme-shop"),
  ]);
});

test("with the terminals in front a space that is made leaves the old tab without the keyboard", async () => {
  await served();
  const old = { id: "a", name: "a", index: 1, active: true };
  env.spaces = [{ ...space("s1", "/elsewhere", null, true), tabs: [old] }] as any;
  env.panes = [{ pane: "p-a", tab: "a", terminal: "t-a" }] as any;
  await open();
  expect(runs()).toEqual(made("/work/acme-shop"));
  env.calls.length = 0;
  env.spaces = [{ ...space("s7", "/work/acme-shop", null, true), tabs: [old] }] as any;
  await open();
  expect(runs()).toEqual([
    ["pane.focus", { pane: "p-a" }],
    ["space.select", { id: "s7" }],
  ]);
});
