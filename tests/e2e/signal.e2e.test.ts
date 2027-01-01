// What changed elsewhere shows by itself, in the real Herdr window against the seeded server: after the
// file a runner touches in its checkout, also what was deleted, and after the end of a run's terminal. The tree's search
// finds only what the window has read, so Enter in it tells whether a ticket is there. Runs only from
// tests/e2e/run.ts, where xdotool is installed.
import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrCli, readShared, statusErrors, waitFor, xdotool } from "./herdr";
import { E2E_SERVER } from "../server/bakers-server";
import { drushScript } from "../server/prepare";
import { CHECKOUT, MACHINE_ID, openTickets, startTerminal } from "./session";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const env = process.env as Record<string, string>;
const server = {
  url: env.BAKERS_E2E_URL ?? "",
  key: env.BAKERS_E2E_KEY ?? "",
  project: env.BAKERS_E2E_PROJECT ?? "",
};

const herdr = (...args: string[]) => herdrCli(BIN, env, ...args);
function run(command: string, args?: object) {
  const r = herdr("do", command, ...(args ? [JSON.stringify(args)] : []));
  if (r.code !== 0) throw new Error(`herdr-app do ${command}: ${r.text}`);
}
const selected = () => readShared(HOME)["bakers.selected"];

/** Creates a ticket as someone outside the window does; returns its identifier. */
async function createElsewhere(title: string): Promise<string> {
  const before = await openTickets(server);
  const fields = { project: server.project, workflow: "bb_work", title, type: "chore" };
  const data = JSON.stringify(fields);
  const r = Bun.spawnSync(["bakers", "tools", "bakers_ticket_create", "--data", data], {
    env,
    stderr: "pipe",
  });
  if (r.exitCode !== 0) throw new Error(`bakers_ticket_create: ${r.stdout}${r.stderr}`);
  const made = [...(await openTickets(server)).keys()].find((id) => !before.has(id));
  if (!made) throw new Error(`no new open ticket after ${r.stdout}`);
  return made;
}

/** Enter in the tree's search: opens the first ticket the window knows by this title. */
async function search(title: string) {
  run("bakers.tickets"); // the keyboard to the tree
  await Bun.sleep(700);
  xdotool("key", "Escape"); // an earlier search
  xdotool("key", "slash");
  xdotool("type", "--delay", 30, title);
  await Bun.sleep(300);
  xdotool("key", "Return");
  await Bun.sleep(300);
}

describe.skipIf(!HOME || !Bun.which("xdotool"))("what changed elsewhere", () => {
  beforeAll(async () => {
    const ready = () => {
      const shared: any = readShared(HOME);
      return shared["bakers.myRuns"]?.updated && shared["bakers.machineIds"]?.[""] === MACHINE_ID;
    };
    await waitFor(async () => ready() || null, 70_000, "the tickets and this computer's machine");
    // The checkouts are looked at every 5 s, once the runners are known.
    await Bun.sleep(8000);
    const window = xdotool("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
    xdotool("windowfocus", window);
  }, 90_000);

  afterEach(() => {
    xdotool("key", "Escape");
    expect(statusErrors(herdr("status").json)).toEqual([]);
  });

  /** The ticket is not known, and is some 5 s after `cause`. */
  async function comesWith(id: string, title: string, cause: () => void) {
    await Bun.sleep(3000);
    await search(title);
    expect(selected()).not.toBe(id);
    cause();
    await Bun.sleep(5000);
    await search(title);
    expect(selected()).toBe(id);
  }

  /** What a runner does after a write. */
  const touch = () => writeFileSync(join(CHECKOUT, ".bakers", "ui-refresh"), String(Date.now()));

  test("a ticket created elsewhere shows after the runner's signal", async () => {
    const title = "signalled zebra";
    const id = await createElsewhere(title);
    await comesWith(id, title, touch);
  });

  test("a ticket deleted elsewhere goes after the runner's signal, without Refresh", async () => {
    const [stays, goes] = ["lasting heron", "deleted walrus"];
    const other = await createElsewhere(stays);
    const id = await createElsewhere(goes);
    await comesWith(id, goes, touch);
    await search(stays);
    expect(selected()).toBe(other);
    drushScript(E2E_SERVER.name, "delete.php", id, "delete");
    touch();
    await Bun.sleep(5000);
    await search(goes);
    expect(selected()).toBe(other);
  });

  test("a run's terminal that ends has the tickets asked", async () => {
    const [some] = [...(await openTickets(server)).keys()];
    const terminal = startTerminal(
      { core: env.BAKERS_E2E_HC, env, home: HOME },
      {
        "bakers.ticket": some,
      },
    );
    let live = true;
    const kill = () => {
      if (live) run("terminal.kill", { terminal });
      live = false;
    };
    try {
      await Bun.sleep(3000); // its start asked too
      const title = "terminal okapi";
      await comesWith(await createElsewhere(title), title, kill);
    } finally {
      kill();
    }
  });
});
