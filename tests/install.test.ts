import { afterEach, expect, test } from "bun:test";
import {
  chmod,
  mkdtemp,
  readFile,
  readdir,
  rm,
  mkdir,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeFooter, beforeFooter21 } from "./fixtures/before-footer-layout";
import { beforeHeader, beforeHeader21 } from "./fixtures/before-header-layout";
import { olderLayout } from "./fixtures/older-layout";
import "./harness";

const { bakersLayout, forgotten, mergeKeys, BAKERS_KEYS } = await import("../scripts/layout.js");
const { install, herdrApp, withTheme } = await import("../scripts/install");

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

let home = "";
afterEach(async () => {
  if (home) await rm(home, { recursive: true, force: true });
  home = "";
});

const main21 = JSON.parse(
  await readFile(new URL("./fixtures/herdr-main-0.1.21.json", import.meta.url), "utf8"),
);
const LAYOUTS: [string, any][] = [
  ["Herdr's main", main],
  ["Herdr 0.1.21's main", main21],
];
const view = (id: string, name: string) => ({
  id,
  type: "block",
  content: { mod: "bakers", props: { view: name } },
});

for (const [name, source] of LAYOUTS) {
  test(`your active runs stand in the node of Herdr's agents: ${name}`, () => {
    expect(find(bakersLayout(source), "agents")).toEqual({
      id: "agents",
      type: "block",
      size: { weight: 1 },
      min: 90,
      content: { mod: "bakers", props: { view: "ticket.active-runs" } },
    });
  });

  test(`the refresh stands beside Herdr's footer, in one row of its height: ${name}`, () => {
    const l = bakersLayout(source);
    const footer = find(source, "sidebar-footer");
    expect(find(l, "footer-row")).toEqual({
      id: "footer-row",
      type: "row",
      size: footer.size,
      resizable: false,
      children: [
        { ...footer, size: { weight: 1 } },
        { ...view("bakers-refresh", "ticket.refresh"), size: { px: 76 } },
      ],
    });
    const place = (root: any, id: string) =>
      parentOf(root, id).children.findIndex((c: any) => c.id === id);
    expect(parentOf(l, "footer-row").id).toBe(parentOf(source, "sidebar-footer").id);
    expect(place(l, "footer-row")).toBe(place(source, "sidebar-footer"));
  });

  test(`the tree replaces the content of spaces; the header stays: ${name}`, () => {
    const l = bakersLayout(source);
    expect(find(l, "spaces")).toEqual({
      ...find(source, "spaces"),
      size: { weight: 2 },
      content: { mod: "bakers", props: { view: "ticket.tree" } },
    });
    const sidebar = find(l, "sidebar");
    expect(sidebar.size).toEqual({ px: 280 });
    expect(sidebar.hidden ?? false).toBe(false);
    expect(l.children[0].id).toBe("sidebar");
    const ours = ["footer-row", "bakers-refresh"];
    expect(ids(sidebar).filter((id) => !ours.includes(id))).toEqual(ids(find(source, "sidebar")));
    for (const id of ["brand", "sidebar-top"]) expect(find(l, id)).toEqual(find(source, id));
  });

  test(`main sits untouched in center beside the two details: ${name}`, () => {
    const l = bakersLayout(source);
    const center = find(l, "center");
    expect({ ...center, children: center.children.map((c: any) => c.id) }).toEqual({
      id: "center",
      type: "stack",
      size: { weight: 2 },
      active: "main",
      children: ["main", "detail-project", "detail-ticket"],
    });
    expect(parentOf(l, "center").id).toBe("detail-body");
    expect(parentOf(l, "center").children.map((c: any) => c.id)).toEqual(["center", "panel"]);
    const pane = { ...find(source, "main").content.pane, radius: 8 };
    expect(find(l, "main")).toEqual({
      ...find(source, "main"),
      content: { ...find(source, "main").content, pane },
    });
    const tabs = (id: string, kind: string) => ({
      id,
      type: "block",
      size: { px: 36 },
      resizable: false,
      content: { mod: "bakers", props: { view: "shell.left", kind } },
    });
    expect(find(l, "detail-ticket")).toEqual({
      id: "detail-ticket",
      type: "column",
      resizable: false,
      children: [
        tabs("ticket-tabs", "ticket"),
        { ...view("ticket-body", "ticket.context"), size: { weight: 1 } },
      ],
    });
    expect(find(l, "detail-project")).toEqual({
      id: "detail-project",
      type: "column",
      resizable: false,
      children: [
        tabs("project-tabs", "project"),
        {
          id: "project-body",
          type: "stack",
          size: { weight: 1 },
          active: "thread-stack",
          children: [
            {
              id: "thread-stack",
              type: "stack",
              active: "thread-main",
              children: [view("thread-main", "thread.main")],
            },
            view("project-overview", "project.context"),
          ],
        },
      ],
    });
  });

  test(`one header of fixed height spans the middle and the panel, hidden at first: ${name}`, () => {
    const l = bakersLayout(source);
    const frame = find(l, "detail-frame");
    expect({ ...frame, children: frame.children.map((c: any) => c.id) }).toEqual({
      id: "detail-frame",
      type: "column",
      size: { weight: 1 },
      resizable: false, // on the block alone Herdr still let it grow
      children: ["detail-head", "detail-body"],
    });
    expect(parentOf(l, "detail-frame").id).toBe(parentOf(source, "main").id);
    expect(find(l, "detail-head")).toEqual({
      ...view("detail-head", "shell.head"),
      size: { px: 71 },
      hidden: true,
    });
    const { children, ...body } = find(l, "detail-body");
    // the line between both, which Herdr's own row draws in the original
    expect(body).toEqual({
      id: "detail-body",
      type: "row",
      size: { weight: 1 },
      divider: { width: 1, color: "border" },
    });
    expect(children.map((c: any) => c.id)).toEqual(["center", "panel"]);
  });

  test(`the panel: the tabs above Files, Changes, the side and the run; hidden at first: ${name}`, () => {
    const l = bakersLayout(source);
    const panel = find(l, "panel");
    expect(panel.children.map((c: any) => c.id)).toEqual(["side-tabs", "panel-body"]);
    expect(panel.padding).toBeUndefined(); // the tabs stand as high as the middle's
    expect(find(l, "side-tabs")).toEqual({
      ...view("side-tabs", "shell.side"),
      size: { px: 36 },
      resizable: false,
    });
    const body = find(l, "panel-body");
    expect(body.children.map((c: any) => c.id)).toEqual(["files", "changes", "side", "run"]);
    expect(find(l, "side")).toEqual(view("side", "shell.side-body"));
    expect(find(l, "run")).toEqual({ id: "run", type: "column", children: [RUN_HEADER] });
    for (const id of ["files", "changes"]) expect(find(l, id)).toEqual(find(source, id));
    expect(panel.size).toEqual({ px: 368 });
    expect(panel.min).toBe(280);
    expect("max" in panel).toBe(false);
    expect(panel.hidden).toBe(true);
  });

  test(`no node has the id bakers-rail, ticket or project, also from a layout that has them: ${name}`, () => {
    const l = bakersLayout(olderLayout(source));
    for (const id of ["bakers-rail", "ticket", "project", "bakers-sidebar"])
      expect(find(l, id)).toBeNull();
    expect(l).toEqual(bakersLayout(source));
  });

  test(`ids are unique, the source is left alone and applying it twice changes nothing: ${name}`, () => {
    const before = structuredClone(source);
    const l = bakersLayout(source);
    expect(source).toEqual(before);
    const all = ids(l);
    expect(new Set(all).size).toBe(all.length);
    expect(bakersLayout(l)).toEqual(l);
  });
}

