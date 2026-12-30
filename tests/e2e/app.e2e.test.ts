// The bakers mod in the real Herdr window against the seeded bakers server, nothing stubbed.
// Runs only from tests/e2e/run.ts (bun run test:e2e), which starts both and sets BAKERS_E2E_*;
// a plain `bun test` skips it. Observes no pixels: `herdr-app ls`/`status` and the window's
// shared.json, which Herdr writes from the mod's shared state, and its layout files.
import { describe, expect, test } from "bun:test";
import {
  herdrCli,
  layoutName,
  panelChildren,
  type RunArea,
  readShared,
  runArea,
  statusErrors,
  tabNames,
  waitFor,
} from "./herdr";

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
function start(labels: Record<string, string>): string {
  const args = ["run", "--json", "--bg", "--no-parent", "--cwd", HOME];
  for (const [k, v] of Object.entries(labels)) args.push("--label", `${k}=${v}`);
  const r = herdrCli(HC, env, ...args);
  const address = /\bt\d+\b/.exec(r.text)?.[0];
  if (r.code !== 0 || !address) throw new Error(`hc ${args.join(" ")}: ${r.code} ${r.text}`);
  return address;
}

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

/** Waits until the panel shows the ticket, read in full, in this state. */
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

function xdotool(...args: (string | number)[]): string {
  const r = Bun.spawnSync(["xdotool", ...args.map(String)], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`xdotool ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}

/** The seeded project's open tickets as the server returns them: identifier → state. */
async function openTickets(): Promise<Map<string, string>> {
  const sep = KEY.indexOf(":");
  const t = await fetch(`${URL}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: KEY.slice(0, sep),
      client_secret: KEY.slice(sep + 1),
    }),
  });
  if (!t.ok) throw new Error(`token: HTTP ${t.status}`);
  const { access_token } = (await t.json()) as any;
  const q = new URLSearchParams({
    "filter[p][condition][path]": "project_id.id",
    "filter[p][condition][value]": PROJECT,
    "filter[c][condition][path]": "closed",
    "filter[c][condition][value]": "0",
    "page[limit]": "50",
  });
  const tickets = new Map<string, string>();
  let next: string | null = `${URL}/jsonapi/bb_ticket/bb_ticket?${q}`;
  while (next) {
    const r = await fetch(next, {
      headers: { Authorization: `Bearer ${access_token}`, Accept: "application/vnd.api+json" },
    });
    if (!r.ok) throw new Error(`tickets: HTTP ${r.status}`);
    const doc: any = await r.json();
    for (const d of doc.data) tickets.set(d.attributes.identifier, d.attributes.state);
    next = doc.links?.next?.href ?? null;
  }
  return tickets;
}

describe.skipIf(!HOME)("the bakers mod in the real Herdr window", () => {
  let open = new Map<string, string>();
  let selected = "";
  /** The tickets the window has read in full so far. */
  const read = new Set<string>();

  test("opens the Tickets tab in the bakers layout", async () => {
    // Right after the install Herdr may not have found the mod's folder yet, and refuses.
    await waitFor(
      async () => {
        run("tab.new", { mod: "bakers", props: { view: "ticket.list" }, name: "Tickets" });
        return true;
      },
      10_000,
      "Herdr to open a tab of the mod",
    );
    await waitFor(
      async () => (tabNames(herdr("ls").json).includes("Tickets") ? true : null),
      30_000,
      "the Tickets tab in herdr-app ls",
    );
    const status = herdr("status").json;
    expect(layoutName(status)).toBe("bakers");
    expect(statusErrors(status)).toEqual([]);
  });

  test("lists the seeded project's open tickets", async () => {
    open = await openTickets();
    expect(open.size).toBeGreaterThan(0);
    selected = await waitFor(
      async () => {
        const id = readShared(HOME)["bakers.selected"];
        return typeof id === "string" && open.has(id) ? id : null;
      },
      60_000,
      `bakers.selected in shared.json to be one of ${[...open.keys()].join(", ")}`,
    );
    read.add(selected);
    // The window task publishes it after the same load, possibly a moment later.
    await waitFor(
      async () => {
        const mine: any = readShared(HOME)["bakers.myRuns"];
        return typeof mine?.updated === "number" ? true : null;
      },
      70_000,
      "bakers.myRuns.updated in shared.json",
    );
  });

  test("opens a ticket in the right panel with its server state", async () => {
    expect(selected).not.toBe("");
    // Another open ticket than the list's first row, so the panel has to follow the open.
    const id = [...open.keys()].find((k) => k !== selected) ?? selected;
    read.add(id);
    const want = { id, state: open.get(id) };
    // The mod's own command, which selects the ticket and shows the panel.
    run(`bakers.open:${id}`);
    await waitFor(
      async () => (readShared(HOME)["bakers.selected"] === id ? true : null),
      30_000,
      `bakers.selected in shared.json to be ${id}`,
    );
    // The panel publishes the ticket it draws, read in full from the server: bakers.panelTicket.
    await waitFor(
      async () => {
        const shown: any = readShared(HOME)["bakers.panelTicket"];
        return shown?.id === want.id && shown?.state === want.state ? true : null;
      },
      60_000,
      `bakers.panelTicket in shared.json to be ${JSON.stringify(want)}`,
    );
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });

  // 65 s: longer than the minute after which the window once read every ticket again.
  test("no interval reads the tickets; a run's start and its end each read its one", async () => {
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
    "a ticket chosen in the palette with the keyboard loads in the panel",
    async () => {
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
    await select(none);
    await area({ hidden: true });
    const a = start({ "bakers.ticket": one });
    const b = start({ "bakers.ticket": two });
    await select(one);
    await area({ hidden: false, active: "run-terminal", terminals: [a] });
    await select(two);
    await area({ hidden: false, active: "run-terminal", terminals: [b] });
    const shell = start({ "bakers.exec": two, "bakers.opened": "1000" });
    await area({ hidden: false, active: "run-terminal", terminals: [b, shell] });
    run("terminal.kill", { terminal: shell });
    await area({ hidden: false, active: "run-terminal", terminals: [b] });
    await select(none);
    await area({ hidden: true });
    await select(one);
    await area({ hidden: false, active: "run-terminal", terminals: [a] });
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });

  test("the Projects tab opens on a project the server lists", async () => {
    // The installed layout holds the panel's child that shows a project.
    expect(panelChildren(HOME)).toContain("project");
    run("tab.new", { mod: "bakers", props: { view: "project.list" }, name: "Projects" });
    await waitFor(
      async () => (tabNames(herdr("ls").json).includes("Projects") ? true : null),
      30_000,
      "the Projects tab in herdr-app ls",
    );
    // The list selects its first row once the projects are read.
    await waitFor(
      async () =>
        /^[0-9a-f-]{36}$/.test(String(readShared(HOME)["bakers.project"])) ? true : null,
      60_000,
      "a project's uuid as bakers.project in shared.json",
    );
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });

  test("a runner's toast link opens its project in the panel", async () => {
    const uuid = String(readShared(HOME)["bakers.project"]);
    expect(uuid).toMatch(/^[0-9a-f-]{36}$/);
    run(`bakers.project:${uuid}`);
    await waitFor(
      async () =>
        (readShared(HOME)["bakers.panelShown"] as any)?.child === "project" ? true : null,
      30_000,
      "bakers.panelShown in shared.json to be on project",
    );
    expect(readShared(HOME)["bakers.project"]).toBe(uuid);
    expect(overlayOpen()).toBe(false);
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });
});
