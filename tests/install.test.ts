import { afterEach, expect, test } from "bun:test";
import {
  chmod,
  lstat,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import "./harness";

const {
  bakersLayout,
  mergeKeys,
  BAKERS_KEYS,
  BAKERY_ROUTES,
  LEGACY_BAKERY_KEYS,
  migrateBakeryLayout,
  migrateBakeryKeys,
} = await import("../scripts/layout.js");
const { install, herdrApp } = await import("../scripts/install");
const { hostTarget } = await import("../scripts/flockbook-helper");

const main = JSON.parse(
  await readFile(new URL("./fixtures/herdr-main.json", import.meta.url), "utf8"),
);

function find(node: any, id: string): any {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}
function parentOf(node: any, id: string): any {
  for (const c of node?.children ?? []) {
    if (c.id === id) return node;
    const f = parentOf(c, id);
    if (f) return f;
  }
  return null;
}
function ids(node: any, out: string[] = []) {
  if (node?.id) out.push(node.id);
  for (const c of node?.children ?? []) ids(c, out);
  return out;
}

const TARGETS = [
  "universal-apple-darwin",
  "x86_64-unknown-linux-musl",
  "aarch64-unknown-linux-musl",
];
const pins = {
  repo: "o/r",
  version: "1.2.3",
  assets: Object.fromEntries(
    TARGETS.map((t) => [t, new Bun.CryptoHasher("sha256").update(`binary ${t}`).digest("hex")]),
  ),
};
/** The helper's release assets served from memory; no network in tests. */
const fakeFetch = (async (url: string) => {
  const t = TARGETS.find((x) => String(url).endsWith(`flockbook-modfeed-${x}`));
  return t ? new Response(`binary ${t}`) : new Response("", { status: 404 });
}) as unknown as typeof fetch;
/** Platform and arch are fixed, so no test depends on the host; tests that need another set it. */
const fake = { fetch: fakeFetch, pins, platform: "darwin" as const, arch: "arm64" };

let home = "";
afterEach(async () => {
  if (home) await rm(home, { recursive: true, force: true });
  home = "";
});

test("a 56 px rail block is the first child of root", () => {
  const l = bakersLayout(main);
  expect(l.children[0]).toEqual({
    id: "bakers-rail",
    type: "block",
    size: { px: 56 },
    resizable: false,
    content: { mod: "bakers", props: { view: "shell.rail" } },
  });
});

test("the sidebar is 220 px and hidden, and carries no bakers box", () => {
  const l = bakersLayout(main);
  const sidebar = find(l, "sidebar");
  expect(sidebar.size).toEqual({ px: 220 });
  expect(sidebar.hidden).toBe(true);
  expect(find(l, "bakers-sidebar")).toBeNull();
});

test("a layout that already carries the bakers box loses it; other blocks stay", () => {
  const withBox = structuredClone(main);
  const list = parentOf(withBox, "agents");
  const i = list.children.findIndex((c: any) => c.id === "agents");
  list.children.splice(i + 1, 0, {
    id: "bakers-sidebar",
    type: "block",
    size: { weight: 1 },
    min: 200,
    content: { mod: "bakers", props: { view: "shell.sidebar" } },
  });
  const l = bakersLayout(withBox);
  expect(find(l, "bakers-sidebar")).toBeNull();
  expect(ids(l)).toEqual(ids(bakersLayout(main)));
  expect(l).toEqual(bakersLayout(main));
});

test("the tab bar is the bakers view tabs at 40 px", () => {
  const tabs = find(bakersLayout(main), "tabs");
  expect(tabs.size).toEqual({ px: 40 });
  expect(tabs.content).toEqual({ mod: "bakers", props: { view: "shell.tabs" } });
});

test("the panel stack gains the ticket child; the panel and main split work-body 1:1, the panel hidden", () => {
  const l = bakersLayout(main);
  const body = find(l, "panel-body");
  expect(body.children.map((c: any) => c.id)).toEqual(["files", "changes", "ticket"]);
  expect(find(l, "ticket").content).toEqual({ mod: "bakers", props: { view: "ticket.context" } });
  const panel = find(l, "panel");
  expect(panel.size).toEqual({ weight: 1 });
  expect(panel.min).toBe(280);
  expect("max" in panel).toBe(false);
  expect(panel.hidden).toBe(true);
  expect(find(l, "main").size).toEqual({ weight: 1 });
  expect(bakersLayout(l)).toEqual(l);
});

test("a main with its own px size still gets weight 1", () => {
  const clone = structuredClone(main);
  find(clone, "main").size = { px: 700 };
  expect(find(bakersLayout(clone), "main").size).toEqual({ weight: 1 });
});

const RUN_HEADER = {
  id: "run-header",
  type: "block",
  size: { px: 32 },
  resizable: false,
  content: { mod: "bakers", props: { view: "ticket.run" } },
};

test("the panel holds the hidden run column below panel-body, 1:1; work-body has none", () => {
  const l = bakersLayout(main);
  const panel = find(l, "panel");
  expect(panel.children.map((c: any) => c.id)).toEqual(["panel-body", "run"]);
  expect(find(l, "panel-body").size).toEqual({ weight: 1 });
  expect(find(l, "run")).toEqual({
    id: "run",
    type: "column",
    size: { weight: 1 },
    hidden: true,
    children: [RUN_HEADER],
  });
  expect(find(l, "work-body").children.map((c: any) => c.id)).toEqual(["main", "panel"]);
  expect(bakersLayout(l)).toEqual(l);
});

test("a run column left in work-body by an older version moves into the panel", () => {
  const old = structuredClone(main);
  const body = find(old, "work-body");
  body.children.splice(1, 0, {
    id: "run",
    type: "column",
    size: { weight: 1 },
    children: [RUN_HEADER, { id: "run-terminal", type: "block", content: { terminal: "t7" } }],
  });
  const l = bakersLayout(old);
  expect(find(l, "work-body").children.map((c: any) => c.id)).toEqual(["main", "panel"]);
  expect(find(l, "panel").children.map((c: any) => c.id)).toEqual(["panel-body", "run"]);
  expect(find(l, "run").hidden).toBe(true);
  expect(find(l, "run").children).toEqual([RUN_HEADER]);
});

test("the status row holds Herdr's status and the bakers status item", () => {
  const l = bakersLayout(main);
  const row = find(l, "status-row");
  expect(row.type).toBe("row");
  expect(row.size).toEqual({ px: 28 });
  expect(row.children.map((c: any) => c.id)).toEqual(["status", "bakers-status"]);
  expect(find(l, "status").content).toEqual({ mod: "workspace-status" });
  expect(find(l, "bakers-status").content).toEqual({
    mod: "bakers",
    props: { view: "shell.status" },
  });
});

test("panes are framed with 8 px corners as drawn", () => {
  expect(find(bakersLayout(main), "main").content.pane.radius).toBe(8);
});

test("ids are unique and every other block is unchanged", () => {
  const l = bakersLayout(main);
  const all = ids(l);
  expect(new Set(all).size).toBe(all.length);
  for (const id of ["spaces", "agents", "brand", "sidebar-footer", "files", "changes"])
    expect(find(l, id)).toEqual(find(main, id));
  expect(main.children[0].id).toBe("sidebar");
});

test("the transform is idempotent", () => {
  const once = bakersLayout(main);
  expect(bakersLayout(once)).toEqual(once);
});

test("mergeKeys adds the bakers keys and never overwrites", () => {
  const { keys, conflicts } = mergeKeys({
    global: { "cmd-shift-o": "pane.split:right", "cmd-b": "layout.toggle:sidebar" },
  });
  expect(keys.global["cmd-shift-o"]).toBe("pane.split:right");
  expect(keys.global["cmd-shift-t"]).toBe("bakers.panel");
  expect(keys.global["cmd-shift-b"]).toBe("bakers.tickets");
  expect(keys.global["cmd-shift-n"]).toBe("bakers.new");
  expect(keys.global["cmd-b"]).toBe("layout.toggle:sidebar");
  expect(conflicts).toEqual(["cmd-shift-o is pane.split:right, not bakers.goto"]);
  expect(BAKERS_KEYS["cmd-shift-o"]).toBe("bakers.goto");
  expect(BAKERS_KEYS["cmd-k"]).toBe("bakers.actions");
  expect(keys.global["cmd-k"]).toBe("bakers.actions");
  expect(mergeKeys(keys).keys).toEqual(keys);
});

test("install copies the mods, writes the bakers layout and merges keys; --dry-run writes nothing", async () => {
  home = await mkdtemp(join(tmpdir(), "herdr-home-"));
  await mkdir(join(home, "layouts"), { recursive: true });
  await writeFile(join(home, "layouts", "main.json"), JSON.stringify(main));
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({ global: { "cmd-shift-o": "pane.split:right" } }),
  );
  const lines: string[] = [];
  const dry = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    dryRun: true,
    log: (l: string) => lines.push(l),
  });
  expect(lines[0]).toBe("would install bakers 0.0.0-dev");
  expect(lines.at(-1)).toEndWith("(bakers 0.0.0-dev)");
  expect(dry.version).toBe("0.0.0-dev");
  expect(dry.written).toEqual([]);
  expect(dry.conflicts).toEqual(["cmd-shift-o is pane.split:right, not bakers.goto"]);
  lines.length = 0;
  const done = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    dryRun: false,
    log: (l: string) => lines.push(l),
  });
  expect(lines[0]).toBe("installing bakers 0.0.0-dev");
  expect(lines.at(-1)).toEndWith("(bakers 0.0.0-dev)");
  expect(done.written).toContain(join(home, "layouts", "bakers.json"));
  const layout = JSON.parse(await readFile(join(home, "layouts", "bakers.json"), "utf8"));
  expect(find(layout, "bakers-rail")).toBeDefined();
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys.global["cmd-shift-t"]).toBe("bakers.panel");
  expect(keys.global["cmd-shift-o"]).toBe("pane.split:right");
  expect(await readFile(join(home, "mods", "bakers", "main.js"), "utf8")).toContain(
    "export function registerAll",
  );
  expect(
    await readFile(join(home, "mods", "bakers", "shell", "view", "tabs.js"), "utf8"),
  ).toContain("bakers tab bar");
  const again = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    dryRun: false,
    log: () => {},
  });
  expect(again.written.filter((p: string) => !p.includes("/mods/"))).toEqual([]);
});