// A clone of the bakers layout may be the source (--from).
test("a layout from before the header gets it too", () => {
  expect(bakersLayout(beforeHeader)).toEqual(bakersLayout(main));
  expect(bakersLayout(beforeHeader21)).toEqual(bakersLayout(main21));
});

test("a layout from before the refresh gets it too, and no click on it is forgotten", () => {
  for (const old of [beforeFooter, beforeFooter21]) {
    expect(find(old, "footer-row")).toBeNull();
    expect(forgotten(old)).toEqual([]);
  }
  expect(bakersLayout(beforeFooter)).toEqual(bakersLayout(main));
  expect(bakersLayout(beforeFooter21)).toEqual(bakersLayout(main21));
});

test("a layout without Herdr's footer gets no refresh", () => {
  const bare = structuredClone(main);
  const list = parentOf(bare, "sidebar-footer");
  list.children = list.children.filter((c: any) => c.id !== "sidebar-footer");
  const l = bakersLayout(bare);
  for (const id of ["footer-row", "bakers-refresh"]) expect(find(l, id)).toBeNull();
});

const CHANGED = ["thread-stack", "project-overview", "detail-project", "detail-ticket"];

test("an update forgets the clicks on the blocks whose place changed, and no others", () => {
  for (const old of [beforeHeader, beforeHeader21]) expect(forgotten(old)).toEqual(CHANGED);
  expect(forgotten(olderLayout(main))).toEqual([
    "sidebar",
    "spaces",
    "agents",
    "main",
    "panel",
    "panel-body",
    "run",
    "run-stack",
    ...CHANGED,
  ]);
  expect(forgotten(bakersLayout(main))).toEqual([]);
  expect(forgotten(null)).toEqual([]);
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

const RUN_HEADER = {
  id: "run-header",
  type: "block",
  size: { px: 32 },
  resizable: false,
  content: { mod: "bakers", props: { view: "ticket.run" } },
};

test("a run column left in work-body by an older version moves into the panel's stack", () => {
  const old = structuredClone(main);
  find(old, "work-body").children.splice(1, 0, {
    id: "run",
    type: "column",
    size: { weight: 1 },
    children: [RUN_HEADER, { id: "run-terminal", type: "block", content: { terminal: "t7" } }],
  });
  expect(bakersLayout(old)).toEqual(bakersLayout(main));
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

test("cmd-shift-R refreshes, unless the developer bound it", () => {
  expect(mergeKeys({}).keys.global["cmd-shift-r"]).toBe("bakers.refresh");
  const { keys, conflicts } = mergeKeys({ global: { "cmd-shift-r": "pane.zoom" } });
  expect(keys.global["cmd-shift-r"]).toBe("pane.zoom");
  expect(conflicts).toEqual(["cmd-shift-r is pane.zoom, not bakers.refresh"]);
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
    home,
    herdr: fakeHerdr().run,
    dryRun: false,
    log: (l: string) => lines.push(l),
  });
  expect(lines[0]).toBe("installing bakers 0.0.0-dev");
  expect(lines.at(-1)).toEndWith("(bakers 0.0.0-dev)");
  expect(done.written).toContain(join(home, "layouts", "bakers.json"));
  const layout = JSON.parse(await readFile(join(home, "layouts", "bakers.json"), "utf8"));
  expect(find(layout, "center")).not.toBeNull();
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  expect(keys.global["cmd-shift-t"]).toBe("bakers.panel");
  expect(keys.global["cmd-shift-o"]).toBe("pane.split:right");
  expect(await readFile(join(home, "mods", "bakers", "main.js"), "utf8")).toContain(
    "export function registerAll",
  );
  expect(
    await readFile(join(home, "mods", "bakers", "shell", "view", "tabs.js"), "utf8"),
  ).toContain("bakers tab bar");
  const again = await install({ home, herdr: fakeHerdr().run, dryRun: false, log: () => {} });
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
    home,
    herdr: fakeHerdr().run,
    dryRun: true,
    log: (l) => lines.push(l),
  });
  expect(dry.written).toEqual([]);
  expect(lines).toContain("would remove mods/bakers/shell/view/sidebar.js");
  expect(await exists(join(mod, "shell", "view", "sidebar.js"))).toBe(true);

  await install({ home, herdr: fakeHerdr().run, log: () => {} });
  expect(await exists(join(mod, "shell", "view", "sidebar.js"))).toBe(false);
  expect(await exists(join(mod, "ticket", "controller"))).toBe(false);
  const repo = await files(fileURLToPath(new URL("../mods/bakers", import.meta.url)));
  const generated = ["gpui-kit.d.ts", "jsconfig.json", "ui/gpui-kit.d.ts"];
  expect(await files(mod)).toEqual([...new Set([...repo, ...generated])].sort());
});

