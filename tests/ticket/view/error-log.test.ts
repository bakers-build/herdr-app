// The error log of a run in the tab Run: from the request to the view.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { list, NOW, plainText, resetMod, ticketWindow } from "../../fixtures/shop";
import {
  click,
  env,
  fetched,
  find,
  findText,
  flush,
  load,
  mount,
  reset,
  texts,
} from "../../harness";

const { all }: any = await import("../../../mods/bakers/core/registry.js");
const store: any = await import("../../../mods/bakers/ticket/store.js");
const logs: any = await import("../../../mods/bakers/run/store.js");

beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
});
afterEach(() => {
  setSystemTime();
});

const at = (min: number) => new Date(NOW - min * 60000).toISOString();
const run = (id: string, min: number, o: any = {}) => ({
  id,
  number: Number(id.slice(1)),
  state: "failed",
  step: "working",
  agent: "claude",
  started_at: at(min),
  ended_at: at(min - 10),
  closed: true,
  error_bytes: 21,
  ...o,
});
const TEXT = "Error: the made-up worktree is missing\n  at start\n";

/** SHOP-56 with these runs; `answers`: what each run's log route answers. */
async function open(runs: any[], answers: Record<string, () => any> = {}) {
  const w = await ticketWindow("SHOP-56", {
    jsonapi: {
      tickets: list.map((t: any) => (t.id === "u56" ? { ...t, runs } : t)),
      logs: answers,
    },
  });
  const side = () => w.side("ticket.runs");
  return {
    side,
    /** What the part says; null without one. */
    part: (id: string) => {
      const part = find(side(), `run-log-${id}`);
      return part ? texts(part) : null;
    },
    fold: async (id: string) => {
      click(find(side(), `run-${id}`));
      await flush();
    },
  };
}
const asked = () => fetched().filter((u) => u.includes("/log/"));
const LOG = (id: string) => `https://bakers.test/_bakers-api/run/${id}/log/error_log`;
const log = (text = TEXT) => plainText(200, text);

test("the newest run failed: it is unfolded by itself and shows its error log", async () => {
  let sent: any;
  const w = await open([run("r1", 300), run("r2", 120)], {
    r2: (...[opts]: any[]) => {
      sent = opts.headers;
      return log();
    },
  });
  expect(find(w.side(), "run-facts-r2")).toBeDefined();
  expect(w.part("r2")).toEqual([
    "Error log",
    "Copy",
    "Error: the made-up worktree is missing",
    "  at start",
  ]);
  expect(asked()).toEqual([LOG("r2")]);
  expect(sent.Authorization).toBe("Bearer t0k3n");
});

test("an older failed run's log is read when it is unfolded, and only once", async () => {
  const w = await open([run("r1", 300), run("r2", 120, { state: "done", error_bytes: null })], {
    r1: () => log(),
  });
  expect(asked()).toEqual([]);
  expect(w.part("r1")).toBeNull();
  await w.fold("r1");
  expect(w.part("r1")).toContain("Error: the made-up worktree is missing");
  await w.fold("r1");
  expect(w.part("r1")).toBeNull();
  await w.fold("r1");
  expect(w.part("r1")).toContain("  at start");
  store.requestTicket("SHOP-56");
  await store.serveRequested();
  await flush();
  expect(asked()).toEqual([LOG("r1")]);
});

test("the tab made anew, as after a change of the layout, shows the log without a second request", async () => {
  await open([run("r2", 120)], { r2: () => log() });
  const again = mount(await load("bakers/main.js"), { view: "ticket.runs" });
  await flush();
  expect(texts(find(again.render(), "run-log-r2"))).toContain("  at start");
  expect(asked()).toEqual([LOG("r2")]);
});

test("the start and the lists ask for no log, also when a listed ticket has a failed run", async () => {
  await ticketWindow(null, {
    jsonapi: {
      tickets: list.map((t: any) => (t.id === "u56" ? { ...t, runs: [run("r2", 120)] } : t)),
    },
  });
  await store.getStore().refresh();
  await flush();
  expect(asked()).toEqual([]);
});