type Call = { args: string[]; detach: boolean };
/** A recording herdr-app: `status` answers 0 for the first `runningFor` calls, then 1. */
function fakeHerdr(runningFor = 0, statusOut = "") {
  const calls: Call[] = [];
  let statuses = 0;
  const run = async (args: string[], opts: { detach?: boolean } = {}) => {
    calls.push({ args, detach: !!opts.detach });
    if (args[0] === "status") {
      statuses++;
      if (statusOut) return { code: 1, out: statusOut };
      return statuses <= runningFor
        ? { code: 0, out: "window: bakers" }
        : { code: 1, out: "herdr-app: no Herdr window at x.sock: No such file or directory" };
    }
    return { code: 0, out: "" };
  };
  return { run, calls };
}

async function freshHome() {
  home = await mkdtemp(join(tmpdir(), "herdr-home-"));
  await mkdir(join(home, "layouts"), { recursive: true });
  await writeFile(join(home, "layouts", "main.json"), JSON.stringify(main));
  return home;
}

async function files(dir: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await files(dir, r)));
    else out.push(r);
  }
  return out.sort();
}

const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );

test("install removes stale mod files and keeps the files Herdr generates", async () => {
  await freshHome();
  const mod = join(home, "mods", "bakers");
  await mkdir(join(mod, "shell", "view"), { recursive: true });
  await mkdir(join(mod, "ticket", "controller"), { recursive: true });
  await mkdir(join(mod, "ui"), { recursive: true });
  await writeFile(join(mod, "shell", "view", "sidebar.js"), "// stale\n");
  await writeFile(join(mod, "ticket", "controller", "x.js"), "// stale\n");
  await writeFile(join(mod, "gpui-kit.d.ts"), "// generated\n");
  await writeFile(join(mod, "ui", "gpui-kit.d.ts"), "// generated\n");
  await writeFile(join(mod, "jsconfig.json"), "{}\n");

  const lines: string[] = [];
  const dry = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    dryRun: true,
    log: (l) => lines.push(l),
  });
  expect(dry.written).toEqual([]);
  expect(lines).toContain("would remove mods/bakers/shell/view/sidebar.js");
  expect(await exists(join(mod, "shell", "view", "sidebar.js"))).toBe(true);

  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  expect(await exists(join(mod, "shell", "view", "sidebar.js"))).toBe(false);
  expect(await exists(join(mod, "ticket", "controller"))).toBe(false);
  const repo = await files(fileURLToPath(new URL("../mods/bakers", import.meta.url)));
  const generated = ["gpui-kit.d.ts", "jsconfig.json", "ui/gpui-kit.d.ts"];
  expect(await files(mod)).toEqual([...new Set([...repo, ...generated])].sort());
});

test("install into a running Herdr quits it, installs, then starts it again", async () => {
  await freshHome();
  const herdr = fakeHerdr(2);
  const lines: string[] = [];
  let layoutAtStart: string | null = null;
  const run = async (args: string[], opts: { detach?: boolean } = {}) => {
    if (opts.detach)
      layoutAtStart = await readFile(join(home, "layouts", "bakers.json"), "utf8").catch(
        () => null,
      );
    return herdr.run(args, opts);
  };
  await install({
    ...fake,
    home,
    herdr: run,
    pollMs: 1,
    platform: "darwin",
    log: (l) => lines.push(l),
  });
  expect(herdr.calls).toEqual([
    { args: ["status"], detach: false },
    { args: ["do", "app.quit"], detach: false },
    { args: ["status"], detach: false },
    { args: ["status"], detach: false },
    { args: [], detach: true },
  ]);
  expect(layoutAtStart).not.toBeNull();
  expect(lines).toContain("Herdr is running: quitting it to install (terminals keep running)");
  expect(lines).toContain("started Herdr again");
});

test("an install that fails after the quit still starts Herdr again", async () => {
  home = await mkdtemp(join(tmpdir(), "herdr-home-"));
  const herdr = fakeHerdr(1);
  await expect(
    install({ ...fake, home, herdr: herdr.run, pollMs: 1, platform: "darwin", log: () => {} }),
  ).rejects.toThrow("no layouts/main.json");
  expect(herdr.calls[1]).toEqual({ args: ["do", "app.quit"], detach: false });
  expect(herdr.calls.at(-1)).toEqual({ args: [], detach: true });
});

