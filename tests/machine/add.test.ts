// Adding a bakers machine to Herdr by a click: when the button shows, the question about the line
// in ~/.ssh/config, the add itself, and that nothing happens without a click.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { FW, machine, type SshHome, sshHome, TWO, VPS } from "../fixtures/ssh-home";
import { click, env, find, flush, load, mount, reset, runs, texts } from "../harness";

const state: any = await import("../../mods/bakers/machine/state.js");
const store: any = await import("../../mods/bakers/machine/store.js");
const { all }: any = await import("../../mods/bakers/core/registry.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");

const LINE = "Include bakers-machines\n";
const READY = { name: null, layout: "ready" };
let h: SshHome;
/** machine_id by Herdr name, "" for this computer. */
let ids: Record<string, string>;
let entries: any[];
let answer: () => any;

beforeEach(() => {
  reset();
  resetMod();
  ids = { "": "key-laptop" };
  entries = [];
  answer = () => ({ code: 0, stdout: "{}", stderr: "" });
  env.machines = [READY];
  env.exec = async (_cmd, _args, opts: any) => ({
    code: 0,
    stdout: `${ids[opts?.on ?? ""] ?? ""}\n`,
    stderr: "",
  });
  env.hc = (args) =>
    args[1] === "ls"
      ? { code: 0, stdout: JSON.stringify({ machines: entries }), stderr: "" }
      : answer();
  h = sshHome();
});
afterEach(() => {
  setSystemTime();
  h.remove();
});

/** The machines were read from bakers, and the window tasks saw it. */
async function loaded(machines: any[] = TWO) {
  state.setMachines({ machines, updated: Date.now(), error: null });
  await state.readIdentities();
  await store.follow();
}
const changes = () =>
  env.calls
    .filter((c) => c.fn === "hc")
    .map((c) => c.args[0] as string[])
    .filter((a) => a[1] !== "ls");
const dialogs = () =>
  env.calls.filter((c) => c.fn === "openOverlay").map((c) => (c.args[0] as any).props);
const refuse = (error: any) => () => ({
  code: 1,
  stdout: "",
  stderr: `hc: no systemd user manager here\n${JSON.stringify({ error })}\n`,
});

test("a machine Herdr does not have is offered by name", async () => {
  await loaded();
  expect(store.offer(FW)).toEqual({
    uuid: FW,
    name: "cw-framework",
    label: "Add cw-framework to Herdr",
    busy: false,
    error: null,
  });
});

test("not before the machines and what Herdr's machines are were read", async () => {
  expect(store.offer(FW)).toBeNull();
  state.setMachines({ machines: TWO, updated: 1 });
  expect(store.offer(FW)).toBeNull();
  await loaded();
  expect(store.offer(FW)).not.toBeNull();
});

test("not before the identities were read, nor while this computer is still loading", async () => {
  state.setMachines({ machines: TWO, updated: 1 });
  await store.follow();
  expect(store.offer(FW)).toBeNull();
  ids[""] = "key-cw-framework";
  env.machines = [{ name: null, layout: "loading" }];
  await state.readIdentities();
  expect(store.offer(FW)).toBeNull();
  expect(store.offer(VPS)).toBeNull();
  env.machines = [READY];
  await state.readIdentities();
  expect(store.offer(FW)).toBeNull();
  expect(store.offer(VPS)).not.toBeNull();
});

test("an added machine that left bakers is not taken for another of its name", async () => {
  h.put(h.config, LINE);
  const a = machine(FW, "vps", "ssh://cw@host-a");
  const b = machine(VPS, "vps", "ssh://cw@host-b");
  await loaded([b, a]);
  env.machines = [READY, { name: "bb-vps", layout: "unavailable" }];
  entries = [{ name: "bb-vps", target: "bb-vps" }];
  await loaded([a]);
  expect(store.offer(FW)).not.toBeNull();
  await perform(["machine.add", FW]);
  await store.serveAdds();
  expect(changes()).toEqual([["machine", "add", "bb-vps-2", "--json"]]);
});

test("a host file that cannot be written: the click says why and adds nothing", async () => {
  h.put(h.config, LINE);
  env.writeText = async () => {
    throw new Error("Permission denied");
  };
  await loaded();
  await perform(["machine.add", FW]);
  await store.serveAdds();
  expect(changes()).toEqual([]);
  expect(store.offer(FW)).toMatchObject({ busy: false, error: "Permission denied" });
});