// Herdr keeps what a person clicked (sizes, hidden, the shown child) apart from the layout file, in
// layouts/.state/<layout>.json, and it wins over the file.
const CLICKS = {
  nodes: {
    sidebar: { hidden: true },
    panel: { size: { px: 900 } },
    "panel-body": { active: "ticket" },
    other: { hidden: true },
  },
};

async function olderHome() {
  await freshHome();
  await writeFile(join(home, "layouts", "bakers.json"), JSON.stringify(olderLayout(main)));
  await mkdir(join(home, "layouts", ".state"));
  const clicks = join(home, "layouts", ".state", "bakers.json");
  await writeFile(clicks, JSON.stringify(CLICKS));
  return clicks;
}
const quiet = () => ({ home, herdr: fakeHerdr().run, log: () => {} });

test("an install over the old layout forgets its clicks on the moved blocks, and only those", async () => {
  const clicks = await olderHome();
  const { written } = await install(quiet());
  expect(written).toContain(clicks);
  expect(JSON.parse(await readFile(clicks, "utf8"))).toEqual({
    nodes: { other: { hidden: true } },
  });
});

test("a second install leaves the layout and the clicks byte for byte", async () => {
  const clicks = await olderHome();
  await install(quiet());
  const layout = join(home, "layouts", "bakers.json");
  const text = await readFile(layout, "utf8");
  const dragged = JSON.stringify({
    nodes: { sidebar: { hidden: true }, panel: { size: { px: 611 } } },
  });
  await writeFile(clicks, dragged);
  const { written } = await install(quiet());
  expect(written.filter((p: string) => !p.includes("/mods/"))).toEqual([]);
  expect(await readFile(layout, "utf8")).toBe(text);
  expect(await readFile(clicks, "utf8")).toBe(dragged);
});