test("a start that fails says so instead of claiming Herdr started", async () => {
  await freshHome();
  const herdr = fakeHerdr(1);
  const run = async (args: string[], opts: { detach?: boolean } = {}) =>
    opts.detach ? { code: 127, out: "herdr-app: not found" } : herdr.run(args, opts);
  const lines: string[] = [];
  await install({ ...fake, home, herdr: run, pollMs: 1, log: (l) => lines.push(l) });
  expect(lines).not.toContain("started Herdr again");
  expect(lines).toContain("could not start Herdr (herdr-app: not found): run herdr-app");
});

test("a mod folder the installer cannot read stops the install", async () => {
  await freshHome();
  const locked = join(home, "mods", "bakers", "old");
  await mkdir(locked, { recursive: true });
  await writeFile(join(locked, "x.js"), "// stale\n");
  await chmod(locked, 0o000);
  try {
    await expect(install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} })).rejects.toThrow(
      "EACCES",
    );
  } finally {
    await chmod(locked, 0o755);
  }
});

test("a herdr-app call that does not return is killed and counts as not answering", async () => {
  const slow = herdrApp(home || tmpdir(), ["bun", "-e", "await Bun.sleep(5000)"], 100);
  const started = Date.now();
  const r = await slow(["status"]);
  expect(Date.now() - started).toBeLessThan(2000);
  expect(r.code).not.toBe(0);
});

test("on Linux a running Herdr is quit with window.close", async () => {
  await freshHome();
  const herdr = fakeHerdr(1);
  await install({ ...fake, home, herdr: herdr.run, pollMs: 1, platform: "linux", log: () => {} });
  expect(herdr.calls[1]).toEqual({ args: ["do", "window.close"], detach: false });
});

test("a Herdr that does not quit stops the install before anything is written", async () => {
  await freshHome();
  const herdr = fakeHerdr(1000);
  await expect(
    install({ ...fake, home, herdr: herdr.run, pollMs: 1, timeoutMs: 20, log: () => {} }),
  ).rejects.toThrow("Herdr did not quit; quit it and run again");
  expect(await exists(join(home, "mods"))).toBe(false);
  expect(await exists(join(home, "layouts", "bakers.json"))).toBe(false);
});

test("an install that cannot reach Herdr stops before anything is written", async () => {
  await freshHome();
  const out = "herdr-app: no Herdr window at x.sock: Operation not permitted (os error 1)";
  await expect(
    install({ ...fake, home, herdr: fakeHerdr(0, out).run, log: () => {} }),
  ).rejects.toThrow(`cannot reach Herdr (${out}): run the installer outside a sandbox`);
  expect(await exists(join(home, "mods"))).toBe(false);
  expect(await exists(join(home, "layouts", "bakers.json"))).toBe(false);
});

test("with Herdr not running the installer only asks for its status", async () => {
  await freshHome();
  const herdr = fakeHerdr(0);
  const lines: string[] = [];
  await install({ ...fake, home, herdr: herdr.run, log: (l) => lines.push(l) });
  expect(herdr.calls).toEqual([{ args: ["status"], detach: false }]);
  expect(await exists(join(home, "mods", "bakers", "main.js"))).toBe(true);
  expect(await exists(join(home, "layouts", "bakers.json"))).toBe(true);
  expect(await exists(join(home, "keys.json"))).toBe(true);
  expect(lines.some((l) => l.includes("Herdr"))).toBe(false);
});

test("a dry run into a running Herdr neither quits nor starts it and writes nothing", async () => {
  await freshHome();
  const herdr = fakeHerdr(5);
  const lines: string[] = [];
  const dry = await install({
    ...fake,
    home,
    herdr: herdr.run,
    dryRun: true,
    log: (l) => lines.push(l),
  });
  expect(herdr.calls).toEqual([{ args: ["status"], detach: false }]);
  expect(dry.written).toEqual([]);
  expect(lines).toContain("would quit Herdr, install and start it again");
  expect(await exists(join(home, "mods"))).toBe(false);
});

const BAKERY_THEMES = [
  "bakers-midnight",
  "flockbook",
  "flockbook-light",
  "flockbook-mac",
  "flockbook-mac-light",
];
const repoFile = (p: string) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

test("a dry run lists the bakers mod, the layout, the five themes, the merged keys and the helper", async () => {
  await freshHome();
  const lines: string[] = [];
  const dry = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    dryRun: true,
    log: (l) => lines.push(l),
  });
  expect(lines.filter((l) => l.startsWith("would copy mods/"))).toEqual([
    `would copy mods/bakers to ${join(home, "mods", "bakers")}`,
  ]);
  expect(lines).toContain(`would write ${join(home, "layouts", "bakery.json")}`);
  for (const t of BAKERY_THEMES)
    expect(lines).toContain(`would write ${join(home, "themes", `${t}.json`)}`);
  expect(lines).toContain(`would write ${join(home, "keys.json")}`);
  expect(lines).toContain(
    `would install flockbook-modfeed 1.2.3 (${hostTarget(fake.platform, fake.arch)}) into ${join(home, "flockbook")}`,
  );
  expect(dry.written).toEqual([]);
  expect(await exists(join(home, "themes"))).toBe(false);
  expect(await exists(join(home, "flockbook"))).toBe(false);
  expect(await exists(join(home, "bakers-install.json"))).toBe(false);
});

test("install brings the bakery layout, themes, keys and the helper, and only the bakers mod", async () => {
  await freshHome();
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  expect(await readdir(join(home, "mods"))).toEqual(["bakers"]);
  expect(await readFile(join(home, "layouts", "bakery.json"), "utf8")).toBe(
    await repoFile("layouts/bakery.json"),
  );
  for (const t of BAKERY_THEMES)
    expect(await readFile(join(home, "themes", `${t}.json`), "utf8")).toBe(
      await repoFile(`themes/${t}.json`),
    );
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  const bakery = JSON.parse(await repoFile("layouts/bakery.keys.json"));
  expect(keys["layout:bakery"]).toEqual(bakery["layout:bakery"]);
  expect(keys["mod:bakers-switcher"]).toBeUndefined();
  expect(keys.global["cmd-k"]).toBe("bakers.actions");
  expect(await exists(join(home, "flockbook", "bin", "flockbook-modfeed"))).toBe(true);
  expect(await exists(join(home, "flockbook", "install.json"))).toBe(false);
  const again = await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  expect(again.written.filter((p: string) => !p.includes("/mods/"))).toEqual([]);
});

test("a cmd-k the person binds in layout:bakery stays and is reported; their other sections stay", async () => {
  await freshHome();
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({
      "layout:bakery": { "cmd-k": "my.palette" },
      "layout:flockbook": { "cmd-k": "flockbook.actions" },
    }),
  );
  const lines: string[] = [];
  const done = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    log: (l) => lines.push(l),
  });
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:bakery"]["cmd-k"]).toBe("my.palette");
  expect(keys["layout:bakery"]["cmd-t"]).toBe("tab.new");
  expect(keys["layout:flockbook"]).toEqual({ "cmd-k": "flockbook.actions" });
  expect(done.conflicts).toContain("layout:bakery cmd-k is my.palette, not bakers.actions");
  expect(lines).toContain("kept your key: layout:bakery cmd-k is my.palette, not bakers.actions");
});

