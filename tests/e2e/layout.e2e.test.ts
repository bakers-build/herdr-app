// The tree layout in a real Herdr window of its own, with real keys and presses (xdotool, X11): the
// stubbed tests see neither where the keyboard goes nor how wide a block is drawn. The window has a
// copy of the mod that shares where some parts lie, as every pointer move reports them. Runs only
// from tests/e2e/run.ts, against its server, where xdotool is installed.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { beforeHeader21 } from "../fixtures/before-header-layout";
import { olderLayout } from "../fixtures/older-layout";
import { E2E_SERVER } from "../server/bakers-server";
import { drushScript } from "../server/prepare";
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
import { PATCHES, PROBE } from "./patches";
import {
  CHECKOUT,
  type HerdrWindow,
  attributesOf,
  identifierOf,
  listedThreads,
  openTickets,
  startTerminal,
  startWindow,
} from "./session";

const ON = Boolean(process.env.BAKERS_E2E_HOME) && Boolean(Bun.which("xdotool"));
const ROOT = join(import.meta.dir, "../..");
/** Within the screen xvfb-run gives, 1280 x 1024: the pointer reaches every part. */
const SIZE = { width: 1240, height: 900 };

/** Shares a part's box under the pointer's place: parts of one place belong together. Each block is
 *  a copy of the mod, so each part has a key of its own. */
