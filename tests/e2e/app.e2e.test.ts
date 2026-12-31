// The bakers mod in the real Herdr window against the seeded bakers server, nothing stubbed.
// Runs only from tests/e2e/run.ts (bun run test:e2e), which starts both and sets BAKERS_E2E_*;
// a plain `bun test` skips it. Observes no pixels: `herdr-app ls`/`status` and the window's
// shared.json, which Herdr writes from the mod's shared state, and its layout files.
import { describe, expect, test } from "bun:test";
import {
  activeChild,
  closeOverlays,
  herdrCli,
  layoutName,
  type RunArea,
  readShared,
  runArea,
  statusErrors,
  waitFor,
  xdotool,
} from "./herdr";
import { openTickets, startTerminal } from "./session";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const URL = process.env.BAKERS_E2E_URL ?? "";
const KEY = process.env.BAKERS_E2E_KEY ?? "";
const PROJECT = process.env.BAKERS_E2E_PROJECT ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const HC = process.env.BAKERS_E2E_HC ?? "hc";
const env = process.env;

const herdr = (...args: string[]) => herdrCli(BIN, env, ...args);
function run(command: string, args?: object) {
  const r = herdr("do", command, ...(args ? [JSON.stringify(args)] : []));
  if (r.code !== 0) throw new Error(`herdr-app do ${command}: ${r.text}`);
  return r.json;
}

/** Starts a shell in the window's herdr-core with these labels; returns its address. */
const start = (labels: Record<string, string>) =>
  startTerminal({ core: HC, env: env as Record<string, string>, home: HOME }, labels);

/** Waits up to 5 s, the time a developer is promised, for the run area to be as `want` says. */
async function area(want: Partial<RunArea>) {
  let seen: RunArea | null = null;
  try {
    await waitFor(
      async () => {
        seen = runArea(HOME);
        return Bun.deepEquals({ ...seen, ...want }, seen) ? true : null;
      },
      5000,
      "the run area",
      100,
    );
  } catch {
    // compared below, for a readable difference
  }
  expect(seen as any).toMatchObject(want);
}