test("a theme or layout the person changed since the last install is kept and reported", async () => {
  await freshHome();
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  const theme = join(home, "themes", "flockbook.json");
  const layout = join(home, "layouts", "bakery.json");
  await writeFile(theme, '{"mine":true}\n');
  await writeFile(layout, '{"mine":true}\n');
  const lines: string[] = [];
  const done = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    log: (l) => lines.push(l),
  });
  expect(await readFile(theme, "utf8")).toBe('{"mine":true}\n');
  expect(await readFile(layout, "utf8")).toBe('{"mine":true}\n');
  expect(done.kept).toEqual(["layouts/bakery.json", "themes/flockbook.json"]);
  expect(lines).toContain("kept your themes/flockbook.json: it changed since the last install");
  // The themes the person left alone are still brought up to date.
  expect(await readFile(join(home, "themes", "flockbook-mac.json"), "utf8")).toBe(
    await repoFile("themes/flockbook-mac.json"),
  );
});

test("a theme with the repo's content in other bytes is replaced and recorded, once", async () => {
  await freshHome();
  const theme = join(home, "themes", "flockbook.json");
  await mkdir(join(home, "themes"), { recursive: true });
  // Same parsed content as the repo's theme, different bytes (a formatter's work).
  await writeFile(theme, JSON.stringify(JSON.parse(await repoFile("themes/flockbook.json"))));
  const lines: string[] = [];
  const done = await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(done.kept).toEqual([]);
  expect(lines.join("\n")).not.toContain("kept your themes/flockbook.json");
  expect(await readFile(theme, "utf8")).toBe(await repoFile("themes/flockbook.json"));
  const sums = JSON.parse(await readFile(join(home, "bakers-install.json"), "utf8"));
  expect(sums["themes/flockbook.json"]).toBe(
    new Bun.CryptoHasher("sha256").update(await repoFile("themes/flockbook.json")).digest("hex"),
  );
  const again: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => again.push(l) });
  expect(again.filter((l) => l.includes("themes/flockbook.json"))).toEqual([]);
});

test("a theme the person already had before the first install is kept", async () => {
  await freshHome();
  await mkdir(join(home, "themes"), { recursive: true });
  await writeFile(join(home, "themes", "flockbook.json"), '{"mine":true}\n');
  const done = await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  expect(done.kept).toEqual(["themes/flockbook.json"]);
  expect(await readFile(join(home, "themes", "flockbook.json"), "utf8")).toBe('{"mine":true}\n');
});

test("a theme the person did not touch follows the repo's new version", async () => {
  await freshHome();
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  const manifest = join(home, "bakers-install.json");
  const sums = JSON.parse(await readFile(manifest, "utf8"));
  // The last install left an older version of the theme: the file still is that version.
  const old = "{}\n";
  await writeFile(join(home, "themes", "flockbook.json"), old);
  sums["themes/flockbook.json"] = new Bun.CryptoHasher("sha256").update(old).digest("hex");
  await writeFile(manifest, JSON.stringify(sums));
  const done = await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  expect(done.kept).toEqual([]);
  expect(await readFile(join(home, "themes", "flockbook.json"), "utf8")).toBe(
    await repoFile("themes/flockbook.json"),
  );
});

test("the prototype's flockbook mod, layout and keys section are left alone", async () => {
  await freshHome();
  await mkdir(join(home, "mods", "flockbook"), { recursive: true });
  await writeFile(join(home, "mods", "flockbook", "main.js"), "// old prototype\n");
  await writeFile(join(home, "layouts", "flockbook.json"), '{"old":true}\n');
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  expect(await readFile(join(home, "mods", "flockbook", "main.js"), "utf8")).toBe(
    "// old prototype\n",
  );
  expect(await readFile(join(home, "layouts", "flockbook.json"), "utf8")).toBe('{"old":true}\n');
});

test("a helper that fails its check stops the install before Herdr is quit or a file written", async () => {
  await freshHome();
  const herdr = fakeHerdr(5);
  const tampered = (async () => new Response("tampered")) as unknown as typeof fetch;
  await expect(
    install({ ...fake, fetch: tampered, home, herdr: herdr.run, log: () => {} }),
  ).rejects.toThrow("does not match its SHA-256");
  expect(herdr.calls.some((c) => c.args[0] === "do")).toBe(false);
  expect(await exists(join(home, "mods"))).toBe(false);
  expect(await exists(join(home, "themes"))).toBe(false);
});

test("a platform without a helper build stops the install, --no-helper skips the helper", async () => {
  await freshHome();
  await expect(
    install({
      ...fake,
      platform: "win32",
      arch: "x64",
      home,
      herdr: fakeHerdr().run,
      log: () => {},
    }),
  ).rejects.toThrow("flockbook-modfeed has no build for win32 x64");
  expect(await exists(join(home, "mods"))).toBe(false);
  const never = (async () => {
    throw new Error("downloaded");
  }) as unknown as typeof fetch;
  await install({
    ...fake,
    fetch: never,
    helper: false,
    home,
    herdr: fakeHerdr().run,
    log: () => {},
  });
  expect(await exists(join(home, "flockbook"))).toBe(false);
  expect(await exists(join(home, "themes", "flockbook.json"))).toBe(true);
});

// Task 20: installs move the Bakery's layouts and keys to the bakers mod (Review Focus 1).

/** A layout as it was before the cut-over: each bakers route back to its legacy block. */
function legacyOf(layout: any): any {
  const l = structuredClone(layout);
  const back = new Map(Object.entries(BAKERY_ROUTES).map(([k, r]) => [r, k]));
  const walk = (n: any) => {
    const key = n.content?.mod === "bakers" ? back.get(n.content.props?.view) : undefined;
    if (key) {
      const [mod, view] = key.split(":");
      const { view: _, ...props } = n.content.props;
      n.content = { mod, props: view ? { ...props, view } : props };
    }
    for (const c of n.children ?? []) walk(c);
  };
  walk(l);
  return l;
}

test("a customised layouts/bakery.json is migrated: its blocks use the bakers routes, the person's sizes stay", async () => {
  await freshHome();
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  const path = join(home, "layouts", "bakery.json");
  const mine = legacyOf(JSON.parse(await repoFile("layouts/bakery.json")));
  expect(find(mine, "top").content).toEqual({ mod: "bakery", props: { view: "top" } });
  find(mine, "sidebar").size = { px: 300 };
  const text = `${JSON.stringify(mine, null, 2)}\n`;
  await writeFile(path, text);

  const lines: string[] = [];
  const dry = await install({
    ...fake,
    home,
    herdr: fakeHerdr().run,
    dryRun: true,
    log: (l) => lines.push(l),
  });
  expect(dry.kept).toEqual(["layouts/bakery.json"]);
  expect(lines).toContain("would migrate your layouts/bakery.json: 7 blocks use the bakers mod");
  expect(await readFile(path, "utf8")).toBe(text);

  lines.length = 0;
  const done = await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(done.kept).toEqual(["layouts/bakery.json"]);
  expect(lines).toContain("migrated your layouts/bakery.json: 7 blocks use the bakers mod");
  const want = JSON.parse(await repoFile("layouts/bakery.json"));
  find(want, "sidebar").size = { px: 300 };
  const migrated = await readFile(path, "utf8");
  expect(JSON.parse(migrated)).toEqual(want);

  // Its sum is not recorded: the next install keeps it again and finds nothing to migrate.
  lines.length = 0;
  const again = await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(again.kept).toEqual(["layouts/bakery.json"]);
  expect(lines.filter((l) => l.includes("migrate"))).toEqual([]);
  expect(await readFile(path, "utf8")).toBe(migrated);
});