const PROBE_JS = `import { setShared } from "herdr";
export { setShared };
export const stripName = (id) => (id === "side-tabs" ? "side" : id.replace("-tabs", "-left"));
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
    // only what the patches name: a file may have a setShared of its own
    const names = ["probe", "setShared", "stripName"].filter((name) =>
      patches.some(([, more]) => more.includes(`${name}(`)),
    );
    writeFileSync(path, `import { ${names.join(", ")} } from "${up}probe.js";\n${code}`);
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
        if (!all) throw new Error(`there are ${Object.keys(now).sort().join(" ")}`);
        return Date.now() - since >= 600 ? now : null;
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
    const row = `row-${ticket}`;
    // a row further down may lie behind the active runs: the tree is scrolled until it does not
    await waitFor(
      async () => {
        const b = await boxes(row, "block-active-runs");
        if (b[row].y + b[row].height <= b["block-active-runs"].y) return true;
        xdotool("mousemove", 140, Math.round(b["block-active-runs"].y) - 60, "click", 5);
        await Bun.sleep(300);
        return null;
      },
      20_000,
      `${row} above the active runs`,
      50,
    );
    await press(row);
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

  test("Actions opens by mouse and by A, and Enter runs the chosen one", async () => {
    await openTicket(tickets[0]);
    await until("the ticket", () => {
      const read = readShared(win.home)["bakers.panelTicket"] as { id: string } | undefined;
      return read?.id === tickets[0];
    });
    const opens = async () => {
      await until("the menu", () => overlays().includes("bakers"));
      await Bun.sleep(900); // it has the keyboard
    };
    const closes = () => until("the overlay to close", () => !overlays().includes("bakers"));
    const button = (await boxes("actions")).actions;
    await press("actions");
    await opens();
    const last = Object.entries(await boxes("pick-0")).filter(([name]) => name.startsWith("pick-"));
    const right = Math.max(...last.map(([, b]) => b.x + b.width));
    expect(Math.abs(right - button.x - button.width)).toBeLessThan(10);
    xdotool("key", "Escape");
    await closes();

    const middle = (await boxes("ticket-panel"))["ticket-panel"];
    click(Math.round(middle.x + middle.width / 2), Math.round(middle.y + middle.height - 20));
    await Bun.sleep(300);
    type("a");
    await opens();
    await boxes("pick-0");
    xdotool("key", "Return"); // the first: Edit...
    await Bun.sleep(900);
    type("1"); // into Estimate; a part tells its box from its second drawing on
    await boxes("field-estimate");
    // Type's list opens below its field, as wide, and takes Down and Enter
    await press("type-select");
    const b = await boxes("type-select", "type-list");
    expect(b["type-list"].x).toBeCloseTo(b["type-select"].x, 0);
    expect(b["type-list"].width).toBeCloseTo(b["type-select"].width, 0);
    expect(b["type-list"].y).toBeGreaterThanOrEqual(b["type-select"].y + b["type-select"].height);
    xdotool("key", "Down");
    xdotool("key", "Return");
    await Bun.sleep(500);
    expect(Object.keys(await boxes("type-select"))).not.toContain("type-list");
    expect(overlays()).toContain("bakers");
    xdotool("key", "Escape");
    await closes();
  }, 60_000);

  /** How many overlays of the mod are open. */
  const open = () => overlays().filter((o) => o === "bakers").length;
  /** Opens one more overlay as a user does, and waits until it has the keyboard. */
  async function opens(how: () => unknown) {
    const n = open() + 1;
    await how();
    await until(`overlay ${n}`, () => open() === n);
    await Bun.sleep(900);
  }
  /** One Esc leaves so many of the mod's overlays, and what is in front stays there. */
  async function leaves(left: number) {
    const front = activeChild(win.home, "center");
    xdotool("key", "Escape");
    await until(`${left} overlays after Esc`, () => open() === left);
    await Bun.sleep(700);
    expect(open()).toBe(left);
    expect(activeChild(win.home, "center")).toBe(front);
  }

  // The overlays by route; those with a terminal have tests of their own.
  const ROUTES: [string, () => Promise<unknown>, () => unknown][] = [
    ["dialog, a form", () => openTicket(tickets[0]), () => run("bakers.new")],
    ["menu", () => openTicket(tickets[0]), () => run("bakers.menu")],
    ["ticket.filter", () => openTicket(tickets[0]), () => run("bakers.filter")],
    [
      "ticket.field-picker",
      async () => {
        await openTicket(tickets[0]);
        await press("side/properties");
      },
      () => press("add-labels"),
    ],
    [
      "ticket.comment",
      async () => {
        await openTicket(await identifierOf(server, process.env.BAKERS_E2E_TICKET ?? ""));
        await press("side/comments");
      },
      () => press("comment"),
    ],
    [
      "runner.spaces",
      async () => {
        await openProject();
      },
      async () => {
        run("bakers.actions");
        await until("the palette", () => open() === 1);
        await Bun.sleep(900);
        type("spaces");
        await Bun.sleep(400);
        xdotool("key", "Return"); // the dialog comes in place of the palette
        await boxes("spaces");
      },
    ],
    ["ticket.actions, cmd-K", () => openTicket(tickets[0]), () => run("bakers.actions")],
  ];
  test.each(ROUTES)(
    "Esc closes %s",
    async (_route, before, how) => {
      await before();
      await Bun.sleep(700);
      await opens(how);
      await leaves(0);
    },
    40_000,
  );

  test("Esc closes cmd-K one page deep only after it went back a page", async () => {
    await openTicket(tickets[0]);
    await opens(() => run("bakers.goto")); // the page of the tickets, over the first
    await leaves(1);
    await leaves(0);
  }, 40_000);

  test("Esc closes a form with a list open as a whole", async () => {
    await openTicket(tickets[0]);
    await opens(() => run("bakers.menu"));
    await boxes("pick-0");
    xdotool("key", "Return"); // Edit...
    await until("the form in place of the menu", () => open() === 1);
    await Bun.sleep(900);
    await press("type-select");
    await boxes("type-list");
    await leaves(0);
  }, 40_000);

  test("Esc closes a menu over a form first, then the form", async () => {
    await openTicket(tickets[0]);
    await opens(() => run("bakers.new"));
    await opens(() => run("bakers.menu"));
    await leaves(1);
    await leaves(0);
  }, 40_000);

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
    await dropdown(() => xdotool("key", "shift+f")); // the filters that are on
    xdotool("key", "Delete");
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
    await dropdown(() => xdotool("key", "shift+f")); // the filters that are on
    xdotool("key", "Delete");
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

  test("a pinned project and the switch that shows only these stay over a restart", async () => {
    const pins = () => readShared(win.home)["bakers.pins"] ?? [];
    const only = () => readShared(win.home)["bakers.pinnedOnly"] === true;
    /** Pin project or Unpin project, by the mouse in the project's Actions. */
    const pin = async () => {
      await openProject();
      run("bakers.menu");
      await until("the menu", () => overlays().includes("bakers"));
      await press("pick-2");
      await until("the menu to close", () => !overlays().includes("bakers"));
    };
    await pin();
    await until("the pin", () => (pins() as string[]).includes(server.project));
    await press("tree/pinned");
    await until("the switch", only);
    await close();
    await start();
    expect([pins(), only()]).toEqual([[server.project], true]);
    expect(Object.keys(await boxes("tree/pinned", `fold-${server.project}`))).toContain(
      `fold-${server.project}`,
    );
    await press("tree/pinned");
    await until("the switch to be off", () => !only());
    await pin();
    await until("no pin", () => (pins() as string[]).length === 0);
  }, 60_000);

  test("the estimate is typed in Properties: by keyboard it is saved, by mouse Esc drops it", async () => {
    const estimate = async () => (await attributesOf(server, tickets[0])).time_estimate || null;
    const before = await estimate();
    await openTicket(tickets[0]);
    await Bun.sleep(700); // a width follows what is in front within a tick
    await press("side/properties");
    await press("prop-time_logged"); // only read: the tab has the keyboard
    for (let i = 0; i < 7; i++) xdotool("key", "Down");
    const typed = async (text: string) => {
      xdotool("key", "ctrl+a");
      type(text);
      await Bun.sleep(300);
    };
    xdotool("key", "Return");
    await Bun.sleep(500);
    await typed("6h 30m");
    xdotool("key", "Return");
    await waitFor(async () => (await estimate()) === 23400 || null, 15_000, "the estimate");
    await Bun.sleep(1000);

    await press("value-time_estimate");
    await Bun.sleep(300);
    await typed("3h xe"); // X and E are keys of the ticket
    xdotool("key", "Escape");
    await Bun.sleep(1500);
    expect(overlays()).toEqual([]);
    expect(await estimate()).toBe(23400);
    // the tab has the keyboard again: the mark is still there, and Enter goes into the field
    xdotool("key", "Return");
    await Bun.sleep(500);
    await typed(before ? `${Math.round(before / 60)}m` : " ");
    xdotool("key", "Return");
    await waitFor(async () => (await estimate()) === before || null, 15_000, "the old estimate");
  }, 60_000);

  test("an estimate that is no time, left by a click on another ticket, is a message that names the first", async () => {
    await openTicket(tickets[1]);
    await openTicket(tickets[0]);
    await Bun.sleep(700);
    await press("side/properties");
    await press("value-time_estimate");
    await Bun.sleep(300);
    xdotool("key", "ctrl+a");
    type("abc");
    await Bun.sleep(300);
    await press(`row-${tickets[1]}`);
    const note = () => (readShared(win.home)["bakers.fieldNote"] as any) ?? {};
    await until("the message", () => note().told === true && overlays().includes("toast"));
    expect(note()).toMatchObject({ ticket: tickets[0], field: "time_estimate", error: true });
    expect(readShared(win.home)["bakers.selected"]).toBe(tickets[1]);
  }, 40_000);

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

  test("a press in or beside a comment, over the active runs, leaves the ticket in front", async () => {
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

  test("states chosen in the dropdown leave their tickets and its button's width; Clear all brings the others back", async () => {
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
    const plain = (await boxes("tree/filter"))["tree/filter"].width;
    await press("tree/filter");
    await until("the dropdown", () => overlays().includes("bakers"));
    await press("pick-state");
    await press(`pick-${state}`); // the list stays, for another one
    await Bun.sleep(500);
    expect(overlays()).toContain("bakers");
    xdotool("key", "Escape");
    await until("the dropdown to close", () => !overlays().includes("bakers"));
    await Bun.sleep(500);
    const set = await boxes("tree/filter");
    expect(rows(set)).toEqual(left);
    expect(set["tree/filter"].width).toBeCloseTo(plain, 0);
    await press("tree/active");
    await until("the filters that are on", () => overlays().includes("bakers"));
    await press("pick-clear");
    await until("their list to close", () => !overlays().includes("bakers"));
    await Bun.sleep(500);
    const after = await boxes(...all.map((t) => `row-${t}`));
    expect(rows(after)).toEqual(all);
    expect(after["tree/active"]).toBeUndefined();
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

  describe("your active runs", () => {
    /** The seed's runner of the user with two running tickets. */
    const RUNNER = "bakers-e2e-node";
    type Active = { number: string; uuid: string; ticket: string; started: number };
    const seed = (...args: string[]): Active[] =>
      drushScript(E2E_SERVER.name, "active-runs.php", args.join(" "), args[0])
        .split("\n")
        .filter((line) => /^\d+ \S+ \S+ \d+$/.test(line))
        .map((line) => {
          const [number, uuid, ticket, started] = line.split(" ");
          return { number, uuid, ticket, started: Number(started) };
        });
    const labels = (r: Active) => ({ "bakers.ticket": r.ticket, "bakers.run": r.number });
    const row = (r: Active) => `active-${r.uuid}`;
    /** The rows from the top down. */
    const rows = async () =>
      Object.entries(await boxes("tree"))
        .filter(([name]) => name.startsWith("active-"))
        .sort(([, a], [, b]) => a.y - b.y)
        .map(([name]) => name);
    const shows = (what: string, wanted: string[], ms = 15_000) =>
      waitFor(
        async () => {
          const now = (await rows()).join();
          if (now !== wanted.join()) throw new Error(`the rows are ${now}`);
          return true;
        },
        ms,
        what,
        200,
      );
    /** The runs of the seed, the newest first. */
    let seeded: Active[] = [];
    const left: { terminals: string[]; runs: string[] } = { terminals: [], runs: [] };
    const starts = (r: Active, argv: string[]) => {
      const terminal = startTerminal(win, labels(r), argv);
      left.terminals.push(terminal);
      return terminal;
    };

    beforeAll(async () => {
      seeded = seed("online", RUNNER).sort((a, b) => b.started - a.started);
      expect(seeded).toHaveLength(2);
      await close(); // a window that starts reads the runners, one that runs does so once a minute
      await start();
      await shows("the runs of the seed", seeded.map(row), 20_000);
    }, 60_000);

    afterEach(() => {
      for (const terminal of left.terminals.splice(0))
        cli("do", "terminal.kill", JSON.stringify({ terminal }));
      for (const uuid of left.runs.splice(0)) seed("drop", uuid);
    });
    afterAll(() => {
      seed("offline", RUNNER);
    });

    test("a click opens a run in the overlay, Esc closes it, and Enter opens it without the mouse", async () => {
      const agent = recorder("active");
      const terminal = starts(seeded[0], agent.argv);
      await openTicket(tickets.find((t) => t !== seeded[0].ticket) ?? "");
      await agent.ready();
      await press(row(seeded[0]));
      const shown = async () => {
        await until("the overlay", () => overlays().includes("layout"));
        await Bun.sleep(900);
        expect(overlays()).not.toContain("toast"); // Herdr tells a refused command there
        expect(activeChild(win.home, "center")).toBe("detail-ticket");
      };
      await shown();
      type("ab");
      await until("the text typed in the overlay", () => agent.typed() === "ab");
      xdotool("key", "Escape");
      await until("the overlay to close", () => !overlays().includes("layout"));
      await Bun.sleep(900);
      xdotool("key", "Down"); // the next one, which has no terminal
      xdotool("key", "Return");
      await Bun.sleep(900);
      expect(overlays()).not.toContain("layout");
      xdotool("key", "Up");
      xdotool("key", "Return");
      await shown();
      type("cd");
      await until("the text typed after Enter", () => agent.typed() === "abcd"); // no Esc, no arrow
      xdotool("key", "Escape");
      await until("the overlay to close", () => !overlays().includes("layout"));
      const live = JSON.stringify(herdrCli(win.core, win.env, "ls", "--json").json ?? "");
      expect(live).toContain(`"${terminal}"`);
      expect(statusErrors(cli("status").json)).toEqual([]);
    }, 60_000);

    test("a run without a terminal has its reason in the row and opens nothing", async () => {
      const agent = recorder("beside");
      starts(seeded[0], agent.argv);
      await agent.ready();
      await Bun.sleep(700);
      const b = await boxes(...seeded.map(row));
      expect(b[row(seeded[1])].height).toBeGreaterThan(b[row(seeded[0])].height + 8); // a line more
      await press(row(seeded[1]));
      await Bun.sleep(1200);
      expect(overlays()).not.toContain("layout");
    }, 40_000);

    test("a run that begins to wait comes to the top, without Refresh", async () => {
      const signal = join(win.home, "ask");
      const ask = `while [ ! -e '${signal}' ]; do sleep 0.2; done`;
      const report = (state: string) => `printf '\\033]7501;state=${state}:app=claude\\007'`;
      starts(seeded[1], [
        "sh",
        "-c",
        `${report("working")}; ${ask}; ${report("blocked")}; exec cat`,
      ]);
      await Bun.sleep(2000);
      expect(await rows()).toEqual(seeded.map(row));
      writeFileSync(signal, "");
      await shows("the waiting run on top", [...seeded].reverse().map(row), 5000);
    }, 40_000);

    test("a run that starts comes, and goes when it ends, without Refresh", async () => {
      const ticket = tickets.find((t) => !seeded.some((r) => r.ticket === t)) ?? "";
      const [fresh] = seed("start", RUNNER, ticket);
      left.runs.push(fresh.uuid);
      const terminal = starts(fresh, recorder("fresh").argv);
      await shows("the new run on top", [row(fresh), ...seeded.map(row)]);
      seed("end", fresh.uuid);
      run("terminal.kill", { terminal });
      await shows("the ended run to go", seeded.map(row));
    }, 60_000);

    /** A run opened large from the list, over Herdr's tabs "other" and "under", of which "under" is shown, or
     *  over a ticket. */
    async function largeFromList(name: string, front: "terminals" | "ticket") {
      const agent = recorder(`${name}-run`);
      const terminal = starts(seeded[0], agent.argv);
      const other = recorder(`${name}-other`);
      const under = recorder(`${name}-under`);
      if (front === "terminals")
        for (const [tab, program] of [["other", other] as const, ["under", under] as const]) {
          run("tab.new", { name: `${name}-${tab}`, argv: program.argv });
          await program.ready();
        }
      else await openTicket(tickets.find((t) => t !== seeded[0].ticket) ?? "");
      await inFront(front === "terminals" ? "main" : "detail-ticket");
      await agent.ready();
      await press(row(seeded[0]));
      await until("the overlay", () => overlays().includes("layout"));
      await Bun.sleep(1200);
      return { agent, terminal, other, under };
    }

    // What comes to the front of Herdr's tabs takes the run's overlay with it, and has the keyboard.
    const TABS: [string, (name: string) => Promise<unknown>][] = [
      [
        "another tab chosen in cmd-K",
        async (name) => {
          await opens(() => run("bakers.actions"));
          type(`${name}-other`);
          await Bun.sleep(600);
          xdotool("key", "Return");
        },
      ],
      [
        "the shown tab chosen in cmd-K",
        async (name) => {
          await opens(() => run("bakers.actions"));
          type(`${name}-under`);
          await Bun.sleep(600);
          xdotool("key", "Return");
        },
      ],
      ["another tab shown by Herdr", async () => run("tab.prev")],
    ];
    test.each(TABS)(
      "%s over a run's overlay closes it, with the terminals in front",
      async (what, choose) => {
        const name = `t${createHash("md5").update(what).digest("hex").slice(0, 6)}`;
        const { agent, other, under } = await largeFromList(name, "terminals");
        await choose(name);
        await until("no overlay", () => !overlays().some((o) => o !== "toast"));
        await Bun.sleep(900);
        expect(overlays()).not.toContain("layout");
        type("xy");
        const shown = what.startsWith("the shown") ? under : other;
        await until("the text typed in the tab", () => shown.typed() === "xy");
        expect(agent.typed()).toBe("");
      },
      60_000,
    );

    test("a tab opened over a run's overlay, with the terminals in front, takes the keyboard", async () => {
      const { agent, under } = await largeFromList("opened", "terminals");
      const fresh = recorder("opened-fresh");
      run("tab.new", { name: "opened-fresh", argv: fresh.argv });
      await until("the overlay to close", () => !overlays().includes("layout"));
      await fresh.ready();
      await Bun.sleep(900);
      type("xy");
      await until("the text typed in the new tab", () => fresh.typed() === "xy");
      expect(agent.typed() + under.typed()).toBe("");
    }, 60_000);

    test.each(["terminals", "ticket"] as const)(
      "a run's overlay keeps the keyboard when the tab below it ends, with the %s in front",
      async (front) => {
        const ends = recorder(`gone-${front}`);
        run("tab.new", { name: `gone-${front}`, argv: ends.argv });
        await ends.ready();
        const tab = (cli("ls").json?.spaces ?? [])
          .flatMap((s: any) => s.tabs)
          .find((t: any) => t.name === `gone-${front}`);
        const agent = recorder(`stays-${front}`);
        starts(seeded[0], agent.argv);
        if (front === "ticket") await openTicket(tickets.find((t) => t !== seeded[0].ticket) ?? "");
        await agent.ready();
        await press(row(seeded[0]));
        await until("the overlay", () => overlays().includes("layout"));
        await Bun.sleep(1200);
        run("tab.close", { id: tab.id, confirmed: true });
        await Bun.sleep(1500);
        type("ab");
        await until("the text typed in the overlay", () => agent.typed() === "ab");
        xdotool("key", "Escape");
        await until("the overlay to close", () => !overlays().includes("layout"));
        await Bun.sleep(700);
        expect(agent.typed()).toBe("ab");
      },
      60_000,
    );

    test("the tree asked for over a run's overlay closes it and has the keyboard", async () => {
      const { agent } = await largeFromList("to-tree", "ticket");
      run("bakers.tickets");
      await until("the overlay to close", () => !overlays().includes("layout"));
      await Bun.sleep(900);
      const before = readShared(win.home)["bakers.selected"];
      xdotool("key", "Down");
      await until("another row", () => readShared(win.home)["bakers.selected"] !== before);
      expect(agent.typed()).toBe("");
    }, 60_000);
  });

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

  test("the error log of 1 MB and one of a single long line leave the column its width, they and the tab scroll, and the runs react", async () => {
    const ticket = tickets.at(-1) ?? "";
    await openTicket(ticket);
    await Bun.sleep(700); // a width follows what is in front within a tick
    const { width } = (await boxes("side")).side;
    await openProject();
    const failed = (what: string, ago: number) =>
      drushScript(E2E_SERVER.name, "failed.php", `${ticket} ${what} ${ago}`, "a failed run");
    const [line, lines] = [failed("line", 2), failed("lines", 1)];
    await openTicket(ticket);
    run("bakers.refresh");
    const fits = async (id: string) => {
      const name = `run-log-${id}`;
      // one line says that it is read until the text, in its limited height, is there
      const b = await waitFor(
        async () => {
          const now = await boxes("side", name);
          return now[name].height > 240 ? now : null;
        },
        20_000,
        "the text of the log",
      );
      const log = b[name];
      expect(b.side.width).toBeCloseTo(width, 0);
      expect(log.x).toBeGreaterThanOrEqual(b.side.x);
      expect(log.x + log.width).toBeLessThanOrEqual(b.side.x + b.side.width);
      expect(log.height).toBeLessThan(340);
    };
    await fits(lines);
    await press(`run-${lines}`); // folds it
    await press(`run-${line}`);
    await fits(line);
    expect(Object.keys(await boxes("side"))).not.toContain(`run-log-${lines}`);

    /** Turns the wheel (button 4 up, 5 down) at a point. */
    const wheel = async (button: 4 | 5, times: number, x: number, y: number) => {
      xdotool("mousemove", Math.round(x), Math.round(y));
      xdotool("click", "--repeat", times, "--delay", 60, button);
      await Bun.sleep(900); // what it moved is drawn
    };
    /** Where a log stands in the window, and the end of its text below the log's top. */
    const places = async (id: string) => {
      const name = `run-log-${id}`;
      const b = await boxes("side", name, `${name}-text-end`);
      return { side: b.side, log: b[name], end: b[`${name}-text-end`].y - b[name].y };
    };
    /** Over a log the wheel moves its text and not the tab, until the text is at its end. */
    const scrolls = async (id: string) => {
      const { log, end } = await places(id);
      expect(end).toBeLessThan(log.height); // it shows its end
      const over = [log.x + log.width / 2, log.y + log.height - 100] as const;
      await wheel(4, 5, ...over);
      const up = await places(id);
      expect(up.end).toBeGreaterThan(end + 50);
      expect(up.log.y).toBeCloseTo(log.y, 0);
      await wheel(5, 5, ...over);
      const back = await places(id);
      expect(back.end).toBeCloseTo(end, 0);
      expect(back.log.y).toBeCloseTo(log.y, 0);
    };
    await press(`run-${lines}`);
    await fits(lines);
    await scrolls(lines); // with both unfolded the tab is longer than the window
    await press(`run-${lines}`);
    await scrolls(line);
    await press(`run-${lines}`);

    // beside the logs the wheel moves the tab
    const before = await places(lines);
    const beside = [before.side.x + 4, before.log.y + before.log.height / 2] as const;
    await wheel(5, 3, ...beside);
    const down = await places(lines);
    expect(down.log.y).toBeLessThan(before.log.y - 50);
    expect(down.end).toBeCloseTo(before.end, 0);
    await wheel(4, 20, ...beside);
    expect((await places(lines)).log.y).toBeCloseTo(before.log.y, 0);
  }, 120_000);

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
    const [thread] = await listedThreads(server, "running");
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

  test("the groups of the tab Threads open by mouse and by keyboard, and '.' opens a thread's menu", async () => {
    await openProject();
    await press("side/threads");
    const open = () =>
      (readShared(win.home)["bakers.threadGroups"] as { resolved: boolean } | undefined)
        ?.resolved ?? false;
    expect(open()).toBe(false);
    await press("group-resolved");
    await until("the group to open", open);
    const rows = (await listedThreads(server, "ended")).map((uuid) => `related-${uuid}`);
    const drawn = await boxes(...rows);
    const first = rows.sort((a, b) => drawn[a].y - drawn[b].y)[0].slice("related-".length);
    const key = async (name: string) => {
      xdotool("key", name);
      await Bun.sleep(300);
    };
    await key("Return"); // the press left the keyboard on the heading
    await until("the group to close", () => !open());
    await key("Right");
    await until("the group to open again", open);
    await key("Down");
    const before = overlays().length;
    await key("period");
    await until("the menu", () => overlays().length === before + 1);
    await Bun.sleep(900);
    // below its row, though the mouse pressed the heading last
    const b = await boxes(`related-${first}`, "pick-0");
    const below = b["pick-0"].y - b[`related-${first}`].y - b[`related-${first}`].height;
    expect(below).toBeGreaterThanOrEqual(0);
    expect(below).toBeLessThan(24);
    await key("Escape");
    await until("the menu to close", () => overlays().length === before);
    await press("group-resolved"); // as it was
    await until("the group to close", () => !open());
  }, 60_000);

  test("Esc in the overlay of a thread opened with Enter gives the keyboard back to the tab Threads", async () => {
    const seed = (...args: string[]) =>
      drushScript(E2E_SERVER.name, "active-runs.php", args.join(" "), args[0]).trim();
    const thread = seed("thread", "beside");
    const agent = recorder("beside-thread");
    const terminal = startTerminal(win, { "bakers.thread": thread }, agent.argv);
    const open = () =>
      (readShared(win.home)["bakers.threadGroups"] as { active: boolean } | undefined)?.active ??
      true;
    const key = async (name: string) => {
      xdotool("key", name);
      await Bun.sleep(300);
    };
    try {
      await openTicket(tickets[0]); // the project is read again once it comes to the front
      await openProject();
      await press("side/threads");
      await boxes(`related-${thread}`);
      await agent.ready();
      await press("group-active"); // the press leaves the keyboard on the heading
      await until("the group to close", () => !open());
      await key("Right");
      await until("the group to open", open);
      await key("Down"); // its only thread: the conversation is not in the list
      await key("Return");
      await until("the overlay", () => overlays().includes("layout"));
      await Bun.sleep(900);
      type("ab");
      await until("the text typed in the overlay", () => agent.typed() === "ab");
      await key("Escape");
      await until("the overlay to close", () => !overlays().includes("layout"));
      await Bun.sleep(900);
      await key("Up"); // in the list: to the heading, and Enter closes the group
      await key("Return");
      await until("the group to close by keyboard", () => !open());
      expect(activeChild(win.home, "center")).toBe("detail-project");
      expect(agent.typed()).toBe("ab");
      await key("Right"); // as it was
      await until("the group to open again", open);
    } finally {
      run("terminal.kill", { terminal });
      seed("drop-thread", thread);
    }
  }, 60_000);

  test("the conversation's terminal goes on while Overview shows, and takes keys again after", async () => {
    const [thread] = await listedThreads(server, "running");
    const talk = recorder("covered");
    const terminal = startTerminal(win, { "bakers.thread": thread }, talk.argv);
    const shows = (child: string) =>
      until(child, () => activeChild(win.home, "project-body") === child);
    await openProject();
    await until("the thread's terminal", () =>
      terminalsIn(win.home, "thread-stack").includes(terminal),
    );
    await talk.ready();
    click(560, 600);
    type("ab");
    await until("the typed text", () => talk.typed() === "ab");
    await press("project-left/overview");
    await shows("project-overview");
    await boxes("project-panel");
    await Bun.sleep(700);
    type("12"); // the covered terminal hears nothing
    await Bun.sleep(800);
    expect(talk.typed()).toBe("ab");
    await press("project-left/conversation");
    await shows("thread-stack");
    await Bun.sleep(700);
    expect(terminalsIn(win.home, "thread-stack")).toContain(terminal); // it was live all the time
    click(560, 600);
    type("cd");
    await until("the text typed after it", () => talk.typed() === "abcd");
    run("terminal.kill", { terminal });
    await until("the block to go", () => terminalsIn(win.home, "thread-stack").length === 0);
  }, 60_000);

  /** The run's terminal large, chosen in cmd-K. */
  async function large() {
    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900);
    type("large");
    await Bun.sleep(300);
    xdotool("key", "Return");
    await until("the overlay", () => overlays().includes("layout"));
    await Bun.sleep(1200);
  }

  test("a run takes keys in its tab and in the overlay; Esc and Close leave it live", async () => {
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
    click(side.x + 100, 600); // hiding the side took the keyboard
    await Bun.sleep(300);

    // Large from cmd-K: the run's header stands there only with a shell beside the run
    await large();
    type("kl");
    await until("the text typed in the overlay", () => agent.typed() === "ijkl");
    xdotool("key", "Escape");
    await until("the overlay to close", () => !overlays().includes("layout"));
    await Bun.sleep(900);
    type("mn"); // the terminal in the tab had the keyboard, and has it again
    await until("the text typed in the tab after it", () => agent.typed() === "ijklmn");
    xdotool("key", "Escape"); // there it is the agent's
    await until("Esc in the tab", () => agent.typed() === "ijklmn\x1b");
    await large();
    click(Math.round(SIZE.width * 0.9) - 36, Math.round(SIZE.height * 0.1) + 20); // Close
    await until("the overlay to close", () => !overlays().includes("layout"));
    const live = JSON.stringify(herdrCli(win.core, win.env, "ls", "--json").json ?? "");
    expect(live).toContain(`"${terminal}"`);
    expect(terminalsIn(win.home, "run-stack")).toEqual([terminal]);
    run("terminal.kill", { terminal });
    await until("the earlier runs", () => activeChild(win.home, "panel-body") === "side");
    expect(statusErrors(cli("status").json)).toEqual([]);
  }, 60_000);

  /** The run's terminal large over a ticket with the keyboard where `into` puts it, then Esc; `after` looks
   *  who has it. */
  async function largeFrom(
    name: string,
    into: () => Promise<unknown>,
    after: () => Promise<unknown>,
  ) {
    const agent = recorder(name);
    const labels = { "bakers.ticket": tickets[0], "bakers.run": "13" };
    const terminal = startTerminal(win, labels, agent.argv);
    try {
      await openTicket(tickets[0]); // the press leaves the keyboard on the tree
      await until("the run's terminal", () =>
        terminalsIn(win.home, "run-stack").includes(terminal),
      );
      await until("the ticket", () => {
        const read = readShared(win.home)["bakers.panelTicket"] as { id: string } | undefined;
        return read?.id === tickets[0]; // before that cmd-K has no Large
      });
      await agent.ready();
      await into();
      await Bun.sleep(300);
      await large();
      type("ab");
      await until("the text typed in the overlay", () => agent.typed() === "ab");
      xdotool("key", "Escape");
      await until("the overlay to close", () => !overlays().includes("layout"));
      await Bun.sleep(900);
      await after();
      expect(agent.typed()).toBe("ab");
    } finally {
      run("terminal.kill", { terminal });
    }
  }
  /** The ticket's own keys work, and the tree does not have them. */
  async function ticketHears() {
    xdotool("key", "Down"); // in the tree it would open the next ticket
    await Bun.sleep(900);
    expect(readShared(win.home)["bakers.selected"]).toBe(tickets[0]);
    await opens(() => type("a"));
    await leaves(0);
  }

  test("Esc in a run's overlay gives the keyboard back to the ticket's text", async () => {
    const text = async () => {
      const b = (await boxes("ticket-panel"))["ticket-panel"];
      click(Math.round(b.x + b.width / 2), Math.round(b.y + b.height - 20));
    };
    await largeFrom("from-text", text, ticketHears);
  }, 60_000);

  test("Esc in a run's overlay gives the keyboard back to the tab beside the ticket", async () => {
    const properties = async () => {
      await press("side/properties");
      const b = (await boxes("side-properties"))["side-properties"];
      click(Math.round(b.x + b.width / 2), Math.round(b.y + b.height - 20));
    };
    await largeFrom("from-side", properties, ticketHears);
    await press("side/run"); // as it was
  }, 60_000);

  test("Esc in a run's overlay gives the keyboard back to the tree's search", async () => {
    const searched = () => readShared(win.home)[`${PROBE}-search`];
    await largeFrom(
      "from-search",
      () => press("tree/search"),
      async () => {
        type("zz");
        await until("the text typed in the search", () => searched() === "zz");
        xdotool("key", "Escape"); // clears it, as it was
      },
    );
  }, 60_000);

  /** A run's terminal large over the ticket's text, and what `over` does there with it. */
  async function overLarge(
    name: string,
    over: (agent: ReturnType<typeof recorder>) => Promise<unknown>,
  ) {
    const agent = recorder(name);
    const labels = { "bakers.ticket": tickets[0], "bakers.run": "14" };
    const terminal = startTerminal(win, labels, agent.argv);
    try {
      await openTicket(tickets[0]);
      await until("the run's terminal", () =>
        terminalsIn(win.home, "run-stack").includes(terminal),
      );
      await until("the ticket", () => {
        const read = readShared(win.home)["bakers.panelTicket"] as { id: string } | undefined;
        return read?.id === tickets[0];
      });
      await agent.ready();
      const b = (await boxes("ticket-panel"))["ticket-panel"];
      click(Math.round(b.x + b.width / 2), Math.round(b.y + b.height - 20));
      await Bun.sleep(300);
      await large();
      await over(agent);
    } finally {
      run("terminal.kill", { terminal });
    }
  }
  /** The run's overlay is gone, and its terminal has heard nothing. */
  async function largeGone(agent: ReturnType<typeof recorder>) {
    expect(overlays()).not.toContain("layout");
    await ticketHears();
    expect(agent.typed()).toBe("");
  }

  // Every overlay of the mod that opens over one with a terminal: by its key, or chosen in cmd-K.
  const OVER: [string, () => unknown, number][] = [
    ["cmd-K", () => run("bakers.actions"), 1],
    ["cmd-K one page deep", () => run("bakers.goto"), 2],
    ["a form", () => run("bakers.new"), 1],
    ["a menu", () => run("bakers.menu"), 1],
    ["the filter", () => run("bakers.filter"), 1],
    [
      "the spaces chosen in cmd-K",
      async () => {
        run("bakers.actions");
        await until("the palette", () => open() === 1);
        await Bun.sleep(900);
        type("spaces");
        await Bun.sleep(400);
        xdotool("key", "Return");
        await boxes("spaces");
      },
      1,
    ],
  ];
  test.each(OVER)(
    "%s closes a run's overlay it opens over, and after Esc the ticket has the keyboard",
    async (name, how, escapes) => {
      await overLarge(`over-${name.replaceAll(/\W/g, "-")}`, async (agent) => {
        await opens(how);
        expect(overlays()).not.toContain("layout");
        for (let left = escapes - 1; left >= 0; left--) await leaves(left && 1);
        if (name !== "the filter") return largeGone(agent);
        xdotool("key", "Down"); // it is the tree's, as without a run
        await until("another row", () => readShared(win.home)["bakers.selected"] !== tickets[0]);
        expect(agent.typed()).toBe("");
      });
    },
    60_000,
  );

  test("Large chosen in cmd-K over a run's overlay opens it once; one Esc leaves none", async () => {
    await overLarge("over-large", async (agent) => {
      await large();
      expect(overlays().filter((o) => o === "layout")).toHaveLength(1);
      type("ab");
      await until("the text typed in it", () => agent.typed() === "ab");
      xdotool("key", "Escape");
      await until("no overlay", () => !overlays().includes("layout"));
      await Bun.sleep(900);
      await ticketHears();
      expect(agent.typed()).toBe("ab");
    });
  }, 60_000);

  test("a ticket chosen in cmd-K over a run's overlay comes to the front without it", async () => {
    await overLarge("over-goto", async (agent) => {
      await opens(() => run("bakers.goto"));
      type(tickets[1]);
      await Bun.sleep(600);
      xdotool("key", "Return");
      await until("the other ticket", () => readShared(win.home)["bakers.selected"] === tickets[1]);
      await until("no overlay", () => overlays().length === 0);
      await Bun.sleep(900);
      await opens(() => type("a")); // the keyboard is the ticket's or the tree's
      await leaves(0);
      expect(agent.typed()).toBe("");
    });
  }, 60_000);

  test("a run's overlay keeps the keyboard when the side below it is hidden and shown", async () => {
    await overLarge("over-side", async (agent) => {
      for (const hidden of [true, false]) {
        run("bakers.panel");
        await until("the side to change", () => isHidden(win.home, "panel") === hidden);
        await Bun.sleep(700);
      }
      type("cd");
      await until("the text typed in the overlay", () => agent.typed() === "cd");
      xdotool("key", "Escape");
      await until("the overlay to close", () => !overlays().includes("layout"));
      await Bun.sleep(700);
      expect(agent.typed()).toBe("cd");
    });
  }, 60_000);

  test("Esc in Herdr's own tab is the program's before and after an overlay, and the find bar's", async () => {
    const agent = recorder("esc-run");
    const labels = { "bakers.ticket": tickets[0], "bakers.run": "12" };
    const terminal = startTerminal(win, labels, agent.argv);
    await openTicket(tickets[0]);
    await until("the run's terminal", () => terminalsIn(win.home, "run-stack").includes(terminal));
    await agent.ready();
    const shell = recorder("esc-tab");
    run("tab.new", { name: "esc", argv: shell.argv });
    await inFront("main");
    await shell.ready();
    let got = "";
    /** Keys that the program in the tab shall get. */
    const reaches = async (what: string, press: () => unknown, text: string) => {
      press();
      got += text;
      await until(what, () => shell.typed() === got);
    };
    const esc = () => xdotool("key", "Escape");
    await reaches("Esc before any overlay", esc, "\x1b");

    const back = async () => {
      await openTicket(tickets[0]);
      await Bun.sleep(700);
    };
    const tabs = (cli("ls").json?.spaces ?? []).flatMap((s: any) => s.tabs);
    const tab = tabs.find((t: any) => t.name === "esc").id;
    const first = tabs.find((t: any) => t.id !== tab).id;
    const toTab = async () => {
      run("tab.select", { id: first }); // another one first: a tab that is active already brings nothing
      await Bun.sleep(500);
      run("tab.select", { id: tab });
      await inFront("main");
      await Bun.sleep(900);
    };
    await back();
    await large();
    esc();
    await until("the overlay to close", () => !overlays().includes("layout"));
    await toTab();
    await reaches("Esc after the overlay", esc, "\x1b");

    // the find bar keeps its own Esc
    run("terminal.search");
    await Bun.sleep(900);
    type("zz");
    await Bun.sleep(300);
    esc();
    await Bun.sleep(700);
    expect(shell.typed()).toBe(got);
    await reaches("Esc once the find bar is closed", esc, "\x1b");

    // the run ends while its overlay is open
    await back();
    await large();
    run("terminal.kill", { terminal });
    await until("the overlay to go by itself", () => !overlays().includes("layout"));
    await Bun.sleep(900);
    await toTab();
    await reaches("Esc after the run ended in its overlay", esc, "\x1b");
    expect(agent.typed()).toBe("");
  }, 90_000);

  test("Execute from cmd-K starts a shell beside the run and shows it", async () => {
    const agent = recorder("executing");
    const labels = { "bakers.ticket": tickets[0], "bakers.run": "10" };
    const terminal = startTerminal(win, labels, agent.argv);
    await openTicket(tickets[0]);
    await until("the run's terminal", () => terminalsIn(win.home, "run-stack").includes(terminal));
    await agent.ready();
    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900);
    type("execute");
    await Bun.sleep(300);
    xdotool("key", "Return");
    await until("the shell", () => terminalsIn(win.home, "run-stack").length === 2);
    const [shell] = terminalsIn(win.home, "run-stack").filter((t) => t !== terminal);
    await until("the shell in front", () =>
      (activeChild(win.home, "run-stack") ?? "").startsWith("run-x-"),
    );
    run("terminal.kill", { terminal: shell });
    run("terminal.kill", { terminal });
  }, 40_000);

  // Started again: Herdr takes Tab for itself then, and not right after an installation.
  test("Execute from cmd-K on a ticket that is not open opens it on its shell", async () => {
    await close();
    await start();
    const agent = recorder("executing-other");
    const labels = { "bakers.ticket": tickets[1], "bakers.run": "11" };
    const terminal = startTerminal(win, labels, agent.argv);
    await openTicket(tickets[0]);
    await agent.ready();
    run("bakers.actions");
    await until("the palette", () => overlays().includes("bakers"));
    await Bun.sleep(900);
    type(tickets[1]);
    await Bun.sleep(600);
    xdotool("key", "Tab");
    await Bun.sleep(1500); // its details are read
    type("execute");
    await Bun.sleep(300);
    xdotool("key", "Return");
    await until("the other ticket", () => readShared(win.home)["bakers.selected"] === tickets[1]);
    await until("its run and the shell", () => terminalsIn(win.home, "run-stack").length === 2);
    await until("the shell in front", () =>
      (activeChild(win.home, "run-stack") ?? "").startsWith("run-x-"),
    );
    expect(activeChild(win.home, "panel-body")).toBe("run");
    const [shell] = terminalsIn(win.home, "run-stack").filter((t) => t !== terminal);
    run("terminal.kill", { terminal: shell });
    run("terminal.kill", { terminal });
  }, 60_000);

  test("another period of a project's figures is read after the menu closed", async () => {
    const figures = (period: string) => () => readShared(win.home)[`${PROBE}-figures`] === period;
    await openProject();
    await press("project-left/overview");
    await until("the figures", figures("month"));
    await press("project-period");
    await until("the menu", () => overlays().includes("bakers"));
    await Bun.sleep(900);
    await press("pick-1");
    await until("the figures of this week", figures("week"));
  }, 40_000);

  test("nothing in the tree's head or the sidebar's tabs is cut off", async () => {
    await openTicket(tickets[0]);
    run("bakers.my-runs"); // a filter that is on has its button there
    await until(
      "the filter",
      () => (readShared(win.home)["bakers.filter"] as any)?.myRuns === true,
    );
    for (const width of [1440, 1100]) {
      await fit({ ...SIZE, width });
      const b = await boxes();
      for (const name of [
        "tree/search",
        "tree/filter",
        "tree/pinned",
        "tree/active",
        `new-${server.project}`,
        "side/run",
        "side/properties",
        "side/comments",
      ])
        expect(Object.keys(b)).toContain(name);
      expect(cutOff(b)).toEqual([]);
      expect(b["tree/search"].width).toBeGreaterThan(100);
    }
    run("bakers.my-runs");
    await until("no filter", () => (readShared(win.home)["bakers.filter"] as any)?.myRuns !== true);
    await fit();
  }, 40_000);

  test("Herdr's footer opens its machines and its settings beside the refresh, and in the rail", async () => {
    const b = (await boxes("refresh")).refresh;
    expect([Math.round(b.x), Math.round(b.width)]).toEqual([204, 76]);
    const y = Math.round(b.y + b.height / 2);
    /** A press there opens this overlay of Herdr's, and Esc closes it. */
    const opensAt = async (x: number, overlay: string) => {
      click(x, y);
      await until(`${overlay} at ${x}`, () => overlays().includes(overlay));
      await Bun.sleep(700);
      xdotool("key", "Escape");
      await until(`${overlay} to close`, () => !overlays().includes(overlay));
      await Bun.sleep(300);
    };
    await opensAt(80, "sheet-side"); // This computer
    await opensAt(182, "frame-settings"); // the gear
    const hidden = () => isHidden(win.home, "bakers-refresh");
    run("layout.resize", { id: "sidebar", px: 44 });
    try {
      await until("the refresh to go", hidden);
      await Bun.sleep(500);
      await opensAt(10, "sheet-side");
      await opensAt(33, "frame-settings");
    } finally {
      run("layout.resize", { id: "sidebar", px: 280 });
    }
    await until("the refresh to come back", () => !hidden());
    const back = (await boxes("refresh")).refresh;
    expect([Math.round(back.x), Math.round(back.width)]).toEqual([204, 76]);
  }, 60_000);

  test("in a narrow column the number, the filters and the pin of the row Projects stay whole", async () => {
    run("bakers.my-runs");
    run("bakers.pinned");
    await until("both on", () => {
      const now = readShared(win.home) as any;
      return now["bakers.filter"]?.myRuns === true && now["bakers.pinnedOnly"] === true;
    });
    try {
      for (const px of [220, 160]) {
        run("layout.resize", { id: "sidebar", px });
        const b = await waitFor(
          async () => {
            const now = await boxes("tree", "tree/projects/title", "tree/active", "tree/pinned");
            return Math.abs(now.tree.width - px) < 1 ? now : null;
          },
          10_000,
          "the column's width",
        );
        expect(cutOff(b)).toEqual([]);
        const right = (name: string) => b[name].x + b[name].width;
        // the number has 18 px, the title what is left
        expect(b["tree/projects/title"].width).toBeGreaterThanOrEqual(18);
        expect(right("tree/projects/title")).toBeLessThanOrEqual(b["tree/active"].x);
        expect(right("tree/active")).toBeLessThanOrEqual(b["tree/pinned"].x);
      }
    } finally {
      run("bakers.my-runs");
      run("bakers.pinned");
      run("layout.resize", { id: "sidebar", px: 280 });
    }
  }, 60_000);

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
      run("bakers.actions");
      await until("the palette", () => overlays().includes("bakers"));
      await Bun.sleep(900); // it has the keyboard
      type("spaces");
      await Bun.sleep(400);
      xdotool("key", "Return");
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
    mkdirSync(file("layouts", ".state"), { recursive: true }); // absent until something was clicked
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
    const b = await boxes("tree", "head", "refresh");
    expect(b.refresh.width).toBeCloseTo(76, 0);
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
    const b = await boxes("tree", "refresh");
    expect(b.refresh.width).toBeCloseTo(76, 0);
    expect(b.tree.width).toBeCloseTo(280, 0);

    await close();
    install();
    const before = installed();
    install();
    expect(installed()).toBe(before);
    await start();
  }, 90_000);
});
