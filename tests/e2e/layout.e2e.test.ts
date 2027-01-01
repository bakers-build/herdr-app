// The tree layout in a real Herdr window of its own, with real keys and presses (xdotool, X11): the
// stubbed tests see neither where the keyboard goes nor how wide a block is drawn. The window has a
// copy of the mod that shares where some parts lie, as every pointer move reports them. Runs only
// from tests/e2e/run.ts, against its server, where xdotool is installed.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { beforeHeader21 } from "../fixtures/before-header-layout";
import { olderLayout } from "../fixtures/older-layout";
import {
  activeChild,
  type Box,
  cutOff,
  herdrCli,
  isHidden,
  readShared,
  statusErrors,
  tempRoot,
  terminalsIn,
  waitFor,
  xdotool,
} from "./herdr";
import {
  CHECKOUT,
  type HerdrWindow,
  identifierOf,
  openTickets,
  runningThreads,
  startTerminal,
  startWindow,
} from "./session";

const ON = Boolean(process.env.BAKERS_E2E_HOME) && Boolean(Bun.which("xdotool"));
const ROOT = join(import.meta.dir, "../..");
const PROBE = "layout-probe";
/** Within the screen xvfb-run gives, 1280 x 1024: the pointer reaches every part. */
const SIZE = { width: 1240, height: 900 };

/** Shares a part's box under the pointer's place: parts of one place belong together. Each block is
 *  a copy of the mod, so each part has a key of its own. */
const PROBE_JS = `import { setShared } from "herdr";
export { setShared };
export const probe = (name) => (e) =>
  setShared("${PROBE}/" + name, {
    at: Math.round(e.position.x) + "/" + Math.round(e.position.y),
    x: e.position.x - e.local_position.x,
    width: e.bounds.width,
    y: e.position.y - e.local_position.y,
    height: e.bounds.height,
  });
`;

type Place = Box & { y: number; height: number };

/** Code that shares an element's box; `name` is a JS expression. */
const at = (name: string) => `.on_window_mouse_move(probe(${name}))`;

/** What the copy's files get: [the text, which occurs once, what follows it]. */
const PATCHES: Record<string, [string, string][]> = {
  "ticket/view/follower.js": [[".id(id)", at("id")]],
  "project/view/context.js": [
    ['.id("project-panel")', at('"project-panel"')],
    [
      'button("project-more", "...", () => openMenu(moreItems(uuid)), { ...small, px: 0 })',
      at('"project-more"'),
    ],
  ],
  // the row says in its name which button it has
  "runner/view/spaces.js": [
    [".id(`space-${r.runner}`)", at('"space-" + r.label + (there ? "-show" : "-open")')],
  ],
  "shell/view/head.js": [['.id("head")', at('"head"')]],
  "shell/view/left.js": [[".id(`${props()?.kind}-tabs`)", at("props()?.kind + '-left'")]],
  "shell/view/side.js": [
    ['.id("side-tabs")', at('"side"')],
    [`.id(\`side-tab-\${id}\`)`, at('"side/" + id')],
  ],
  "shell/view/tabs.js": [
    [`.id(\`object-\${o.kind}-\${o.id}\`)`, at('"tab-" + o.id')],
    [".id(`panel-${id}`)", at('"panel-" + id')],
    [`.id(\`object-\${o.kind}-\${o.id}-close\`)`, at('"close-" + o.id')],
  ],
  "ui/components/menu.js": [[`.id(\`pick-\${it.key}\`)`, at('"pick-" + it.key')]],
  "ticket/view/document.js": [['.id("title")', at('"title"')]],
  "ui/form/inputs.js": [
    [".id(`field-${f.name}`)", at('"field-" + f.name')],
    ["state.set(f.name, input.value());", `setShared("${PROBE}-form", input.value());`],
  ],
  "ticket/view/comments.js": [[".id(`comment-${c.key}`)", at('"comment"')]],
  "ticket/view/tree.js": [
    [
      "this.folding = false;\n      cx.notify();",
      `setShared("${PROBE}-search", this.search.value());`,
    ],
    ['.id("tree")', at('"tree"')],
    [".id(id)", at("id")],
    [`.id(\`chip-\${kind}-remove\`)`, at('"chip-" + kind')],
    [".id(`fold-${r.uuid}`)", at("'fold-' + r.uuid")],
    ['.id("tree-search")', at('"tree/search"')],
    ['button("tree-new", "+", () => openForm("create"), small)', at('"tree/new"')],
    [
      `openMenu([{ label: "Refresh", action: ["ticket.refresh"] }]),\n              small,\n            )`,
      at('"tree/menu"'),
    ],
    [".child(div().text_color(t.muted).child(String(n.myRuns)))", at('"tree/my-runs"')],
    ["filterButtonAt(/** @type {any} */ (e.bounds));", ' probe("tree/filter")(e);'],
  ],
};

/** The checkout with the patched mod, from which the window is installed. */
function patchedTree(): string {
  const tree = mkdtempSync(join(tempRoot(), "layout-e2e-"));
  for (const dir of ["mods", "scripts", "types"])
    cpSync(join(ROOT, dir), join(tree, dir), { recursive: true });
  writeFileSync(join(tree, "mods/bakers/probe.js"), PROBE_JS);
  for (const [file, patches] of Object.entries(PATCHES)) {
    const path = join(tree, "mods/bakers", file);
    let code = readFileSync(path, "utf8");
    for (const [text, more] of patches) {
      const parts = code.split(text);
      if (parts.length !== 2) throw new Error(`${file}: expected ${text} exactly once`);
      code = parts.join(text + more);
    }
    const up = "../".repeat(file.split("/").length - 1);
    writeFileSync(path, `import { probe, setShared } from "${up}probe.js";\n${code}`);
  }
  return tree;
}