test("an old default key in layout:bakery is replaced; a key the person changed stays and is reported", async () => {
  await freshHome();
  const old = structuredClone(LEGACY_BAKERY_KEYS);
  old["layout:bakery"]["cmd-k"] = "my.palette";
  await writeFile(join(home, "keys.json"), JSON.stringify(old));
  const lines: string[] = [];
  const done = await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  const m3 = JSON.parse(await repoFile("layouts/bakery.keys.json"))["layout:bakery"];
  expect(keys["layout:bakery"]).toEqual({ ...m3, "cmd-k": "my.palette" });
  expect(done.conflicts).toEqual(["layout:bakery cmd-k is my.palette, not bakers.actions"]);
  expect(lines).toContain("kept your key: layout:bakery cmd-k is my.palette, not bakers.actions");
  expect(lines).toContain(
    "migrated your key: layout:bakery ctrl-tab mod.open:bakers-switcher → bakers.switcher",
  );
  expect(lines).toContain(
    "migrated your key: layout:bakery ctrl-shift-tab tab.prev → bakers.switcher:prev",
  );
  expect(lines).toContain("migrated your key: layout:bakery cmd-b bakery.sidebar → bakers.sidebar");
  // Its mod retired: the section with the old defaults goes.
  expect(keys["mod:bakers-switcher"]).toBeUndefined();
});

test("an installed layout:bakery cmd-w tab.close becomes bakers.close-tab; a changed one stays and is reported", async () => {
  await freshHome();
  const m3 = JSON.parse(await repoFile("layouts/bakery.keys.json"))["layout:bakery"];
  // An install from before Task 25: the M3 keys with cmd-w still Herdr's tab.close.
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({ "layout:bakery": { ...m3, "cmd-w": "tab.close" } }),
  );
  const before = await snapshot();
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, dryRun: true, log: (l) => lines.push(l) });
  expect(await snapshot()).toEqual(before);
  expect(lines).toContain(
    "would migrate your key: layout:bakery cmd-w tab.close → bakers.close-tab",
  );

  lines.length = 0;
  const done = await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  let keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(m3["cmd-w"]).toBe("bakers.close-tab");
  expect(keys["layout:bakery"]).toEqual(m3);
  expect(lines).toContain("migrated your key: layout:bakery cmd-w tab.close → bakers.close-tab");
  expect(done.conflicts).toEqual([]);

  // Idempotent: the next install migrates nothing.
  lines.length = 0;
  const after = await snapshot();
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(lines.filter((l) => l.includes("migrat"))).toEqual([]);
  expect(await snapshot()).toEqual(after);

  // A cmd-w the person changed stays and is reported.
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({ "layout:bakery": { ...m3, "cmd-w": "pane.close" } }),
  );
  lines.length = 0;
  const mine = await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:bakery"]["cmd-w"]).toBe("pane.close");
  expect(mine.conflicts).toEqual(["layout:bakery cmd-w is pane.close, not bakers.close-tab"]);
  expect(lines).toContain("kept your key: layout:bakery cmd-w is pane.close, not bakers.close-tab");
});

test("a chord the person bound to a legacy target keeps its chord and gets the new target", async () => {
  await freshHome();
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({
      "layout:bakery": { "cmd-j": "bakery.overview" },
      global: { "cmd-alt-k": "mod.open:bakers-switcher" },
    }),
  );
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:bakery"]["cmd-j"]).toBe("bakers.overview");
  expect(keys.global["cmd-alt-k"]).toBe("bakers.switcher:open");
  expect(lines).toContain(
    "migrated your key: layout:bakery cmd-j bakery.overview → bakers.overview",
  );
  expect(lines).toContain(
    "migrated your key: global cmd-alt-k mod.open:bakers-switcher → bakers.switcher:open (the switcher opens only in a Bakery layout now)",
  );
});

test("a clone of the Bakery layout is migrated with its own key section", async () => {
  await freshHome();
  const clone = {
    id: "root",
    type: "column",
    children: [
      {
        id: "bar",
        type: "block",
        size: { px: 61 },
        content: { mod: "bakery", props: { view: "top" } },
      },
      { id: "asks", type: "block", content: { mod: "bakers-ask", props: { page: true } } },
      { id: "panes", type: "block", content: { tab: "active" } },
    ],
  };
  await writeFile(join(home, "layouts", "mine.json"), JSON.stringify(clone));
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({
      "layout:mine": {
        "ctrl-tab": "mod.open:bakers-switcher",
        "ctrl-shift-tab": "tab.prev",
        "cmd-k": "bakery.actions",
      },
    }),
  );
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  const layout = JSON.parse(await readFile(join(home, "layouts", "mine.json"), "utf8"));
  expect(layout.children).toEqual([
    {
      id: "bar",
      type: "block",
      size: { px: 61 },
      content: { mod: "bakers", props: { view: "shell.top" } },
    },
    {
      id: "asks",
      type: "block",
      content: { mod: "bakers", props: { page: true, view: "ask.screen" } },
    },
    { id: "panes", type: "block", content: { tab: "active" } },
  ]);
  expect(lines).toContain("migrated your layouts/mine.json: 2 blocks use the bakers mod");
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:mine"]).toEqual({
    "ctrl-tab": "bakers.switcher",
    "ctrl-shift-tab": "bakers.switcher:prev",
    "cmd-k": "bakers.actions",
  });
  expect(lines).toContain(
    "migrated your key: layout:mine ctrl-tab mod.open:bakers-switcher → bakers.switcher",
  );
});

test("the prototype's flockbook layout and its key sections are left alone", async () => {
  await freshHome();
  const proto = `${JSON.stringify({
    id: "root",
    type: "row",
    children: [{ id: "top", type: "block", content: { mod: "bakery", props: { view: "top" } } }],
  })}\n`;
  await writeFile(join(home, "layouts", "flockbook.json"), proto);
  const sections = {
    "layout:flockbook": { "cmd-k": "bakery.actions", "ctrl-tab": "mod.open:bakers-switcher" },
    "mod:flockbook": { "cmd-j": "bakery.overview" },
  };
  await writeFile(join(home, "keys.json"), JSON.stringify(sections));
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(await readFile(join(home, "layouts", "flockbook.json"), "utf8")).toBe(proto);
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:flockbook"]).toEqual(sections["layout:flockbook"]);
  expect(keys["mod:flockbook"]).toEqual(sections["mod:flockbook"]);
  expect(lines.filter((l) => l.includes("flockbook") && l.includes("migrate"))).toEqual([]);
});

test("layout:main's ctrl-shift-tab tab.prev stays", async () => {
  await freshHome();
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({ "layout:main": { "ctrl-shift-tab": "tab.prev" } }),
  );
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:main"]).toEqual({ "ctrl-shift-tab": "tab.prev" });
  expect(keys["layout:bakery"]["ctrl-shift-tab"]).toBe("bakers.switcher:prev");
});