test("a run that was folded by hand stays folded when its ticket is read again", async () => {
  const w = await open([run("r2", 120)], { r2: () => log() });
  await w.fold("r2");
  store.requestTicket("SHOP-56");
  await store.serveRequested();
  await flush();
  expect(find(w.side(), "run-facts-r2")).toBeUndefined();
});

test("while it is read the part says so, and other runs still unfold", async () => {
  const w = await open([run("r1", 300, { error_bytes: null }), run("r2", 120)], {
    r2: () => new Promise(() => {}),
  });
  expect(w.part("r2")).toEqual(["Error log", "Reading the error log..."]);
  await w.fold("r1");
  expect(find(w.side(), "run-facts-r1")).toBeDefined();
});

test("no log and no access have words of their own", async () => {
  const w = await open([run("r1", 300), run("r2", 120)], {
    r1: () => plainText(403),
    r2: () => plainText(204),
  });
  await w.fold("r1");
  expect(w.part("r2")).toEqual(["Error log", "No error log"]);
  expect(w.part("r1")).toEqual(["Error log", "You may see this run but not its logs."]);
});

test("a failed read says so, whatever went wrong; Retry reads again", async () => {
  const wrong: (() => any)[] = [
    () => plainText(500),
    () => plainText(401),
    () => Promise.reject(new Error("down")),
  ];
  for (const first of wrong) {
    reset();
    resetMod();
    let answer = first;
    const w = await open([run("r2", 120)], { r2: () => answer() });
    expect(w.part("r2")).toEqual(["Error log", "The error log could not be read.", "Retry"]);
    answer = () => log();
    click(find(find(w.side(), "run-log-r2"), "retry"));
    await flush();
    expect(w.part("r2")).toContain("  at start");
  }
});

test("a failed read stands above the text read before, which can still be copied", async () => {
  let answer = () => log();
  const going = { state: "running", ended_at: null, closed: false };
  const w = await open([run("r2", 30, going)], { r2: () => answer() });
  await w.fold("r2");
  answer = () => plainText(500);
  await w.fold("r2");
  await w.fold("r2");
  expect(w.part("r2")).toEqual([
    "Error log",
    "Copy",
    "The error log could not be read.",
    "Retry",
    "Error: the made-up worktree is missing",
    "  at start",
  ]);
  click(findText(w.side(), "Copy"));
  expect(env.calls.find((c) => c.fn === "clipboard")?.args).toEqual([TEXT]);
});

test("a read without an answer fails after 30 s", async () => {
  const w = await open([run("r2", 120)], { r2: () => new Promise(() => {}) });
  setSystemTime(new Date(NOW + 30_000));
  all("window.task")
    .find((t: any) => t.id === "run.watch")
    .run();
  expect(w.part("r2")).toContain("The error log could not be read.");
});

test("through an older bakers CLI the part says that it cannot be read there", async () => {
  const w = await open([run("r2", 120)], { r2: () => log() });
  const { hold } = logs;
  hold(null);
  hold("SHOP-56");
  const api: any = await import("../../../mods/bakers/core/api.js");
  api._resetForTests();
  env.exec = async () => ({ code: 1, stdout: "", stderr: "unknown command 'auth'" });
  logs.readLog({ uuid: "r2", state: "failed" });
  await flush();
  expect(w.part("r2")).toEqual([
    "Error log",
    "The error log cannot be read with this bakers CLI. Update it first.",
  ]);
});

test("any run with a log shows it; a failed one of size 0 says there is none, without a request", async () => {
  const w = await open(
    [
      run("r1", 300, { state: "cancelled" }),
      run("r2", 200, { state: "done", error_bytes: null }),
      run("r3", 120, { error_bytes: 0 }),
    ],
    { r1: () => log() },
  );
  expect(w.part("r3")).toEqual(["Error log", "No error log"]);
  await w.fold("r2");
  expect(w.part("r2")).toBeNull();
  await w.fold("r1");
  expect(w.part("r1")).toContain("  at start");
  expect(asked()).toEqual([LOG("r1")]);
});

test("a server that does not tell the size is asked for a failed run's log, for no other", async () => {
  const unknown = { error_bytes: undefined };
  const w = await open([run("r1", 300, { ...unknown, state: "done" }), run("r2", 120, unknown)], {
    r2: () => log(),
  });
  await w.fold("r1");
  expect(w.part("r1")).toBeNull();
  expect(w.part("r2")).toContain("  at start");
  expect(asked()).toEqual([LOG("r2")]);
});