test("an install over the layout without the header keeps the clicks on the sidebar and the panel", async () => {
  await freshHome();
  await writeFile(join(home, "layouts", "bakers.json"), JSON.stringify(beforeHeader));
  await mkdir(join(home, "layouts", ".state"));
  const clicks = join(home, "layouts", ".state", "bakers.json");
  const kept = {
    sidebar: { size: { px: 300 } },
    agents: { size: { weight: 3 } },
    panel: { size: { px: 611 } },
    center: { active: "detail-ticket" },
  };
  const nodes = {
    ...kept,
    "thread-stack": { size: { weight: 5 } },
    "project-overview": { hidden: true },
  };
  await writeFile(clicks, JSON.stringify({ nodes }));
  await install(quiet());
  expect(JSON.parse(await readFile(clicks, "utf8"))).toEqual({ nodes: kept });
  const now = await readFile(clicks, "utf8");
  const { written } = await install(quiet());
  expect(written.filter((p: string) => !p.includes("/mods/"))).toEqual([]);
  expect(await readFile(clicks, "utf8")).toBe(now);
});

test("an install over the layout with Herdr's agents keeps the height you gave that block", async () => {
  await freshHome();
  const layout = join(home, "layouts", "bakers.json");
  const before = bakersLayout(main21);
  const { content } = find(main21, "agents");
  Object.assign(find(before, "agents"), { content }); // as the version before wrote it
  await writeFile(layout, JSON.stringify(before));
  await mkdir(join(home, "layouts", ".state"));
  const clicks = join(home, "layouts", ".state", "bakers.json");
  const dragged = JSON.stringify({ nodes: { agents: { size: { weight: 2.5 } } } });
  await writeFile(clicks, dragged);
  await install(quiet());
  expect(find(JSON.parse(await readFile(layout, "utf8")), "agents").content).toEqual({
    mod: "bakers",
    props: { view: "ticket.active-runs" },
  });
  expect(await readFile(clicks, "utf8")).toBe(dragged);
  const { written } = await install(quiet());
  expect(written.filter((p: string) => !p.includes("/mods/"))).toEqual([]);
});