test("migrateBakeryLayout and migrateBakeryKeys are idempotent; unknown views are reported", async () => {
  const legacy = {
    id: "root",
    type: "row",
    children: [
      {
        id: "a",
        type: "block",
        size: { px: 40 },
        content: { mod: "bakery", props: { view: "top" } },
      },
      { id: "b", type: "block", content: { mod: "bakery", props: { view: "nope" } } },
      { id: "c", type: "block", content: { mod: "bakers-switcher" } },
      { id: "d", type: "block", content: { mod: "other", props: { view: "top" } } },
    ],
  };
  const before = structuredClone(legacy);
  const once = migrateBakeryLayout(legacy);
  expect(legacy).toEqual(before);
  expect(once.changed).toBe(2);
  expect(once.unknown).toEqual(["bakery:nope"]);
  expect(once.layout.children.map((c: any) => c.content)).toEqual([
    { mod: "bakers", props: { view: "shell.top" } },
    { mod: "bakery", props: { view: "nope" } },
    { mod: "bakers", props: { view: "ticket.switcher" } },
    { mod: "other", props: { view: "top" } },
  ]);
  expect(once.layout.children[0].size).toEqual({ px: 40 });
  expect(migrateBakeryLayout(once.layout)).toEqual({
    layout: once.layout,
    changed: 0,
    unknown: ["bakery:nope"],
  });

  const keys = {
    ...structuredClone(LEGACY_BAKERY_KEYS),
    "layout:mine": { "ctrl-shift-tab": "tab.prev", "cmd-j": "bakery.asks" },
    "layout:main": { "ctrl-shift-tab": "tab.prev", "cmd-j": "bakery.asks" },
    global: { "cmd-alt-k": "mod.open:bakers-switcher", "cmd-x": { do: "x" } },
  };
  const k1 = migrateBakeryKeys(keys, ["layout:bakery", "layout:mine"]);
  expect(k1.keys["layout:mine"]).toEqual({
    "ctrl-shift-tab": "bakers.switcher:prev",
    "cmd-j": "bakers.asks",
  });
  expect(k1.keys["layout:main"]).toEqual({ "ctrl-shift-tab": "tab.prev", "cmd-j": "bakers.asks" });
  expect(k1.keys.global).toEqual({ "cmd-alt-k": "bakers.switcher:open", "cmd-x": { do: "x" } });
  expect(k1.keys["mod:bakers-switcher"]).toEqual(LEGACY_BAKERY_KEYS["mod:bakers-switcher"]);
  expect(k1.changed).toContainEqual({
    section: "layout:mine",
    chord: "ctrl-shift-tab",
    from: "tab.prev",
    to: "bakers.switcher:prev",
  });
  expect(k1.changed).toContainEqual({
    section: "global",
    chord: "cmd-alt-k",
    from: "mod.open:bakers-switcher",
    to: "bakers.switcher:open",
  });
  expect(keys["layout:mine"]["cmd-j"]).toBe("bakery.asks");
  expect(migrateBakeryKeys(k1.keys, ["layout:bakery", "layout:mine"])).toEqual({
    keys: k1.keys,
    changed: [],
  });

  // The installer reports a block it cannot move, and leaves its file as it is.
  await freshHome();
  const odd = `${JSON.stringify({ id: "root", type: "row", children: [legacy.children[1]] })}\n`;
  await writeFile(join(home, "layouts", "odd.json"), odd);
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(await readFile(join(home, "layouts", "odd.json"), "utf8")).toBe(odd);
  expect(lines).toContain("kept in your layouts/odd.json: bakery:nope, no bakers view draws it");
});

/** A clone of the Bakery layout before the cut-over: its top bar and an Asks page. */
const LEGACY_CLONE = {
  id: "root",
  type: "column",
  children: [
    { id: "bar", type: "block", content: { mod: "bakery", props: { view: "top" } } },
    { id: "asks", type: "block", content: { mod: "bakers-ask", props: { page: true } } },
  ],
};

/** Every file under home with its bytes (a symlink as its target's). */
async function snapshot(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of await files(home)) out[f] = await readFile(join(home, f), "latin1");
  return out;
}

test("a symlinked layout is migrated through its link: the link stays, its keys move with it", async () => {
  await freshHome();
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  const dots = join(home, "..", `${home.split("/").pop()}-dots`);
  await mkdir(dots);
  try {
    const mine = legacyOf(JSON.parse(await repoFile("layouts/bakery.json")));
    find(mine, "sidebar").size = { px: 300 };
    await writeFile(join(dots, "bakery.json"), JSON.stringify(mine));
    await writeFile(join(dots, "mine.json"), JSON.stringify(LEGACY_CLONE));
    await rm(join(home, "layouts", "bakery.json"));
    await symlink(join(dots, "bakery.json"), join(home, "layouts", "bakery.json"));
    await symlink(join(dots, "mine.json"), join(home, "layouts", "mine.json"));
    await writeFile(
      join(home, "keys.json"),
      JSON.stringify({ ...LEGACY_BAKERY_KEYS, "layout:mine": { "ctrl-shift-tab": "tab.prev" } }),
    );
    const lines: string[] = [];
    await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });

    expect(lines).toContain("migrated your layouts/bakery.json: 7 blocks use the bakers mod");
    expect(lines).toContain("migrated your layouts/mine.json: 2 blocks use the bakers mod");
    for (const name of ["bakery.json", "mine.json"])
      expect((await lstat(join(home, "layouts", name))).isSymbolicLink()).toBe(true);
    const want = JSON.parse(await repoFile("layouts/bakery.json"));
    find(want, "sidebar").size = { px: 300 };
    expect(JSON.parse(await readFile(join(dots, "bakery.json"), "utf8"))).toEqual(want);
    expect(JSON.parse(await readFile(join(dots, "mine.json"), "utf8")).children[0].content).toEqual(
      {
        mod: "bakers",
        props: { view: "shell.top" },
      },
    );
    const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
    const m3 = JSON.parse(await repoFile("layouts/bakery.keys.json"))["layout:bakery"];
    expect(keys["layout:bakery"]).toEqual(m3);
    expect(keys["layout:mine"]).toEqual({ "ctrl-shift-tab": "bakers.switcher:prev" });
  } finally {
    await rm(dots, { recursive: true, force: true });
  }
});

test("an install stopped by its keys.json migrates the clone and its keys together on the next run", async () => {
  await freshHome();
  await writeFile(join(home, "layouts", "mine.json"), JSON.stringify(LEGACY_CLONE));
  await writeFile(join(home, "keys.json"), "{ not json");
  await expect(install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} })).rejects.toThrow();
  expect(JSON.parse(await readFile(join(home, "layouts", "mine.json"), "utf8"))).toEqual(
    LEGACY_CLONE,
  );

  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({
      "layout:mine": { "ctrl-tab": "mod.open:bakers-switcher", "ctrl-shift-tab": "tab.prev" },
    }),
  );
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:mine"]).toEqual({
    "ctrl-tab": "bakers.switcher",
    "ctrl-shift-tab": "bakers.switcher:prev",
  });
  expect(lines).toContain(
    "migrated your key: layout:mine ctrl-tab mod.open:bakers-switcher → bakers.switcher",
  );
});

/** A home an older install left: a clone of the Bakery layout, a customised legacy layouts/bakery.json, legacy keys. */
async function legacyHome() {
  await freshHome();
  await writeFile(join(home, "layouts", "mine.json"), JSON.stringify(LEGACY_CLONE));
  await writeFile(
    join(home, "layouts", "bakery.json"),
    JSON.stringify(legacyOf(JSON.parse(await repoFile("layouts/bakery.json")))),
  );
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({ ...LEGACY_BAKERY_KEYS, "layout:mine": { "ctrl-shift-tab": "tab.prev" } }),
  );
}
/** The person's files under home with their bytes: everything but the synced mods. */
const theirs = async () =>
  Object.fromEntries(Object.entries(await snapshot()).filter(([f]) => !f.startsWith("mods/")));