test("a long log shows its end and says so; Copy takes all of it, without color codes", async () => {
  const lines = Array.from({ length: 5310 }, (_, i) => `line ${i + 1}`);
  const w = await open([run("r2", 120)], {
    r2: () => log(lines.map((l) => `\x1b[31m${l}\x1b[0m\r\n`).join("")),
  });
  const shown = w.part("r2") ?? [];
  expect(shown.slice(0, 4)).toEqual([
    "Error log",
    "Copy",
    "The end of the log: 200 of 5,310 lines. Copy takes all of it.",
    "line 5111",
  ]);
  expect(shown).toHaveLength(203);
  expect(env.scrolls.at(-1)).toBe(200); // below the last line
  click(findText(w.side(), "Copy"));
  expect(env.calls.find((c) => c.fn === "clipboard")?.args).toEqual([`${lines.join("\n")}\n`]);
});

test("the end is scrolled to when it comes and when the run is unfolded again, not with every draw", async () => {
  const w = await open([run("r2", 120)], { r2: () => log() });
  w.side();
  w.side();
  expect(env.scrolls).toEqual([2]);
  await w.fold("r2");
  w.side();
  await w.fold("r2");
  w.side();
  expect(env.scrolls).toEqual([2, 2]);
});

test("every unfolded log has a scroll position of its own, which a folded run gives back", async () => {
  const runs = Array.from({ length: 8 }, (_, i) => run(`r${i + 1}`, 300 - 20 * i));
  const w = await open(runs, Object.fromEntries(runs.map((r) => [r.id, () => log()])));
  for (const r of runs.slice(0, -1)) await w.fold(r.id);
  const handles = () =>
    runs
      .map((r) => find(w.side(), `run-log-${r.id}-text`)?.calls.track_scroll?.[0])
      .filter(Boolean);
  expect(new Set(handles()).size).toBe(8);
  await w.fold("r3");
  await w.fold("r3");
  expect(new Set(handles()).size).toBe(8);
});

test("a run that fails while its ticket is open is unfolded and read without a Refresh", async () => {
  const runs: any[] = [
    run("r1", 30, { state: "running", ended_at: null, closed: false, error_bytes: null }),
  ];
  const w = await open(runs, { r1: () => log() });
  expect(find(w.side(), "run-facts-r1")).toBeUndefined();
  const round = async (o: any) => {
    Object.assign(runs[0], o, { changed: new Date(Date.now() + 1000).toISOString() });
    const { invalidate, serve }: any = await import("../../../mods/bakers/core/stale.js");
    invalidate("tickets");
    setSystemTime(new Date(Date.now() + 1000));
    await serve();
    await flush();
  };
  await round({ state: "failed", ended_at: at(0), closed: true });
  expect(w.part("r1")).toEqual(["Error log", "No error log"]);
  expect(asked()).toEqual([]);
  await round({ error_bytes: 21 }); // the runner writes the log after the end
  expect(w.part("r1")).toContain("  at start");
  expect(asked()).toEqual([LOG("r1")]);
});

test("nothing of a log leaves the memory: no shared value, notice, file or command has it", async () => {
  const w = await open([run("r1", 300), run("r2", 120)], {
    r1: () => plainText(500, "MARKER"),
    r2: () => log("MARKER\n"),
  });
  await w.fold("r1");
  expect(w.part("r2")).toContain("MARKER");
  expect(JSON.stringify([env.shared, env.calls, env.files])).not.toContain("MARKER");
  expect(texts(w.side()).filter((t) => t.includes("MARKER"))).toHaveLength(1);
});

test("another ticket's runs are folded and their logs not kept", async () => {
  const w = await open([run("r2", 120)], { r2: () => log() });
  expect(w.part("r2")).toContain("  at start");
  env.shared["bakers.selected"] = "SHOP-57";
  const { signal }: any = await import("../../../mods/bakers/core/signal.js");
  signal();
  await flush();
  expect(logs.logOf("r2")).toBeNull();
});