test.each([
  [
    "this computer",
    () => {
      ids[""] = "key-cw-framework";
    },
  ],
  [
    "one added by hand under another name",
    () => {
      env.machines = [READY, { name: "worker", layout: "ready" }];
      ids.worker = "key-cw-framework";
    },
  ],
  [
    "one of its own name, offline",
    () => {
      env.machines = [READY, { name: "cw-framework", layout: "unavailable" }];
    },
  ],
  [
    "one added from the list, still connecting",
    () => {
      env.machines = [READY, { name: "bb-cw-framework", layout: "loading" }];
    },
  ],
  [
    "one added from the list and renamed",
    () => {
      env.machines = [READY, { name: "box", layout: "unavailable" }];
      entries = [{ name: "box", target: "bb-cw-framework" }];
    },
  ],
])("not offered: %s", async (_what, given) => {
  given();
  await loaded();
  expect(store.offer(FW)).toBeNull();
  expect(store.offer(VPS)).not.toBeNull();
});

test.each([null, undefined, "", "ssh://no-user", "ssh://cw@[fd7a::1]"])(
  "not offered without a usable address: %p",
  async (address) => {
    await loaded([machine(FW, "cw-framework", address)]);
    expect(store.offer(FW)).toBeNull();
    expect(store.offer("unknown")).toBeNull();
    expect(store.offer(null)).toBeNull();
  },
);

test("a load writes the host file and changes neither the config nor Herdr's machines", async () => {
  h.put(h.config, "Host a\n");
  for (const m of [TWO, [...TWO], [TWO[0]]]) await loaded(m);
  await store.serveAdds();
  expect(h.read(h.hosts)).toContain("Host bb-cw-framework");
  expect(h.read(h.config)).toBe("Host a\n");
  expect(changes()).toEqual([]);
});

test("a failed read of the machines, and `herdr-app check`, write nothing", async () => {
  await loaded();
  state.setMachines({ error: new Error("HTTP 500") });
  env.calls.length = 0;
  await store.follow();
  expect(env.calls.filter((c) => c.fn !== "exec")).toEqual([]);
  store._resetForTests();
  env.checking = true;
  await loaded([TWO[1]]);
  expect(h.read(h.hosts)).toContain("bb-cw-framework");
  expect(env.calls.filter((c) => c.fn === "writeTextFile" || c.fn === "hc")).toEqual([]);
});

test("a click adds the machine by its host, says so meanwhile, and the button goes", async () => {
  h.put(h.config, LINE);
  await loaded();
  let done: (r: any) => void = () => {};
  answer = () =>
    new Promise((ok) => {
      done = ok;
    });
  await perform(["machine.add", FW]);
  await perform(["machine.add", FW]);
  expect(store.offer(FW)).toMatchObject({ busy: true, error: null });
  const serving = store.serveAdds();
  await flush();
  await store.serveAdds(); // the next tick starts no second one
  expect(changes()).toEqual([["machine", "add", "bb-cw-framework", "--json"]]);
  expect(store.offer(VPS)).toMatchObject({ busy: false });
  done({ code: 0, stdout: "{}", stderr: "" });
  await serving;
  expect(store.offer(FW)).toBeNull();
  expect(dialogs()).toEqual([]);
});

test("a refused add shows Herdr's reason with its hint, and can be tried again", async () => {
  h.put(h.config, LINE);
  await loaded();
  answer = refuse({ kind: "hc_missing", message: "hc is not installed on bb-vps", hint: "run it" });
  await perform(["machine.add", VPS]);
  await store.serveAdds();
  expect(store.offer(VPS)).toMatchObject({
    busy: false,
    error: "hc is not installed on bb-vps (run it)",
  });
  await perform(["machine.add", VPS]);
  expect(store.offer(VPS)).toMatchObject({ busy: true, error: null });
});

test.each([
  ["words that are no JSON", () => ({ code: 2, stdout: "", stderr: "boom\n" }), "boom"],
  ["no word at all", () => ({ code: 3, stdout: "", stderr: "" }), "hc ended with 3"],
  [
    "no hc",
    () => {
      throw new Error("hc: not found");
    },
    "hc: not found",
  ],
])("a failed add with %s", async (_what, how, error) => {
  h.put(h.config, LINE);
  await loaded();
  answer = how;
  await perform(["machine.add", FW]);
  await store.serveAdds();
  expect(store.offer(FW)).toMatchObject({ busy: false, error });
});

test("an add that never answers fails after a minute and holds up no other", async () => {
  h.put(h.config, LINE);
  await loaded();
  const now = Date.now();
  setSystemTime(now);
  answer = () => new Promise(() => {});
  await perform(["machine.add", FW]);
  void store.serveAdds();
  await flush();
  answer = () => ({ code: 0, stdout: "{}", stderr: "" });
  await perform(["machine.add", VPS]);
  await store.serveAdds();
  expect(store.offer(VPS)).toBeNull();
  setSystemTime(now + 61_000);
  await store.serveAdds();
  expect(store.offer(FW)).toMatchObject({ busy: false, error: "Herdr did not answer" });
});