test("a keys.json that does not parse stops the install before anything changes; Herdr starts again", async () => {
  await legacyHome();
  await writeFile(join(home, "keys.json"), "{ not json");
  const before = await snapshot();
  const herdr = fakeHerdr(1);
  await expect(
    install({ ...fake, home, herdr: herdr.run, pollMs: 1, log: () => {} }),
  ).rejects.toThrow("keys.json does not parse");
  expect(await snapshot()).toEqual(before);
  expect(herdr.calls.at(-1)).toEqual({ args: [], detach: true });
});

test("a keys.json that cannot be written leaves every layout as it was", async () => {
  await legacyHome();
  const dots = join(home, "..", `${home.split("/").pop()}-dots`);
  await mkdir(dots);
  try {
    await writeFile(join(dots, "keys.json"), await readFile(join(home, "keys.json")));
    await rm(join(home, "keys.json"));
    await symlink(join(dots, "keys.json"), join(home, "keys.json"));
    await chmod(dots, 0o555);
    const before = await theirs();
    await expect(
      install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} }),
    ).rejects.toThrow();
    expect(await theirs()).toEqual(before);
  } finally {
    await chmod(dots, 0o755);
    await rm(dots, { recursive: true, force: true });
  }
});

test("a keys.json the person cannot read stops the install and stays as it was", async () => {
  await legacyHome();
  const keys = join(home, "keys.json");
  const before = await readFile(keys, "utf8");
  await chmod(keys, 0o000);
  try {
    await expect(
      install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} }),
    ).rejects.toThrow();
  } finally {
    await chmod(keys, 0o644);
  }
  expect(await readFile(keys, "utf8")).toBe(before);
});

test("an interrupted write leaves its file as it was and puts back what the run already wrote", async () => {
  await legacyHome();
  // A failing write of mine.json's temporary sibling, after keys.json and the other files are written.
  await mkdir(join(home, "layouts", ".mine.json.tmp"));
  const before = await theirs();
  const lines: string[] = [];
  await expect(
    install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) }),
  ).rejects.toThrow();
  expect(await theirs()).toEqual(before);
  expect(lines).toContain(`put back ${join(home, "keys.json")}`);
  // The next run, with nothing in its way, migrates the layouts and their keys together.
  await rm(join(home, "layouts", ".mine.json.tmp"), { recursive: true });
  await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:mine"]).toEqual({ "ctrl-shift-tab": "bakers.switcher:prev" });
  const mine = JSON.parse(await readFile(join(home, "layouts", "mine.json"), "utf8"));
  expect(mine.children[0].content).toEqual({ mod: "bakers", props: { view: "shell.top" } });
});

test("a write keeps a symlinked layout's link and every file's mode", async () => {
  await legacyHome();
  const dots = join(home, "..", `${home.split("/").pop()}-dots`);
  await mkdir(dots);
  try {
    await writeFile(
      join(dots, "bakery.json"),
      await readFile(join(home, "layouts", "bakery.json")),
    );
    await chmod(join(dots, "bakery.json"), 0o640);
    await rm(join(home, "layouts", "bakery.json"));
    await symlink(join(dots, "bakery.json"), join(home, "layouts", "bakery.json"));
    await chmod(join(home, "keys.json"), 0o600);
    await install({ ...fake, home, herdr: fakeHerdr().run, log: () => {} });
    expect((await lstat(join(home, "layouts", "bakery.json"))).isSymbolicLink()).toBe(true);
    expect((await stat(join(dots, "bakery.json"))).mode & 0o777).toBe(0o640);
    expect((await stat(join(home, "keys.json"))).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(join(dots, "bakery.json"), "utf8"))).toEqual(
      JSON.parse(await repoFile("layouts/bakery.json")),
    );
    expect(
      (await readdir(join(home, "layouts")))
        .filter((n) => n.endsWith(".tmp"))
        .concat((await readdir(dots)).filter((n) => n.endsWith(".tmp"))),
    ).toEqual([]);
  } finally {
    await rm(dots, { recursive: true, force: true });
  }
});

test("a named pipe that ends in .json is not read as a layout", async () => {
  await freshHome();
  expect(Bun.spawnSync(["mkfifo", join(home, "layouts", "pipe.json")]).exitCode).toBe(0);
  await mkdir(join(home, "mods", "bakery"), { recursive: true });
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(lines.at(-1)).toEndWith("(bakers 0.0.0-dev)");
});

test("a layout with only an Asks block is migrated, but its keys are not the Bakery's", async () => {
  await freshHome();
  const asks = { id: "root", type: "column", children: [LEGACY_CLONE.children[1]] };
  await writeFile(join(home, "layouts", "asks.json"), JSON.stringify(asks));
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({
      "layout:asks": { "ctrl-tab": "mod.open:bakers-switcher", "ctrl-shift-tab": "tab.prev" },
    }),
  );
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(lines).toContain("migrated your layouts/asks.json: 1 blocks use the bakers mod");
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:asks"]).toEqual({
    "ctrl-tab": "bakers.switcher:open",
    "ctrl-shift-tab": "tab.prev",
  });
  expect(lines).toContain(
    "migrated your key: layout:asks ctrl-tab mod.open:bakers-switcher → bakers.switcher:open (the switcher opens only in a Bakery layout now)",
  );
});

test("a Bakery layout whose name has a space gets its own key section and no switcher note", async () => {
  await freshHome();
  await writeFile(join(home, "layouts", "my bakery.json"), JSON.stringify(LEGACY_CLONE));
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({ "layout:my bakery": { "cmd-alt-k": "mod.open:bakers-switcher" } }),
  );
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(lines).toContain(
    "migrated your key: layout:my bakery cmd-alt-k mod.open:bakers-switcher → bakers.switcher:open",
  );
});

test("a second install over a legacy home changes nothing and migrates nothing", async () => {
  await freshHome();
  await writeFile(join(home, "layouts", "mine.json"), JSON.stringify(LEGACY_CLONE));
  await writeFile(
    join(home, "layouts", "bakery.json"),
    JSON.stringify(legacyOf(JSON.parse(await repoFile("layouts/bakery.json")))),
  );
  await writeFile(
    join(home, "keys.json"),
    JSON.stringify({ ...LEGACY_BAKERY_KEYS, "layout:mine": { "ctrl-shift-tab": "tab.prev" } }),
  );
  const first: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => first.push(l) });
  expect(first.filter((l) => l.includes("migrated")).length).toBeGreaterThan(2);
  const after = await snapshot();

  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  expect(lines.filter((l) => l.includes("migrat"))).toEqual([]);
  expect(await snapshot()).toEqual(after);
});