/** Moves a ticket on the server, as someone outside the window does: with the run's signed-in CLI. */
function transition(ticket: string, state: string) {
  const args = ["tools", "bakers_ticket_transition", "--data", JSON.stringify({ ticket, state })];
  const r = Bun.spawnSync(["bakers", ...args], { env, stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`bakers ${args.join(" ")}: ${r.stderr}`);
}

/** Waits until the middle shows the ticket, read in full, in this state. */
const panelShows = (id: string, state: string, ms: number) =>
  waitFor(
    async () =>
      Bun.deepEquals(readShared(HOME)["bakers.panelTicket"], { id, state }) ? true : null,
    ms,
    `bakers.panelTicket in shared.json to be ${id} in ${state}`,
    100,
  );

/** When all tickets were last read. */
const lastFullRead = () => (readShared(HOME)["bakers.myRuns"] as any)?.updated;

/** Undoes what a failed test left, each step also when another fails; the test's own failure is the
 *  one to report. */
function cleanUp(...steps: (() => unknown)[]) {
  for (const step of steps)
    try {
      step();
    } catch (e) {
      console.error(`cleaning up: ${(e as Error).message}`);
    }
}

/** Whether an overlay of the mod is open: herdr-app status names an overlay by its mod. */
const overlayOpen = () => (herdr("status").json as any).overlays.includes("bakers");

describe.skipIf(!HOME)("the bakers mod in the real Herdr window", () => {
  let open = new Map<string, string>();
  /** The tickets the window has read in full so far. */
  const read = new Set<string>();

  /** The window has read the tickets, and `open` holds them: where each test begins, also alone. */
  async function loaded() {
    if (open.size === 0) open = await openTickets({ url: URL, key: KEY, project: PROJECT });
    // The window task publishes it after the tree's load, possibly a moment later.
    await waitFor(
      async () => (typeof lastFullRead() === "number" ? true : null),
      70_000,
      "bakers.myRuns.updated in shared.json",
    );
  }

  test("the bakers layout reads the tickets for its tree", async () => {
    await loaded();
    expect(open.size).toBeGreaterThan(0);
    const status = herdr("status").json;
    expect(layoutName(status)).toBe("bakers");
    expect(statusErrors(status)).toEqual([]);
    // Herdr's own terminals stand in front until something is opened.
    expect(activeChild(HOME, "center")).toBe("main");
  });

  test("opens a ticket in the middle with its server state", async () => {
    await loaded();
    const [id] = [...open.keys()];
    read.add(id);
    const want = { id, state: open.get(id) };
    // The mod's own command, which selects the ticket and shows it.
    run(`bakers.open:${id}`);
    await waitFor(
      async () => (readShared(HOME)["bakers.selected"] === id ? true : null),
      30_000,
      `bakers.selected in shared.json to be ${id}`,
    );
    // The middle publishes the ticket it draws, read in full from the server: bakers.panelTicket.
    await waitFor(
      async () => {
        const shown: any = readShared(HOME)["bakers.panelTicket"];
        return shown?.id === want.id && shown?.state === want.state ? true : null;
      },
      60_000,
      `bakers.panelTicket in shared.json to be ${JSON.stringify(want)}`,
    );
    expect(activeChild(HOME, "center")).toBe("detail-ticket");
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });

  // 65 s: longer than the minute after which the window once read every ticket again.
  test("no interval reads the tickets; a run's start and its end each read its one", async () => {
    await loaded();
    // The workflow moves plan and qualification into each other, so the ticket can be put back.
    // The last such one: the run area's test below starts its runs on the first tickets.
    const ticket = [...open].reverse().find(([, s]) => s === "plan" || s === "qualification");
    if (!ticket) throw new Error(`no ticket in plan or qualification: ${[...open].join("; ")}`);
    const [id, before] = ticket;
    const after = before === "plan" ? "qualification" : "plan";
    read.add(id);
    run(`bakers.open:${id}`);
    await panelShows(id, before, 15_000);
    const updated = lastFullRead();
    expect(updated).toBeNumber();
    let terminal = "";
    const kill = () => {
      if (terminal) run("terminal.kill", { terminal });
      terminal = "";
    };
    transition(id, after);
    let moved = true;
    try {
      await Bun.sleep(65_000);
      expect(readShared(HOME)["bakers.panelTicket"]).toEqual({ id, state: before });
      expect(lastFullRead()).toBe(updated);
      terminal = start({ "bakers.ticket": id });
      await panelShows(id, after, 10_000);
      expect(lastFullRead()).toBe(updated);
      // The server knows no run for this terminal, so its start has the ticket read again after 3 s
      // and 10 s. Only once these are over does a read come from the run's end alone.
      await Bun.sleep(13_000);
      transition(id, before);
      moved = false;
      await Bun.sleep(3000);
      expect(readShared(HOME)["bakers.panelTicket"]).toEqual({ id, state: after });
      kill();
      await panelShows(id, before, 10_000);
    } catch (e) {
      cleanUp(kill, () => moved && transition(id, before));
      throw e;
    }
    expect(lastFullRead()).toBe(updated);
    expect(statusErrors(herdr("status").json)).toEqual([]);
  }, 180_000);

  // The palette closes as it selects, and Herdr ends what its copy started: a copy that stays must
  // make the read. A stranded one would show nothing before its 30 s deadline.
  test.skipIf(!Bun.which("xdotool"))(
    "a ticket chosen in the palette with the keyboard loads in the middle",
    async () => {
      await loaded();
      // A ticket was opened before. The first one after a start, when it is chosen here, can stay on
      // "Loading...": a fault of the mod seen in HERDRAPP-73, which this test does not cover.
      if (read.size === 0) {
        const [[first, was]] = [...open];
        read.add(first);
        run(`bakers.open:${first}`);
        await panelShows(first, was, 60_000);
      }
      const ticket = [...open].reverse().find(([k]) => !read.has(k));
      if (!ticket) throw new Error("the window has read every ticket already");
      const [id, state] = ticket;
      read.add(id);
      const window = xdotool("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
      xdotool("windowfocus", window);
      expect(overlayOpen()).toBe(false);
      run("bakers.actions");
      try {
        await waitFor(async () => (overlayOpen() ? true : null), 10_000, "the palette", 100);
        await Bun.sleep(1500); // it takes the keyboard on its first layout and again after 600 ms
        xdotool("type", "--delay", 60, id.toLowerCase());
        await Bun.sleep(900); // the rows follow the text
        expect(readShared(HOME)["bakers.selected"]).not.toBe(id);
        xdotool("key", "Return");
        await panelShows(id, state, 10_000);
        expect(readShared(HOME)["bakers.selected"]).toBe(id);
        expect(overlayOpen()).toBe(false);
      } finally {
        // left open it would fail the tests after this one
        cleanUp(() => overlayOpen() && run("overlay.close"));
      }
      expect(statusErrors(herdr("status").json)).toEqual([]);
    },
  );

  // The installed layout comes from this Herdr's own main, whose tree with a run is nested deeper
  // than a mod's run("layout.set") takes.
  test("the run area follows the selected ticket's run and its shell", async () => {
    await loaded();
    const [one, two, none] = [...open.keys()];
    expect(none).toBeDefined();
    const select = async (id: string) => {
      run(`bakers.open:${id}`);
      await waitFor(
        async () => (readShared(HOME)["bakers.selected"] === id ? true : null),
        10_000,
        `bakers.selected in shared.json to be ${id}`,
        100,
      );
    };
    // Without a live run the panel shows the earlier ones; the area behind it stays as it was.
    await select(none);
    await area({ panel: "side" });
    const a = start({ "bakers.ticket": one });
    const b = start({ "bakers.ticket": two });
    await select(one);
    await area({ panel: "run", active: "run-terminal", terminals: [a] });
    await select(two);
    await area({ panel: "run", active: "run-terminal", terminals: [b] });
    const shell = start({ "bakers.exec": two, "bakers.opened": "1000" });
    await area({ panel: "run", active: "run-terminal", terminals: [b, shell] });
    run("terminal.kill", { terminal: shell });
    await area({ panel: "run", active: "run-terminal", terminals: [b] });
    await select(none);
    await area({ panel: "side" });
    await select(one);
    await area({ panel: "run", active: "run-terminal", terminals: [a] });
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });

  test("a runner's toast link opens its project in the middle", async () => {
    await loaded();
    run(`bakers.project:${PROJECT}`);
    await waitFor(
      async () => (activeChild(HOME, "center") === "detail-project" ? true : null),
      30_000,
      "the project in front",
    );
    expect(readShared(HOME)["bakers.project"]).toBe(PROJECT);
    expect(overlayOpen()).toBe(false);
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });

  // The shots end a scene's window this way before the next scene.
  test.skipIf(!Bun.which("xdotool"))("an overlay closes the way the shots close it", async () => {
    await loaded();
    const window = xdotool("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
    xdotool("windowfocus", window);
    run("bakers.goto");
    await waitFor(async () => (overlayOpen() ? true : null), 10_000, "the popup", 100);
    await closeOverlays(overlayOpen);
    expect(overlayOpen()).toBe(false);
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });
});