describe.skipIf(!ON)("the tree layout", () => {
  let tree = "";
  let win: HerdrWindow;
  let id = "";
  let tickets: string[] = [];
  let moves = 0;
  /** When this window, and with it its spaces, came. */
  let since = 0;
  const server = {
    url: process.env.BAKERS_E2E_URL ?? "",
    key: process.env.BAKERS_E2E_KEY ?? "",
    project: process.env.BAKERS_E2E_PROJECT ?? "",
    ticket: "",
    stop() {},
  };

  const cli = (...args: string[]) => herdrCli(win.bin, win.env, ...args);
  function run(command: string, args?: object) {
    const r = cli("do", command, ...(args ? [JSON.stringify(args)] : []));
    if (r.code !== 0) throw new Error(`herdr-app do ${command}: ${r.text}`);
    return r.json;
  }
  const until = (what: string, ok: () => boolean, ms = 10_000) =>
    waitFor(async () => (ok() ? true : null), ms, what, 100);
  const inFront = (child: string) =>
    until(`${child} in front`, () => activeChild(win.home, "center") === child);
  const overlays = (): string[] => cli("status").json?.overlays ?? [];

  /** Finds this test's window, puts it at 0,0 above the run's own one and gives it the keyboard. */
  async function fit(size = SIZE) {
    id = await waitFor(
      async () =>
        xdotool("search", "--onlyvisible", "--name", "Herdr")
          .split("\n")
          .filter((w) => xdotool("getwindowpid", w) !== process.env.BAKERS_E2E_PID)
          .pop() ?? null,
      20_000,
      "the window",
    );
    xdotool("windowmove", id, 0, 0, "windowsize", id, size.width, size.height, "windowraise", id);
    await until("the window's place", () => {
      const now = xdotool("getwindowgeometry", "--shell", id);
      return ["X=0", "Y=0", `WIDTH=${size.width}`].every((x) => now.split("\n").includes(x));
    });
    xdotool("windowfocus", id);
    await Bun.sleep(800); // the new size is drawn
  }

  const answers = () => cli("status").code === 0;
  /** Closes the window; one started before its process has ended gives up. */
  async function close() {
    run("window.close");
    await until("the window to close", () => !answers(), 15_000);
    await Bun.sleep(1500);
  }
  async function start() {
    Bun.spawn([win.bin], { env: win.env, stdio: ["ignore", "ignore", "ignore"] });
    await until("the window to answer", answers, 30_000);
    since = Date.now();
    await fit();
  }

  /** Every shared box, as one pointer move finds them, once `wanted` are among them. No place is
   *  used twice: shared.json still holds the boxes of the places before. A window just started may
   *  miss a move, so another follows. */
  async function boxes(...wanted: string[]): Promise<Record<string, Place>> {
    let x = 0;
    let moved = 0;
    let seen = "";
    let since = 0;
    return waitFor(
      async () => {
        if (Date.now() - moved > 2000) {
          x = 400 + moves++;
          xdotool("mousemove", x, 500);
          moved = Date.now();
        }
        const now: Record<string, Place> = {};
        for (const [key, b] of Object.entries(readShared(win.home)) as [string, any][])
          if (key.startsWith(`${PROBE}/`) && b.at === `${x}/500`)
            now[key.slice(PROBE.length + 1)] = b;
        const text = JSON.stringify(now);
        if (text !== seen) {
          seen = text;
          since = Date.now();
        }
        const all = text !== "{}" && wanted.every((name) => now[name]);
        return all && Date.now() - since >= 600 ? now : null;
      },
      10_000,
      `the boxes ${wanted.join(", ")}`,
      100,
    );
  }
  /** The panel's share of the middle and the panel together. */
  async function share(middle: string) {
    await Bun.sleep(700); // a width follows what is in front within a tick
    const b = await boxes("side", middle);
    return b.side.width / (b.side.width + b[middle].width);
  }

  /** A program that writes every byte it gets to a file. `report` comes first. */
  const recorder = (name: string, report = "") => {
    const file = join(win.home, `${name}.typed`);
    return {
      argv: ["sh", "-c", `printf '${report}'; stty raw -echo; echo READY; exec cat > '${file}'`],
      typed: () => (existsSync(file) ? readFileSync(file, "utf8") : ""),
      ready: async () => {
        await until(`${name} to listen`, () => existsSync(file));
        await Bun.sleep(500); // its pane has the keyboard
      },
    };
  };
  const type = (text: string) => xdotool("type", "--delay", 60, text);
  const click = (x: number, y: number) => xdotool("mousemove", x, y, "click", 1);

  /** Presses the middle of a part. */
  async function press(name: string) {
    const b = (await boxes(name))[name];
    click(Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2));
  }
  // Each test brings the window to where it begins, so that it also passes when it runs alone.
  /** The project's tickets are in the tree; nothing is pressed when they are. */
  const unfolded = async () => {
    const ours = () =>
      ((readShared(win.home)["bakers.unfolded"] ?? []) as string[]).includes(server.project);
    if (ours()) return;
    await press(`fold-${server.project}`);
    await until("the project to unfold", ours);
  };
  /** The window looks for tabs of older versions no more: it does so for 10 s in each space. */
  const lookedForOldTabs = () => Bun.sleep(Math.max(0, since + 12_000 - Date.now()));
  // Rows of the tree, not key commands: Herdr at times hands a mod none after a restart.
  const openTicket = async (ticket: string) => {
    await unfolded();
    await press(`row-${ticket}`);
    await inFront("detail-ticket");
  };
  const openProject = async () => {
    await unfolded();
    await press(`project-${server.project}`);
    await inFront("detail-project");
  };

  beforeAll(async () => {
    tree = patchedTree();
    tickets = [...(await openTickets(server)).keys()];
    win = await startWindow({ server, tree, log: () => {} });
    since = Date.now();
    await fit();
    await until("the tickets", () => Boolean(readShared(win.home)["bakers.myRuns"]), 60_000);
  }, 120_000);

  afterAll(async () => {
    if (win) {
      if (answers()) await close();
      await win.stop();
    }
    if (tree) rmSync(tree, { recursive: true, force: true });
  }, 40_000);

  test("the arrow unfolds a project's tickets and opens nothing", async () => {
    await press(`fold-${server.project}`);
    const rows = Object.keys(await boxes(...tickets.map((t) => `row-${t}`)));
    expect(rows.filter((r) => r.startsWith("row-"))).toHaveLength(tickets.length);
    expect(activeChild(win.home, "center")).toBe("main");
  }, 40_000);

  test("what is typed with a ticket in front never reaches the hidden shell", async () => {
    const shell = recorder("shell");
    run("tab.new", { name: "shell", argv: shell.argv });
    await shell.ready();
    type("ab");
    await until("the typed text", () => shell.typed() === "ab");
    await openTicket(tickets[0]);
    await Bun.sleep(700);
    type("12");
    await Bun.sleep(800);
    expect(shell.typed()).toBe("ab");

    // without the tree the ticket itself has to take the keyboard
    run("layout.hide", { id: "sidebar" });
    run("tab.new", { name: "between" });
    await inFront("main");
    run(`bakers.open:${tickets[1]}`);
    await inFront("detail-ticket");
    await Bun.sleep(700);
    type("34");
    await Bun.sleep(800);
    expect(shell.typed()).toBe("ab");
    run("layout.show", { id: "sidebar" });
  }, 60_000);

  test("after an overlay closed over a ticket nothing reaches the hidden shell", async () => {
    const shell = recorder("behind");
    run("tab.new", { name: "behind", argv: shell.argv });
    await shell.ready();
    await openTicket(tickets[0]);
    await Bun.sleep(700);
    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900); // it has the keyboard
    xdotool("key", "Escape");
    await until("the palette to close", () => !overlays().includes("bakers"));
    await Bun.sleep(500);
    type("12");
    await Bun.sleep(800);
    expect(shell.typed()).toBe("");
  }, 40_000);

  /** Opens the palette and closes it by Esc, over what is in front. */
  async function palette() {
    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900); // it has the keyboard
    xdotool("key", "Escape");
    await until("the palette to close", () => !overlays().includes("bakers"));
    await Bun.sleep(700);
  }

  test("the tree hears the keys after Esc closed the palette, and a run's terminal keeps its own", async () => {
    await openProject();
    await Bun.sleep(700);
    await palette();
    xdotool("key", "Down"); // its first ticket
    await inFront("detail-ticket");

    const agent = recorder("typed-over");
    const labels = { "bakers.ticket": tickets[0], "bakers.run": "8" };
    const terminal = startTerminal(win, labels, agent.argv);
    await openTicket(tickets[0]);
    await until("the run's terminal", () => terminalsIn(win.home, "run-stack").includes(terminal));
    await agent.ready();
    click((await boxes("side")).side.x + 100, 600);
    type("ab");
    await until("the typed text", () => agent.typed() === "ab");
    await palette();
    type("cd");
    await until("the text typed after it", () => agent.typed() === "abcd");
    run("terminal.kill", { terminal });
  }, 60_000);

  test("an edit form hears the keys after an overlay only when it had them before", async () => {
    const typed = () => readShared(win.home)[`${PROBE}-form`] as string | undefined;
    await openTicket(tickets[0]);
    // it cannot be edited before it is read in full
    await until("the ticket", () => {
      const read = readShared(win.home)["bakers.panelTicket"] as { id: string } | undefined;
      return read?.id === tickets[0];
    });
    await press("title");
    await Bun.sleep(700);
    type("a");
    await until("the letter in the title", () => Boolean(typed()));
    const before = typed() ?? "";
    await palette();
    type("b");
    await until("the letter after it", () => typed() === `${before}b`);

    await press(`row-${tickets[0]}`); // the form stays open, the tree has the keyboard
    await Bun.sleep(700);
    await palette();
    xdotool("key", "Up");
    const selected = () => readShared(win.home)["bakers.selected"];
    await until(
      "the row above",
      () => activeChild(win.home, "center") === "detail-project" || selected() !== tickets[0],
    );
    expect(typed()).toBe(`${before}b`);
  }, 60_000);

  /** Opens the edit form of the first ticket, which cannot be edited before it is read in full. */
  async function editFirst() {
    await openTicket(tickets[0]);
    await until("the ticket", () => {
      const read = readShared(win.home)["bakers.panelTicket"] as { id: string } | undefined;
      return read?.id === tickets[0];
    });
    if (!(await boxes("ticket-panel"))["field-title"]) await press("title");
    await Bun.sleep(700);
  }

  test("a press into a field of the edit form lets one type there; after Esc the tree hears the keys", async () => {
    const typed = () => readShared(win.home)[`${PROBE}-form`] as string | undefined;
    await editFirst();
    await press("field-description");
    await Bun.sleep(400);
    type("zq");
    await until("the letters in the description", () => Boolean(typed()?.includes("zq")));
    const title = (await boxes("field-title"))["field-title"];
    click(Math.round(title.x + 3), Math.round(title.y + 3)); // its edge, beside the text
    await Bun.sleep(400);
    type("xj");
    await until("the letters in the title", () => Boolean(typed()?.includes("xj")));
    expect(typed()).not.toContain("zq");
    xdotool("key", "Escape");
    await Bun.sleep(700);
    xdotool("key", "Up");
    const selected = () => readShared(win.home)["bakers.selected"];
    await until(
      "the row above",
      () => activeChild(win.home, "center") === "detail-project" || selected() !== tickets[0],
    );
  }, 60_000);

  test("without the sidebar an edit form that lost the keyboard hears nothing after an overlay", async () => {
    const typed = () => readShared(win.home)[`${PROBE}-form`] as string | undefined;
    await editFirst();
    type("a");
    await until("the letter in the title", () => Boolean(typed()));
    run("layout.hide", { id: "sidebar" });
    await Bun.sleep(1000);
    await press("side/properties");
    const side = (await boxes("side")).side;
    // the padding beside the properties: a row would open its picker
    click(Math.round(side.x + 5), Math.round(side.y + side.height + 300));
    await Bun.sleep(700);
    const before = typed();
    await palette();
    type("k");
    await Bun.sleep(700);
    expect(typed()).toBe(before);
    run("layout.show", { id: "sidebar" });
    await Bun.sleep(700);
    await press("field-title");
    await Bun.sleep(400);
    xdotool("key", "Escape"); // leaves no form open
    await Bun.sleep(700);
  }, 60_000);

  test("a terminal opened over the filter keeps the keyboard after Esc", async () => {
    await openTicket(tickets[0]);
    await Bun.sleep(700);
    for (const name of ["over-ticket", "over-terminal"]) {
      if (name === "over-terminal") {
        run("bakers.tickets"); // the terminals stay in front
        await Bun.sleep(700);
      }
      xdotool("key", "f");
      await until("the dropdown", () => overlays().includes("bakers"));
      await Bun.sleep(900);
      const shell = recorder(name);
      run("tab.new", { name, argv: shell.argv });
      await inFront("main");
      await shell.ready();
      if (overlays().includes("bakers")) xdotool("key", "Escape");
      await until("the dropdown to close", () => !overlays().includes("bakers"));
      await Bun.sleep(900);
      const had = shell.typed();
      type("n");
      await until("the letter in the terminal", () => shell.typed() === `${had}n`);
      expect(overlays()).not.toContain("bakers");
    }
  }, 60_000);

  // The dropdown takes the keyboard once more 600 ms after it opened. Herdr leaves it there while it is
  // open, whenever the tab came; closed by Esc it leaves it to the tab.
  test("a tab opened right after the filter keeps the keyboard", async () => {
    await openTicket(tickets[0]);
    await Bun.sleep(700);
    const shell = recorder("right-after");
    xdotool("key", "f");
    await Bun.sleep(150);
    run("tab.new", { name: "right-after", argv: shell.argv });
    await until("the dropdown", () => overlays().includes("bakers"));
    await inFront("main");
    await shell.ready();
    await Bun.sleep(1000); // past the late claim
    if (overlays().includes("bakers")) xdotool("key", "Escape");
    await until("the dropdown to close", () => !overlays().includes("bakers"));
    await Bun.sleep(900);
    const had = shell.typed();
    type("n");
    await until("the letter in the terminal", () => shell.typed() === `${had}n`);
    expect(activeChild(win.home, "center")).toBe("main");
  }, 40_000);

  test("the filter opened by its key stands below its button, wherever the mouse pressed last", async () => {
    for (const zoom of ["app.zoom_reset", "app.zoom_in"]) {
      run(zoom);
      await Bun.sleep(700);
      await openProject(); // a press in the tree's rows
      const button = (await boxes("tree/filter"))["tree/filter"];
      xdotool("key", "f");
      await until("the dropdown", () => overlays().includes("bakers"));
      await Bun.sleep(900);
      const row = (await boxes("pick-state"))["pick-state"];
      xdotool("key", "Escape");
      await until("the dropdown to close", () => !overlays().includes("bakers"));
      expect(row.x - button.x).toBeGreaterThanOrEqual(0);
      expect(row.x - button.x).toBeLessThan(20);
      expect(row.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(row.y).toBeLessThan(button.y + button.height + 24);
    }
    run("app.zoom_reset");
    await Bun.sleep(700);
  }, 40_000);

  test("without the mouse: the filter opens, takes a project and is cleared, and the tree goes on", async () => {
    const project = () => (readShared(win.home)["bakers.filter"] as any)?.project ?? null;
    const dropdown = async (open: () => void) => {
      open();
      await until("the dropdown", () => overlays().includes("bakers"));
      await Bun.sleep(900); // it has the keyboard
    };
    const closed = () => until("the dropdown to close", () => !overlays().includes("bakers"));
    await openProject();
    await Bun.sleep(700);
    await dropdown(() => xdotool("key", "f"));
    xdotool("key", "Up"); // the last kind, Project
    xdotool("key", "Return");
    await Bun.sleep(500);
    xdotool("key", "Return"); // its first value
    await until("the project", () => project() !== null);
    await closed();
    await Bun.sleep(700);
    await dropdown(() => xdotool("key", "f"));
    xdotool("key", "Up"); // Clear
    xdotool("key", "Return");
    await until("the filter to go", () => project() === null);
    await closed();
    await Bun.sleep(700);
    xdotool("key", "Down"); // its first ticket
    await inFront("detail-ticket");

    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900);
    type("filter proj");
    await Bun.sleep(500);
    xdotool("key", "Return");
    await Bun.sleep(1200); // the palette has gone, the dropdown has the keyboard
    xdotool("key", "Up");
    xdotool("key", "Return");
    await Bun.sleep(500);
    xdotool("key", "Return");
    await until("the project, by the palette", () => project() !== null);
    await closed();
    await Bun.sleep(700);
    await press("chip-project");
    await until("the filter to go", () => project() === null);

    // over Herdr's terminals the tree goes on too, and the shell hears nothing
    const shell = recorder("filtering");
    run("tab.new", { name: "filtering", argv: shell.argv });
    await inFront("main");
    await shell.ready();
    run("bakers.tickets");
    await Bun.sleep(700);
    await dropdown(() => xdotool("key", "f"));
    xdotool("key", "Escape");
    await closed();
    await Bun.sleep(700);
    await dropdown(() => xdotool("key", "f"));
    xdotool("key", "Escape");
    await closed();
    expect(shell.typed()).toBe("");
  }, 60_000);

  test("Files and Changes are in the bar only while a space's terminals are in front", async () => {
    const buttons = async (part: string) =>
      Object.keys(await boxes(part)).filter((n) => n.startsWith("panel-"));
    await openTicket(tickets[0]);
    expect(await buttons("ticket-panel")).toEqual([]);
    await openProject();
    expect(await buttons("head")).toEqual([]);
    run("tab.new", { name: "files" });
    await inFront("main");
    expect(await buttons("panel-files")).toEqual(["panel-files", "panel-changes"]);
  }, 40_000);

  test("an arrow key in the search opens a row and leaves the field the keyboard", async () => {
    await unfolded();
    const shell = recorder("searching");
    run("tab.new", { name: "searching", argv: shell.argv });
    await shell.ready();
    const searched = () => readShared(win.home)[`${PROBE}-search`];
    await press("tree/search");
    type("a");
    await until("the search", () => searched() === "a");
    xdotool("key", "Down");
    await until("a row to open", () => activeChild(win.home, "center") !== "main");
    await Bun.sleep(700);
    type("n");
    await until("the letter in the field", () => searched() === "an");
    expect(overlays()).not.toContain("bakers");
    expect(shell.typed()).toBe("");
    xdotool("key", "Escape");
    await boxes(...tickets.map((t) => `row-${t}`)); // the tree as before the search
  }, 40_000);

  test("Right and Left fold the project an arrow reached in the search, and that stays after Esc", async () => {
    const searched = () => readShared(win.home)[`${PROBE}-search`];
    const ours = () =>
      ((readShared(win.home)["bakers.unfolded"] ?? []) as string[]).includes(server.project);
    await openProject();
    if (ours()) await press(`fold-${server.project}`);
    await until("the project to fold", () => !ours());
    await press("tree/search");
    const word = tickets[0].split("-")[0].toLowerCase(); // in every ticket's identifier
    type(word);
    await until("the search", () => searched() === word);
    xdotool("key", "Down"); // the only row, the project
    await Bun.sleep(300); // until the tree is drawn anew, Right is still the field's own
    xdotool("key", "Right");
    await until("the project to unfold", ours);
    xdotool("key", "Left");
    await until("the project to fold again", () => !ours());
    xdotool("key", "Right");
    await until("the project to unfold again", ours);
    // one press is one step: from a ticket to its project, which stays unfolded
    xdotool("key", "Down");
    await inFront("detail-ticket");
    xdotool("key", "Left");
    await inFront("detail-project");
    await Bun.sleep(500);
    expect(ours()).toBe(true);
    // a letter still goes into the field; then Left moves the caret there, and folds nothing
    type("x");
    await until("the letter in the field", () => searched() === `${word}x`);
    xdotool("key", "Left");
    type("y");
    await until("the letter before the other", () => searched() === `${word}yx`);
    expect(ours()).toBe(true);
    xdotool("key", "Escape");
    await boxes(...tickets.map((t) => `row-${t}`));
    expect(ours()).toBe(true);
  }, 40_000);

  test("a press in or beside a comment, over the agents, leaves the ticket in front", async () => {
    const shell = recorder("beneath");
    run("tab.new", { name: "beneath", argv: shell.argv });
    await shell.ready();
    await openTicket(await identifierOf(server, process.env.BAKERS_E2E_TICKET ?? ""));
    await press("side/comments");
    await press("comment");
    await until("the comment", () => overlays().includes("bakers"));
    await Bun.sleep(700);
    click(262, 646); // the comment's left edge, 248, lies over the sidebar, 280 wide
    await Bun.sleep(800);
    expect(activeChild(win.home, "center")).toBe("detail-ticket");
    expect(overlays()).toContain("bakers");
    click(100, 646); // beside it: closes the comment
    await until("the comment to close", () => !overlays().includes("bakers"));
    await Bun.sleep(800);
    expect(activeChild(win.home, "center")).toBe("detail-ticket");
    type("12");
    await Bun.sleep(800);
    expect(shell.typed()).toBe("");
    await press("side/run");
  }, 60_000);

  test("a new tab with a ticket in front comes to the front with the keyboard", async () => {
    await openTicket(tickets[0]);
    const shell = recorder("new-tab");
    run("tab.new", { name: "new", argv: shell.argv });
    await inFront("main");
    await shell.ready();
    type("cd");
    await until("the typed text", () => shell.typed() === "cd");
  }, 40_000);

  test("a filter set in the dropdown shows as a chip, and its × brings the other tickets back", async () => {
    await unfolded();
    const states = await openTickets(server);
    const state = states.get(tickets[0]) ?? "";
    const rows = (b: Record<string, Place>) =>
      Object.keys(b)
        .filter((r) => r.startsWith("row-"))
        .map((r) => r.slice(4))
        .sort();
    const all = rows(await boxes(`row-${tickets[0]}`));
    const left = all.filter((t) => states.get(t) === state);
    expect(left.length).toBeLessThan(all.length);
    await press("tree/filter");
    await until("the dropdown", () => overlays().includes("bakers"));
    await press("pick-state");
    await press(`pick-${state}`);
    await until("the dropdown to close", () => !overlays().includes("bakers"));
    expect(rows(await boxes("chip-state"))).toEqual(left);
    await press("chip-state");
    const after = await boxes(...all.map((t) => `row-${t}`));
    expect(rows(after)).toEqual(all);
    expect(Object.keys(after)).not.toContain("chip-state");
  }, 60_000);

  test("each opened ticket has a tab with its own run's terminal; closing it ends no run", async () => {
    const shell = recorder("under");
    run("tab.new", { name: "under", argv: shell.argv });
    await shell.ready();
    const runs = [0, 1].map((i) => {
      const agent = recorder(`run-${i}`);
      const labels = { "bakers.ticket": tickets[i], "bakers.run": String(20 + i) };
      return { agent, terminal: startTerminal(win, labels, agent.argv) };
    });
    const showsRun = (i: number) =>
      until(
        `run ${i}'s terminal`,
        () =>
          activeChild(win.home, "center") === "detail-ticket" &&
          activeChild(win.home, "panel-body") === "run" &&
          terminalsIn(win.home, "run-stack").join() === runs[i].terminal,
      );
    const tabs = async () =>
      Object.keys(await boxes("tree"))
        .filter((n) => n.startsWith("tab-"))
        .map((n) => n.slice(4));
    const [one, two] = tickets;
    await openTicket(one);
    await showsRun(0);
    await openTicket(two);
    await showsRun(1);
    await press(`tab-${one}`);
    await showsRun(0);
    await press(`tab-${two}`);
    await showsRun(1);
    expect(await tabs()).toEqual(expect.arrayContaining([one, two]));

    await close();
    await start(); // the tabs are there again, and the ticket in front, not a shell with the keyboard
    await Bun.sleep(1500);
    type("34");
    await Bun.sleep(800);
    expect(shell.typed() + runs.map((r) => r.agent.typed()).join("")).toBe("");
    expect(await tabs()).toEqual(expect.arrayContaining([one, two]));
    await Bun.sleep(1000);
    await showsRun(1);
    await press(`tab-${one}`);
    await showsRun(0);

    // Every tab but those two goes, then these; the terminals come, and nothing got a key.
    for (const id of await tabs()) if (id !== one && id !== two) await press(`close-${id}`);
    await press(`close-${one}`);
    await showsRun(1);
    type("12");
    await Bun.sleep(800);
    await press(`close-${two}`);
    await inFront("main");
    expect(await tabs()).toEqual([]);
    const live = JSON.stringify(herdrCli(win.core, win.env, "ls", "--json").json ?? "");
    for (const r of runs) {
      expect(live).toContain(`"${r.terminal}"`);
      expect(r.agent.typed()).toBe("");
    }
    expect(shell.typed()).toBe("");
    for (const r of runs) run("terminal.kill", { terminal: r.terminal });
  }, 120_000);

  // Herdr reports no change for the agent whose pane had the keyboard last.
  test("a press on the agent that had the keyboard last brings the terminals", async () => {
    const agent = recorder("agent", "\\033]7501;state=idle:app=claude\\007");
    run("tab.new", { name: "agent", argv: agent.argv });
    await inFront("main");
    await agent.ready();
    await openTicket(tickets[0]);
    await Bun.sleep(1500); // the agent's row is drawn, the keyboard taken
    click(100, 646); // the first row below "Agents"
    await inFront("main");
    type("ef");
    await until("the typed text", () => agent.typed() === "ef");

    // past the palette, which closes on the press
    await openTicket(tickets[0]);
    await Bun.sleep(1500);
    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900);
    click(100, 646);
    await inFront("main");
    expect(overlays()).not.toContain("bakers");
  }, 60_000);

  test("a ticket opens half and half, a project with a narrower panel; dragged widths stay", async () => {
    await openTicket(tickets[0]);
    const half = await share("ticket-panel");
    expect(half).toBeGreaterThan(0.48);
    expect(half).toBeLessThan(0.52);
    await openProject();
    const project = await share("project-left");
    expect(project).toBeLessThan(0.45);

    await openTicket(tickets[0]);
    await Bun.sleep(2200); // a width is taken for the user's once its command has landed
    const from = Math.round((await boxes("side")).side.x);
    xdotool("mousemove", from, 500, "mousedown", 1);
    for (const x of [from + 20, from + 60, from + 100]) {
      xdotool("mousemove", x, 500);
      await Bun.sleep(120);
    }
    xdotool("mouseup", 1);
    await Bun.sleep(1500);
    const dragged = await share("ticket-panel");
    expect(dragged).toBeLessThan(half - 0.05);

    await openProject();
    expect(await share("project-left")).toBeCloseTo(project, 2);
    await openTicket(tickets[1]);
    expect(await share("ticket-panel")).toBeCloseTo(dragged, 2);

    await close();
    await start();
    await openTicket(tickets[0]);
    expect(await share("ticket-panel")).toBeCloseTo(dragged, 2);
    await openProject();
    expect(await share("project-left")).toBeCloseTo(project, 2);
  }, 90_000);

  test("the header spans both columns and keeps its height", async () => {
    const drag = async (x: number, from: number, to: number) => {
      xdotool("mousemove", x, from, "mousedown", 1);
      for (const y of [from + 10, (from + to) / 2, to]) {
        xdotool("mousemove", x, Math.round(y));
        await Bun.sleep(120);
      }
      xdotool("mouseup", 1);
      await Bun.sleep(500);
    };
    try {
      for (const size of [SIZE, { width: 1100, height: 700 }]) {
        await fit(size);
        await openTicket(tickets[0]);
        await Bun.sleep(700);
        const spans = async () => {
          const b = await boxes("head", "side", "ticket-left");
          expect(b.head.height).toBeCloseTo(71, 0);
          expect(b.head.x).toBeCloseTo(b["ticket-left"].x, 0);
          expect(Math.abs(b.head.x + b.head.width - b.side.x - b.side.width)).toBeLessThan(2);
          expect(Math.abs(b.head.y + b.head.height - b.side.y)).toBeLessThan(2);
          return b.head;
        };
        const head = await spans();
        const foot = Math.round(head.y + head.height);
        // Herdr obeys the command layout.resize all the same: only someone who types it gets there
        for (const at of [foot - 1, foot, foot + 1]) {
          await drag(Math.round(head.x + 200), at, foot + 90);
          await spans();
        }
      }
    } finally {
      await fit();
    }
  }, 90_000);

  test("the header is gone over the terminals, and a counter in a hidden tab goes on", async () => {
    const file = join(win.home, "counter");
    const count = () => Number(existsSync(file) ? readFileSync(file, "utf8") : 0);
    const loop = `i=0; while :; do i=$((i+1)); echo $i > '${file}'; sleep 0.1; done`;
    run("tab.new", { name: "counter", argv: ["sh", "-c", loop] });
    await until("the counter", () => count() > 0);
    await openTicket(tickets[0]);
    await until("the header", () => !isHidden(win.home, "detail-head"));
    await boxes("head");
    const before = count();
    await Bun.sleep(1000);
    expect(count()).toBeGreaterThan(before);
    await openProject();
    await boxes("head");

    run("tab.new", { name: "over" });
    await inFront("main");
    await until("the header to go", () => isHidden(win.home, "detail-head"));
    await Bun.sleep(500);
    expect(Object.keys(await boxes("tree"))).not.toContain("head");
    const later = count();
    await Bun.sleep(500);
    expect(count()).toBeGreaterThan(later);
  }, 60_000);

  test("the main thread's terminal stands in the project's middle; after its end the reason", async () => {
    const [thread] = await runningThreads(server);
    expect(thread).toBeString();
    const talk = recorder("thread");
    const terminal = startTerminal(win, { "bakers.thread": thread }, talk.argv);
    await openProject();
    await until("the thread's terminal", () =>
      terminalsIn(win.home, "thread-stack").includes(terminal),
    );
    expect(activeChild(win.home, "thread-stack")).toBe("thread-terminal");
    await talk.ready();
    click(560, 780); // into the terminal, below the overview
    type("gh");
    await until("the typed text", () => talk.typed() === "gh");
    run("terminal.kill", { terminal });
    await until("the block to go", () => terminalsIn(win.home, "thread-stack").length === 0);
    expect(activeChild(win.home, "thread-stack")).toBe("thread-main");
  }, 60_000);

  test("a run takes keys in its tab and in the overlay; Close leaves it live", async () => {
    const agent = recorder("run");
    const terminal = startTerminal(
      win,
      { "bakers.ticket": tickets[0], "bakers.run": "9" },
      agent.argv,
    );
    await openTicket(tickets[0]);
    await until("the run's terminal", () => terminalsIn(win.home, "run-stack").includes(terminal));
    await until("the run in front", () => activeChild(win.home, "panel-body") === "run"); // a tick later
    expect(activeChild(win.home, "panel-body")).toBe("run");
    await agent.ready();
    const side = (await boxes("side")).side;
    const right = side.x + side.width;
    click(side.x + 100, 600);
    type("ij");
    await until("the text typed in the tab", () => agent.typed() === "ij");

    // Another tab, or the side hidden, covers the terminal: the keyboard leaves it.
    await press("side/properties");
    await until("the properties", () => activeChild(win.home, "panel-body") === "side");
    await Bun.sleep(700);
    type("12");
    await Bun.sleep(800);
    expect(agent.typed()).toBe("ij");
    await press("side/run");
    await until("the run again", () => activeChild(win.home, "panel-body") === "run");
    await Bun.sleep(700);
    click(side.x + 100, 600);
    await Bun.sleep(300);
    run("bakers.panel");
    await until("the side to hide", () => isHidden(win.home, "panel"));
    await Bun.sleep(700);
    type("34");
    await Bun.sleep(800);
    expect(agent.typed()).toBe("ij");
    run("bakers.panel");
    await until("the side to show", () => !isHidden(win.home, "panel"));
    await Bun.sleep(700);

    click(right - 34, 92); // Large, at the right of the run's header
    await until("the overlay", () => overlays().includes("layout"));
    await Bun.sleep(1200);
    type("kl");
    await until("the text typed in the overlay", () => agent.typed() === "ijkl");
    click(Math.round(SIZE.width * 0.9) - 36, Math.round(SIZE.height * 0.1) + 20); // Close
    await until("the overlay to close", () => !overlays().includes("layout"));
    const live = JSON.stringify(herdrCli(win.core, win.env, "ls", "--json").json ?? "");
    expect(live).toContain(`"${terminal}"`);
    expect(terminalsIn(win.home, "run-stack")).toEqual([terminal]);
    run("terminal.kill", { terminal });
    await until("the earlier runs", () => activeChild(win.home, "panel-body") === "side");
    expect(statusErrors(cli("status").json)).toEqual([]);
  }, 60_000);

  test("nothing in the tree's head or the sidebar's tabs is cut off", async () => {
    await openTicket(tickets[0]);
    for (const width of [1440, 1100]) {
      await fit({ ...SIZE, width });
      const b = await boxes();
      for (const name of [
        "tree/search",
        "tree/new",
        "tree/menu",
        "tree/my-runs",
        "tree/filter",
        "side/run",
        "side/properties",
        "side/comments",
      ])
        expect(Object.keys(b)).toContain(name);
      expect(cutOff(b)).toEqual([]);
      expect(b["tree/search"].width).toBeGreaterThan(100);
    }
    await fit();
  }, 40_000);

  const spaceTabs = (): { id: string; name: string }[] =>
    (cli("ls").json?.spaces ?? []).flatMap((s: any) => s.tabs ?? []);

  test("a restart closes the tabs Tickets and Projects of older versions, not one with a terminal", async () => {
    await lookedForOldTabs();
    const shell = recorder("tickets");
    run("tab.new", { name: "Tickets", argv: shell.argv });
    await shell.ready();
    run("tab.new", { mod: "bakers", props: { view: "ticket.list" }, name: "Tickets" });
    run("tab.new", { mod: "bakers", props: { view: "project.list" }, name: "Projects" });
    const old = () =>
      spaceTabs()
        .map((t) => t.name)
        .filter((n) => n === "Tickets" || n === "Projects")
        .sort();
    await until("the old tabs", () => old().length === 3);
    await Bun.sleep(1500); // this window looks for them no more
    expect(old()).toEqual(["Projects", "Tickets", "Tickets"]);
    await close();
    await start();
    await until("the old tabs to close", () => old().join() === "Tickets", 15_000);
    await Bun.sleep(1500);
    expect(old()).toEqual(["Tickets"]);
    expect(statusErrors(cli("status").json)).toEqual([]);
  }, 60_000);

  test("Spaces... of a project makes the space of a runner's folder, shows it the next time and follows its end", async () => {
    const row = "space-claim-capacity-online"; // its folder is CHECKOUT (tests/contract/threads.php)
    const spaces = () => cli("ls").json.spaces.filter((s: any) => s.folder === CHECKOUT);
    const modal = async (button: string) => {
      await openProject();
      await Bun.sleep(700); // the panel takes its width, and the header with it
      await press("project-more");
      await press("pick-0");
      return (await boxes(`${row}-${button}`))[`${row}-${button}`];
    };
    /** The row's button: at its right end, in its last line. */
    const pressLast = (b: Place) =>
      click(Math.round(b.x + b.width - 20), Math.round(b.y + b.height - 22));

    // this computer is known by its machine_id, which the window reads after its start
    pressLast(await modal("open"));
    await inFront("main");
    await until("the space", () => spaces().length === 1);
    expect(overlays()).not.toContain("bakers");

    pressLast(await modal("show"));
    await inFront("main");
    expect(spaces()).toHaveLength(1);
    expect(overlays()).not.toContain("bakers");

    const closes = () => until("the modal to close", () => !overlays().includes("bakers"));
    await modal("show");
    xdotool("key", "Escape");
    await closes();

    // no press, no key: the open modal draws itself anew
    await modal("show");
    run("space.close", { id: spaces()[0].id, confirmed: true });
    const { x, y } = (await boxes(`${row}-open`))[`${row}-open`];
    click(Math.round(x + 60), Math.round(y - 30)); // the next space's terminal took the keyboard
    xdotool("key", "Escape");
    await closes();
  }, 60_000);

  test("Spaces... from the palette, on a ticket nothing has read, opens its worktree and gives it a tab", async () => {
    const ticket = "BB-142"; // an old run of it has the folder CHECKOUT (tests/contract/threads.php)
    const row = "space-claim-capacity-online-open";
    const spaces = () => cli("ls").json.spaces.filter((s: any) => s.folder === CHECKOUT);
    for (const { id } of spaces()) run("space.close", { id, confirmed: true });
    await openProject();
    await close();
    await start(); // forgets every ticket read
    await Bun.sleep(7000); // the tickets are listed
    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900); // it has the keyboard
    type(ticket);
    await Bun.sleep(1000);
    xdotool("key", "Right");
    await Bun.sleep(1500); // the palette reads it for itself
    type("spaces");
    await Bun.sleep(400);
    xdotool("key", "Return");
    const b = (await boxes(row))[row];
    click(Math.round(b.x + b.width - 20), Math.round(b.y + b.height - 22));
    await until("the space", () => spaces().length === 1);
    expect(spaces()[0].name).toBe(ticket);
    await inFront("main");
    expect(JSON.stringify(readShared(win.home)["bakers.openTabs"])).toContain(ticket);
    for (const { id } of spaces()) run("space.close", { id, confirmed: true });
  }, 90_000);

  test("the first space made after a start without any comes to the front", async () => {
    await openTicket(tickets[0]);
    for (const { id } of cli("ls").json.spaces) run("space.close", { id, confirmed: true });
    await until("the spaces to end", () => spaceTabs().length === 0);
    await close();
    await start();
    await Bun.sleep(7000); // longer than Herdr's own tabs take to come
    expect(activeChild(win.home, "center")).toBe("detail-ticket");
    const shell = recorder("first");
    run("space.new", { name: "first", folder: win.home });
    await inFront("main");
    run("tab.new", { name: "first", argv: shell.argv });
    await shell.ready();
    type("mn");
    await until("the typed text", () => shell.typed() === "mn");
  }, 60_000);

  /** Runs the installer as a person does. */
  function install() {
    const r = Bun.spawnSync(["bun", join(tree, "scripts/install.ts")], {
      env: win.env,
      stderr: "pipe",
    });
    if (r.exitCode !== 0) throw new Error(`install: ${r.stdout}${r.stderr}`);
  }
  /** All the installer writes, in one value. */
  function installed() {
    const h = createHash("sha256");
    for (const dir of ["mods", "layouts"])
      for (const e of readdirSync(join(win.home, dir), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => join(e.parentPath, e.name))
        .sort())
        h.update(e).update(readFileSync(e));
    return h.update(readFileSync(join(win.home, "keys.json"))).digest("hex");
  }

  test("an update from the layout without the header keeps the widths; a second one changes nothing", async () => {
    const file = (...path: string[]) => join(win.home, ...path);
    await close();
    writeFileSync(file("layouts", "bakers.json"), JSON.stringify(beforeHeader21));
    writeFileSync(
      file("layouts", ".state", "bakers.json"),
      JSON.stringify({
        nodes: { sidebar: { size: { px: 320 } }, "project-overview": { size: { weight: 9 } } },
      }),
    );
    const shared = readShared(win.home);
    shared["bakers.widths"] = { ticket: { weight: 1 } };
    writeFileSync(file("shared.json"), JSON.stringify(shared));
    install();
    await start();
    await openTicket(tickets[0]);
    expect(await share("ticket-left")).toBeCloseTo(1 / 3, 1);
    const b = await boxes("tree", "head");
    expect(b.tree.width).toBeCloseTo(320, 0);
    expect(b.head.height).toBeCloseTo(71, 0);
    expect(statusErrors(cli("status").json)).toEqual([]);

    await close();
    install();
    const before = installed();
    install();
    expect(installed()).toBe(before);
    await start();
    run("layout.resize", { id: "sidebar", px: 280 });
  }, 90_000);

  test("an update from the layout with the rail shows the tree and opens a ticket half and half; a second one changes nothing", async () => {
    const file = (...path: string[]) => join(win.home, ...path);
    await close();
    const main = JSON.parse(readFileSync(file("layouts", "main.json"), "utf8"));
    writeFileSync(file("layouts", "bakers.json"), JSON.stringify(olderLayout(main)));
    rmSync(file("layouts", ".state", "bakers.json"), { force: true });
    const shared = readShared(win.home);
    delete shared["bakers.widths"]; // the version before kept none
    writeFileSync(file("shared.json"), JSON.stringify(shared));
    await start();
    run("layout.hide", { id: "sidebar" });
    run("layout.show", { id: "panel" });
    run("layout.resize", { id: "panel", px: 300 });
    await until("the clicks saved", () => isHidden(win.home, "sidebar"));

    install(); // with Herdr open: it quits it and starts it again
    await until("the window to answer", answers, 30_000);
    await fit();
    expect(isHidden(win.home, "sidebar")).toBe(false);
    await openTicket(tickets[0]);
    expect(await share("ticket-panel")).toBeCloseTo(0.5, 1);
    expect((await boxes("tree")).tree.width).toBeCloseTo(280, 0);

    await close();
    install();
    const before = installed();
    install();
    expect(installed()).toBe(before);
    await start();
  }, 90_000);
});