test("a dry run over a legacy home writes nothing and says what it would migrate", async () => {
  await freshHome();
  await writeFile(join(home, "layouts", "mine.json"), JSON.stringify(LEGACY_CLONE));
  await writeFile(
    join(home, "layouts", "bakery.json"),
    JSON.stringify(legacyOf(JSON.parse(await repoFile("layouts/bakery.json")))),
  );
  await writeFile(join(home, "keys.json"), JSON.stringify(LEGACY_BAKERY_KEYS));
  const before = await snapshot();
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, dryRun: true, log: (l) => lines.push(l) });
  expect(await snapshot()).toEqual(before);
  expect(lines).toContain("would migrate your layouts/bakery.json: 7 blocks use the bakers mod");
  expect(lines).toContain("would migrate your layouts/mine.json: 2 blocks use the bakers mod");
  expect(lines).toContain(`would write ${join(home, "keys.json")}`);
  expect(lines).toContain(
    "would migrate your key: layout:bakery ctrl-tab mod.open:bakers-switcher → bakers.switcher",
  );
  expect(lines.some((l) => l.startsWith("migrated your key"))).toBe(false);
});

// --- the retired Bakery mods (Task 21) ---

const RETIRED = ["bakery", "bakers-ask", "bakers-switcher"];
const RETIRED_LINE = (name: string) =>
  `removed mods/${name}: retired, the bakers mod serves the Bakery`;

/** A home where an older install left the three Bakery mods. */
async function retiredHome() {
  await freshHome();
  for (const name of RETIRED) {
    await mkdir(join(home, "mods", name, "icons"), { recursive: true });
    await writeFile(join(home, "mods", name, "main.js"), `// ${name}\n`);
    await writeFile(join(home, "mods", name, "icons", "x.svg"), "<svg/>\n");
  }
}

test("install removes the three retired mods and names what still refers to them", async () => {
  await retiredHome();
  await mkdir(join(home, "mods", "flockbook"), { recursive: true });
  await writeFile(join(home, "mods", "flockbook", "main.js"), "// old prototype\n");
  const proto = `${JSON.stringify({
    id: "root",
    type: "row",
    children: [
      { id: "fb", type: "block", content: { mod: "flockbook" } },
      { id: "asks", type: "block", content: { mod: "bakers-ask", props: { page: true } } },
    ],
  })}\n`;
  await writeFile(join(home, "layouts", "flockbook.json"), proto);
  const flockKeys = { "ctrl-tab": "mod.open:bakers-switcher", "cmd-k": "flockbook.actions" };
  await writeFile(join(home, "keys.json"), JSON.stringify({ "layout:flockbook": flockKeys }));
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });

  for (const name of RETIRED) {
    expect(await exists(join(home, "mods", name))).toBe(false);
    expect(lines).toContain(RETIRED_LINE(name));
  }
  const askRef = "layouts/flockbook.json block asks still names the retired mods/bakers-ask";
  const keyRef = "keys.json layout:flockbook ctrl-tab still names the retired mods/bakers-switcher";
  expect(lines.filter((l) => l.includes("still names"))).toEqual([askRef, keyRef]);
  // Each reference is named before its mod goes.
  expect(lines.indexOf(askRef)).toBeLessThan(lines.indexOf(RETIRED_LINE("bakers-ask")));
  expect(lines.indexOf(keyRef)).toBeLessThan(lines.indexOf(RETIRED_LINE("bakers-switcher")));
  // The prototype's files stay as they were.
  expect(await readFile(join(home, "layouts", "flockbook.json"), "utf8")).toBe(proto);
  expect(await readFile(join(home, "mods", "flockbook", "main.js"), "utf8")).toBe(
    "// old prototype\n",
  );
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["layout:flockbook"]).toEqual(flockKeys);
  expect(await exists(join(home, "mods", "bakers", "main.js"))).toBe(true);

  // Retired once: the next install has nothing to remove or name.
  const again: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => again.push(l) });
  expect(again.filter((l) => l.includes("retired"))).toEqual([]);
});

test("the default mod:bakers-switcher section goes; a customised one stays and is named", async () => {
  await retiredHome();
  await writeFile(join(home, "keys.json"), JSON.stringify(LEGACY_BAKERY_KEYS));
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  let keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["mod:bakers-switcher"]).toBeUndefined();
  expect(lines.filter((l) => l.includes("still names"))).toEqual([]);
  await rm(home, { recursive: true, force: true });

  await retiredHome();
  const mine = { "ctrl-tab": "bakers-switcher.next", "ctrl-shift-tab": "tab.prev" };
  await writeFile(join(home, "keys.json"), JSON.stringify({ "mod:bakers-switcher": mine }));
  lines.length = 0;
  await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
  keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys["mod:bakers-switcher"]).toEqual(mine);
  expect(lines.filter((l) => l.includes("still names"))).toEqual([
    "keys.json mod:bakers-switcher ctrl-tab still names the retired mods/bakers-switcher",
    "keys.json mod:bakers-switcher ctrl-shift-tab still names the retired mods/bakers-switcher",
  ]);
  expect(await exists(join(home, "mods", "bakers-switcher"))).toBe(false);
});

test("a dry run removes nothing and says what it would remove", async () => {
  await retiredHome();
  await writeFile(join(home, "keys.json"), JSON.stringify(LEGACY_BAKERY_KEYS));
  const before = await snapshot();
  const lines: string[] = [];
  await install({ ...fake, home, herdr: fakeHerdr().run, dryRun: true, log: (l) => lines.push(l) });
  expect(await snapshot()).toEqual(before);
  for (const name of RETIRED)
    expect(lines).toContain(`would remove mods/${name}: retired, the bakers mod serves the Bakery`);
  expect(lines.some((l) => l.startsWith("removed mods/"))).toBe(false);
});

test("a dry run over an older home names the references the real run names", async () => {
  const legacyBakery = `${JSON.stringify(legacyOf(JSON.parse(await repoFile("layouts/bakery.json"))))}\n`;
  const older = async () => {
    await retiredHome();
    await writeFile(join(home, "layouts", "bakery.json"), legacyBakery);
    await writeFile(join(home, "layouts", "mine.json"), JSON.stringify(LEGACY_CLONE));
    await writeFile(join(home, "keys.json"), JSON.stringify(LEGACY_BAKERY_KEYS));
  };
  const named = (lines: string[]) => lines.filter((l) => l.includes("still names"));
  await older();
  const copy = `${home}-copy`;
  await cp(home, copy, { recursive: true });
  try {
    const before = await snapshot();
    const dry: string[] = [];
    await install({ ...fake, home, herdr: fakeHerdr().run, dryRun: true, log: (l) => dry.push(l) });
    expect(await snapshot()).toEqual(before);
    const real: string[] = [];
    await install({ ...fake, home: copy, herdr: fakeHerdr().run, log: (l) => real.push(l) });
    expect(named(dry)).toEqual(named(real));
    expect(
      named(dry).some((l) => l.includes("layouts/bakery.json") || l.includes("mine.json")),
    ).toBe(false);
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
});

test("a retired mod linked into the home loses its link, never what it links to", async () => {
  await freshHome();
  const target = join(home, "..", `${home.split("/").pop()}-checkout`);
  await mkdir(target);
  try {
    await writeFile(join(target, "main.js"), "// a checkout\n");
    await mkdir(join(home, "mods"), { recursive: true });
    await symlink(target, join(home, "mods", "bakery"));
    const lines: string[] = [];
    await install({ ...fake, home, herdr: fakeHerdr().run, log: (l) => lines.push(l) });
    expect(lines).toContain(RETIRED_LINE("bakery"));
    expect(await lstat(join(home, "mods", "bakery")).catch(() => null)).toBe(null);
    expect(await readFile(join(target, "main.js"), "utf8")).toBe("// a checkout\n");
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});