test("a line that went meanwhile: nothing is added, and the next click asks again", async () => {
  h.put(h.config, LINE);
  await loaded();
  h.put(h.config, "Host a\n");
  await perform(["machine.add", FW]);
  await store.serveAdds();
  expect(changes()).toEqual([]);
  expect(store.offer(FW).error).toContain("Include bakers-machines");
  await perform(["machine.add", FW]);
  expect(dialogs()).toEqual([{ view: "dialog", form: "machine-include", machine: FW }]);
});

async function dialog(props: any) {
  const d = mount(await load("bakers/main.js"), {
    view: "dialog",
    form: "machine-include",
    ...props,
  });
  await flush();
  return d;
}

test("without the line a click asks first, showing line and file; Cancel changes nothing", async () => {
  h.put(h.config, "Host a\n");
  await loaded();
  await perform(["machine.add", FW]);
  await store.serveAdds();
  expect(dialogs()).toEqual([{ view: "dialog", form: "machine-include", machine: FW }]);
  const d = await dialog({ machine: FW });
  const said = texts(d.render()).join("\n");
  expect(said).toContain("Include bakers-machines");
  expect(said).toContain("~/.ssh/config");
  click(find(d.render(), "secondary"));
  await flush();
  await store.serveAdds();
  expect(h.read(h.config)).toBe("Host a\n");
  expect(changes()).toEqual([]);
});

test("Add the line writes it, then adds the machine that was clicked", async () => {
  h.put(h.config, "Host a\n");
  await loaded();
  const d = await dialog({ machine: FW });
  expect(texts(find(d.render(), "primary"))).toEqual(["Add the line"]);
  click(find(d.render(), "primary"), {});
  await flush();
  expect(h.read(h.config)).toBe(`${LINE}Host a\n`);
  await store.serveAdds();
  expect(changes()).toEqual([["machine", "add", "bb-cw-framework", "--json"]]);
});

test("cmd-K offers the list until the line is there; then it opens Herdr's list", async () => {
  const rows = () =>
    all("palette.rows")
      .flatMap((p: any) => p.rows(""))
      .filter((r: any) => /Add a machine/.test(r.label));
  expect(rows()).toEqual([]);
  await loaded();
  expect(rows()).toMatchObject([
    {
      label: "Show bakers machines in Add a machine",
      reason: null,
      action: ["form.open", "machine-include", {}],
    },
  ]);
  const d = await dialog({});
  click(find(d.render(), "primary"));
  await flush();
  expect(rows()).toEqual([]);
  expect(runs()).toContainEqual(["mod.open", { name: "machine-add" }]);
  expect(changes()).toEqual([]);
});

test("cmd-K adds a machine Herdr does not have once text is typed; a message says how it ended", async () => {
  const rows = (query: string) =>
    all("palette.rows")
      .flatMap((p: any) => p.rows(query))
      .filter((r: any) => /to Herdr$/.test(r.label));
  const notes = () => env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0]);
  h.put(h.config, LINE);
  await loaded();
  expect(rows("")).toEqual([]);
  const row = { label: "Add cw-framework to Herdr", reason: null, action: ["machine.add", FW] };
  expect(rows("add")).toContainEqual(expect.objectContaining(row));
  await perform(["machine.add", FW]);
  expect(rows("add")).toContainEqual(expect.objectContaining({ ...row, reason: "Connecting…" }));
  answer = refuse({ message: "cannot reach it" });
  await store.serveAdds();
  expect(notes()).toMatchObject([
    { title: "cw-framework was not added to Herdr", body: "cannot reach it", level: "error" },
  ]);
  expect(rows("add")).toContainEqual(expect.objectContaining(row)); // it can be tried again
  answer = () => ({ code: 0, stdout: "{}", stderr: "" });
  await perform(["machine.add", FW]);
  await store.serveAdds();
  expect(notes().at(-1)).toMatchObject({
    title: "cw-framework was added to Herdr",
    level: "success",
  });
  expect(rows("add").map((r: any) => r.label)).toEqual(["Add vps to Herdr"]);
});

test("the window runs both tasks", () => {
  const tasks = Object.fromEntries(all("window.task").map((t: any) => [t.id, t.run]));
  expect(tasks["machine.follow"]).toBe(store.follow);
  expect(tasks["machine.adds"]).toBe(store.serveAdds);
});