test("--dry-run names the clicks it would forget and writes nothing", async () => {
  const clicks = await olderHome();
  const lines: string[] = [];
  await install({ ...quiet(), dryRun: true, log: (l: string) => lines.push(l) });
  expect(lines).toContain("would forget the old layout's clicks on sidebar, panel, panel-body");
  expect(await readFile(clicks, "utf8")).toBe(JSON.stringify(CLICKS));
});

test("clicks Herdr wrote in another form, or none, do not stop the install", async () => {
  const clicks = await olderHome();
  for (const text of ["not json", "{}", '{"nodes":[]}']) {
    await writeFile(join(home, "layouts", "bakers.json"), JSON.stringify(olderLayout(main)));
    await writeFile(clicks, text);
    await install(quiet());
    expect(await readFile(clicks, "utf8")).toBe(text);
  }
  await writeFile(join(home, "layouts", "bakers.json"), JSON.stringify(olderLayout(main)));
  await rm(clicks);
  await install(quiet());
  expect(await exists(clicks)).toBe(false);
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
  await install({ home, herdr: run, pollMs: 1, platform: "darwin", log: (l) => lines.push(l) });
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
    install({ home, herdr: herdr.run, pollMs: 1, platform: "darwin", log: () => {} }),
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
  await install({ home, herdr: run, pollMs: 1, log: (l) => lines.push(l) });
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
    await expect(install({ home, herdr: fakeHerdr().run, log: () => {} })).rejects.toThrow(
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
  await install({ home, herdr: herdr.run, pollMs: 1, platform: "linux", log: () => {} });
  expect(herdr.calls[1]).toEqual({ args: ["do", "window.close"], detach: false });
});

test("a Herdr that does not quit stops the install before anything is written", async () => {
  await freshHome();
  const herdr = fakeHerdr(1000);
  await expect(
    install({ home, herdr: herdr.run, pollMs: 1, timeoutMs: 20, log: () => {} }),
  ).rejects.toThrow("Herdr did not quit; quit it and run again");
  expect(await exists(join(home, "mods"))).toBe(false);
  expect(await exists(join(home, "layouts", "bakers.json"))).toBe(false);
});

test("an install that cannot reach Herdr stops before anything is written", async () => {
  await freshHome();
  const out = "herdr-app: no Herdr window at x.sock: Operation not permitted (os error 1)";
  await expect(install({ home, herdr: fakeHerdr(0, out).run, log: () => {} })).rejects.toThrow(
    `cannot reach Herdr (${out}): run the installer outside a sandbox`,
  );
  expect(await exists(join(home, "mods"))).toBe(false);
  expect(await exists(join(home, "layouts", "bakers.json"))).toBe(false);
});

test("with Herdr not running the installer only asks for its status", async () => {
  await freshHome();
  const herdr = fakeHerdr(0);
  const lines: string[] = [];
  await install({ home, herdr: herdr.run, log: (l) => lines.push(l) });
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
  const dry = await install({ home, herdr: herdr.run, dryRun: true, log: (l) => lines.push(l) });
  expect(herdr.calls).toEqual([{ args: ["status"], detach: false }]);
  expect(dry.written).toEqual([]);
  expect(lines).toContain("would quit Herdr, install and start it again");
  expect(await exists(join(home, "mods"))).toBe(false);
});

// Herdr 0.1.21 ships main.json without a status bar: the bakers status (key commands, toast
// clicks, the window tasks) takes the 8 px spacer at the work column's foot.
test("on Herdr 0.1.21's layout without a status the bakers status takes the work column's foot", async () => {
  const main21 = JSON.parse(
    await readFile(new URL("./fixtures/herdr-main-0.1.21.json", import.meta.url), "utf8"),
  );
  expect(find(main21, "status")).toBeNull();
  const l = bakersLayout(main21);
  const row = find(l, "status-row");
  expect(row?.type).toBe("row");
  expect(row.size).toEqual({ px: 28 });
  expect(parentOf(l, "status-row").id).toBe("work");
  expect(find(l, "work-bottom")).toBeNull();
  expect(find(l, "bakers-status").content).toEqual({
    mod: "bakers",
    props: { view: "shell.status" },
  });
  // idempotent: a second pass adds no second status
  expect(ids(bakersLayout(l)).filter((i) => i === "bakers-status")).toHaveLength(1);
});

test("a layout with neither status nor work column gets the bakers status at the root's foot", () => {
  const l = bakersLayout({ id: "root", type: "column", children: [{ id: "main", type: "block" }] });
  expect(parentOf(l, "status-row").id).toBe("root");
  expect(find(l, "bakers-status")).not.toBeNull();
});

const PAIR = { light: "bakers-light", dark: "bakers-dark" };
const themesOf = (root: string | URL) => files(fileURLToPath(new URL(root, import.meta.url)));
const text = (...path: string[]) => readFile(join(home, ...path), "utf8");

test("settings.json names the bakers themes only where no theme is named", () => {
  const added = (before: string | null) => {
    const { text, why } = withTheme(before);
    expect(why).toBe("added");
    return JSON.parse(text ?? "");
  };
  expect(added(null)).toEqual({ theme: PAIR });
  expect(added('{"zoom":1.2}')).toEqual({ zoom: 1.2, theme: PAIR });
  expect(added('{"theme":null}')).toEqual({ theme: PAIR }); // Herdr reads null as none
  for (const theme of ['"moss"', '{"light":"paper","dark":"ink"}'])
    expect(withTheme(`{"theme":${theme}}`)).toEqual({ text: null, why: "kept" });
  for (const broken of ["{ not json", "", "[]", "null", "7"])
    expect(withTheme(broken)).toEqual({ text: null, why: "unreadable" });
});

test("install brings both themes and the fonts; a second install changes nothing", async () => {
  await freshHome();
  await install(quiet());
  const ours = await themesOf("../mods/bakers/themes");
  expect(ours).toEqual(["bakers-dark.json", "bakers-light.json"]);
  expect(await files(join(home, "themes"))).toEqual(ours);
  for (const name of ours)
    expect(await text("themes", name)).toBe(await text("mods", "bakers", "themes", name));
  const fonts = await files(join(home, "mods", "bakers", "fonts"));
  expect(fonts.filter((f) => f.endsWith(".ttf"))).toHaveLength(7);
  expect(JSON.parse(await text("settings.json"))).toEqual({ theme: PAIR });

  const before = await text("settings.json");
  const { written } = await install(quiet());
  expect(written.filter((p: string) => !p.includes("/mods/"))).toEqual([]);
  expect(await text("settings.json")).toBe(before);
});

// Herdr keeps a pick in the layout's state, over settings.json; a theme in the layout deletes it.
test("a theme picked in Herdr survives the update", async () => {
  await freshHome();
  await mkdir(join(home, "layouts", ".state"));
  const pick = JSON.stringify({ theme: { light: "paper", dark: "moss" } });
  await writeFile(join(home, "layouts", ".state", "bakers.json"), pick);
  await install(quiet());
  expect(await text("layouts", ".state", "bakers.json")).toBe(pick);
  expect(JSON.parse(await text("layouts", "bakers.json"))).not.toHaveProperty("theme");
});

test("a theme named in settings.json stays, and so do its other keys", async () => {
  await freshHome();
  const mine = '{ "zoom": 1.2, "theme": "moss" }';
  await writeFile(join(home, "settings.json"), mine);
  await install(quiet());
  expect(await text("settings.json")).toBe(mine);
});

test("a changed theme file of ours is replaced, another file in themes/ is kept", async () => {
  await freshHome();
  await mkdir(join(home, "themes"));
  await writeFile(join(home, "themes", "bakers-light.json"), "{}");
  await writeFile(join(home, "themes", "mine.json"), "{}");
  const { written } = await install(quiet());
  expect(written).toContain(join(home, "themes", "bakers-light.json"));
  expect(JSON.parse(await text("themes", "bakers-light.json")).background).toBe("#fffdf8");
  expect(await text("themes", "mine.json")).toBe("{}");
});

test("a settings.json that is no JSON is left alone and named", async () => {
  await freshHome();
  await writeFile(join(home, "settings.json"), "{ // mine\n}");
  const lines: string[] = [];
  await install({ ...quiet(), log: (l: string) => lines.push(l) });
  expect(lines).toContain("kept settings.json: not readable, the bakers theme is not set");
  expect(await text("settings.json")).toBe("{ // mine\n}");
  expect(await exists(join(home, "layouts", "bakers.json"))).toBe(true);
});

test("a settings.json that cannot be opened is left alone and named", async () => {
  await freshHome();
  await mkdir(join(home, "settings.json"));
  const lines: string[] = [];
  await install({ ...quiet(), log: (l: string) => lines.push(l) });
  expect(lines).toContain("kept settings.json: not readable, the bakers theme is not set");
});

// Settings kept in a dotfiles repository or by a system manager are read-only, often behind a link.
for (const linked of [false, true])
  test(`a read-only settings.json is left alone and named: ${linked ? "a link" : "a file"}`, async () => {
    await freshHome();
    const settings = join(home, "settings.json");
    const file = linked ? join(home, "managed.json") : settings;
    await writeFile(file, '{ "zoom": 1.2 }');
    await chmod(file, 0o444);
    if (linked) await symlink(file, settings);
    const kept = "kept settings.json: not writable, the bakers theme is not set";

    const lines: string[] = [];
    const { written } = await install({ ...quiet(), log: (l: string) => lines.push(l) });
    expect(lines).toContain(kept);
    expect(written).not.toContain(settings);
    expect(await text("settings.json")).toBe('{ "zoom": 1.2 }');
    expect(await exists(join(home, "layouts", "bakers.json"))).toBe(true);
    expect(await exists(join(home, "keys.json"))).toBe(true);

    lines.length = 0;
    await install({ ...quiet(), dryRun: true, log: (l: string) => lines.push(l) });
    expect(lines).toContain(kept);
    expect(lines).not.toContain(`would write ${settings}`);
  });

test("--dry-run without a Herdr home says to start Herdr first", async () => {
  await freshHome();
  const none = join(home, "none");
  await expect(install({ ...quiet(), home: none, dryRun: true })).rejects.toThrow(
    `no layouts/main.json in ${none}: start Herdr once first`,
  );
});

test("--dry-run names the themes and settings.json and writes nothing", async () => {
  await freshHome();
  const lines: string[] = [];
  await install({ ...quiet(), dryRun: true, log: (l: string) => lines.push(l) });
  for (const path of ["themes/bakers-light.json", "themes/bakers-dark.json", "settings.json"])
    expect(lines).toContain(`would write ${join(home, path)}`);
  expect(await files(home)).toEqual(["layouts/main.json"]);
});
