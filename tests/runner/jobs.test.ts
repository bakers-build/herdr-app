// runner/store jobs: starting and stopping a runner, confirmed by the state read back.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { ok, type World, world } from "../fixtures/runners";
import { env, flush, reset } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const projects: any = await import("../../mods/bakers/project/state.js");
const { runnerCall }: any = await import("../../mods/bakers/runner/commands.js");

let w: World;
let now: number;
beforeEach(async () => {
  reset();
  resetMod();
  now = Date.now();
  setSystemTime(new Date(now));
  w = world({ jsonapi: { projects: [{ id: "p1", name: "acme-shop", workspace: null }] } });
  await store.load();
});
afterEach(() => setSystemTime());

const runner = (id: string) => w.runners.find((r) => r.id === id);
const toasts = () => env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0] as any);

/** Lets the window task tick once a second, `s` seconds long. */
async function run(s: number) {
  for (let i = 0; i < s; i++) {
    now += 1000;
    setSystemTime(new Date(now));
    void store.serveJobs();
    await flush(4);
  }
}

test("the calls: here directly, elsewhere through the login shell", () => {
  const r = { folder: "/projects/herdr-app", name: "conductor" };
  expect(runnerCall(r, "start", null)).toEqual({
    cmd: "bakers",
    args: ["runner", "start", "--no-update-check"],
    options: { cwd: "/projects/herdr-app", timeout: 120000 },
  });
  expect(runnerCall({ ...r, name: "qa" }, "stop", null)).toEqual({
    cmd: "bakers",
    args: ["--runner", "qa", "runner", "stop"],
    options: { cwd: "/projects/herdr-app", timeout: 120000 },
  });
  expect(runnerCall(r, "start", "worker")).toEqual({
    cmd: "sh",
    args: [
      "-c",
      'exec "${SHELL:-/bin/sh}" -lic "$0"',
      "cd '/projects/herdr-app' && exec bakers runner start --no-update-check",
    ],
    options: { on: "worker", timeout: 120000 },
  });
});

test("a folder and a name with a space or a quote stay one argument", () => {
  const dir = `${process.env.TMPDIR ?? "/tmp"}/it's a shop ${process.pid}`;
  Bun.spawnSync(["mkdir", "-p", `${dir}/bin`]);
  Bun.write(`${dir}/bin/bakers`, '#!/bin/sh\npwd\nfor a in "$@"; do echo "[$a]"; done\n');
  const { cmd, args } = runnerCall({ folder: dir, name: 'cw "x" o\'neil' }, "start", "worker");
  Bun.spawnSync(["chmod", "+x", `${dir}/bin/bakers`]);
  const r = Bun.spawnSync([cmd, ...args.map((a: string) => a.replace("-lic", "-c"))], {
    env: { PATH: `${dir}/bin:${process.env.PATH}`, SHELL: "/bin/sh" },
  });
  expect(r.stdout.toString().split("\n")).toEqual([
    dir,
    "[--runner]",
    '[cw "x" o\'neil]',
    "[runner]",
    "[start]",
    "[--no-update-check]",
    "",
  ]);
});

test("start: exit 0 and online on a later read is success", async () => {
  store.enqueue("start", "c1");
  expect(store.getRunners().job("c1")).toEqual({ kind: "start", state: "running", error: null });
  await flush();
  expect(w.started).toEqual([]); // the overlay's copy runs nothing
  await run(3);
  expect(w.started.length).toBe(1);
  expect(w.started[0][2]).toEqual({ on: "worker", timeout: 120000 });
  expect(store.getRunners().job("c1")?.state).toBe("running");
  runner("c1").status = "online";
  await run(3);
  expect(store.getRunners().job("c1")).toBeNull();
  expect(store.getRunners().runner("c1").online).toBe(true);
  expect(w.started.length).toBe(1);
});

test("start: exit 1 shows the last output line, without the shell's own noise", async () => {
  w.runner = async () => ({
    code: 1,
    stdout: "",
    stderr:
      "starting\nno heartbeat within 60 s\nbash: no job control in this shell\nbash: cannot set terminal process group (-1): Inappropriate ioctl for device\n",
  });
  store.enqueue("start", "c1");
  await run(1);
  expect(store.getRunners().job("c1")).toEqual({
    kind: "start",
    state: "failed",
    error: "no heartbeat within 60 s",
  });
});

test("start: exit 0 but not online within 30 s fails with that", async () => {
  store.enqueue("start", "c1");
  await run(28);
  expect(store.getRunners().job("c1")?.state).toBe("running");
  await run(5);
  expect(store.getRunners().job("c1")).toMatchObject({
    state: "failed",
    error: "It did not come online within 30 s",
  });
});

test("stop: exit 0 with could not stop fails with that line, and the runner stays online", async () => {
  w.runner = async () => ok("could not stop runner x: stale-pid\n");
  store.enqueue("stop", "c2");
  await run(1);
  expect(w.started).toEqual([
    ["bakers", ["--runner", "qa", "runner", "stop"], { cwd: "/work/acme-shop", timeout: 120000 }],
  ]);
  expect(store.getRunners().job("c2")).toEqual({
    kind: "stop",
    state: "failed",
    error: "could not stop runner x: stale-pid",
  });
  expect(store.getRunners().runner("c2").online).toBe(true);
});

test("stop: accepted stays running past 30 s until the server says offline; a lapsed heartbeat alone does not end it", async () => {
  w.runner = async () => ok("stopped runner x (SIGTERM to pid 7); it writes its own offline\n");
  store.enqueue("stop", "c2");
  await run(40);
  expect(store.getRunners().job("c2")?.state).toBe("running");
  runner("c2").last_seen = new Date(now - 700_000).toISOString();
  await run(4);
  expect(store.getRunners().job("c2")?.state).toBe("running");
  runner("c2").status = "offline";
  await run(3);
  expect(store.getRunners().job("c2")).toBeNull();
  expect(store.getRunners().runner("c2").online).toBe(false);
});

test("toast: one toast with the result, a click opens the runner's project; none without it", async () => {
  await projects.loadChoices();
  store.enqueue("start", "c1", { toast: true });
  runner("c1").status = "online";
  await run(4);
  expect(toasts()).toEqual([
    {
      title: "cw-framework · acme-shop is online",
      level: "success",
      action: { name: "bakers.project:p1" },
    },
  ]);
  env.calls.length = 0;
  w.runner = async () => ({ code: 1, stdout: "", stderr: "no checkout here" });
  runner("c1").status = "offline";
  await store.load();
  store.enqueue("start", "c1", { toast: true });
  await run(3);
  expect(toasts()).toEqual([
    {
      title: "cw-framework · acme-shop did not start",
      body: "no checkout here",
      level: "error",
      action: { name: "bakers.project:p1" },
    },
  ]);
  env.calls.length = 0;
  store.enqueue("start", "c1");
  await run(3);
  expect(toasts()).toEqual([]);
});

test("toast: a runner whose project the user cannot open leads nowhere", async () => {
  store.enqueue("start", "c1", { toast: true });
  runner("c1").status = "online";
  await run(4);
  expect(toasts()).toEqual([{ title: "cw-framework · acme-shop is online", level: "success" }]);
});

test("a second enqueue while one runs does nothing; a failed one can be tried again", async () => {
  store.enqueue("start", "c1");
  await run(1);
  store.enqueue("start", "c1");
  store.enqueue("stop", "c1");
  await run(2);
  expect(w.started.length).toBe(1);
  await run(32);
  expect(store.getRunners().job("c1")?.state).toBe("failed");
  store.enqueue("start", "c1");
  await run(1);
  expect(w.started.length).toBe(2);
});

test("one runner's slow call does not hold up another's", async () => {
  let calls = 0;
  w.runner = () => (++calls === 1 ? new Promise(() => {}) : Promise.resolve(ok("no")));
  store.enqueue("start", "c1");
  await run(1);
  store.enqueue("stop", "c2");
  await run(1);
  expect(store.getRunners().job("c2")?.state).toBe("failed");
  expect(store.getRunners().job("c1")?.state).toBe("running");
});

test("a rejected exec is the error; a call that never answers ends as one", async () => {
  w.runner = async () => {
    throw new Error("worker is unreachable");
  };
  store.enqueue("start", "c1");
  await run(1);
  expect(store.getRunners().job("c1")?.error).toBe("worker is unreachable");
  w.runner = () => new Promise(() => {});
  store.enqueue("start", "c1");
  await run(1);
  now += 151_000;
  await run(1);
  expect(store.getRunners().job("c1")).toMatchObject({
    state: "failed",
    error: "bakers did not answer",
  });
});

test("whyNoStart is checked again when the job runs: a machine gone meanwhile starts nothing", async () => {
  store.enqueue("start", "c1");
  env.machines = [{ name: null, layout: "ready" }];
  await run(2);
  expect(w.started).toEqual([]);
  expect(store.getRunners().job("c1")).toMatchObject({
    state: "failed",
    error: "cw-framework: Not set up in Herdr",
  });
});

test("a failed start is forgotten once the runner is online after all", async () => {
  store.enqueue("start", "c1");
  await run(35);
  expect(store.getRunners().job("c1")?.state).toBe("failed");
  runner("c1").status = "online";
  await store.load();
  expect(store.getRunners().job("c1")).toBeNull();
});

const stopping = async () => {
  w.runner = async () => ok("stopped runner x (SIGTERM to pid 7)\n");
  store.enqueue("stop", "c2");
  await run(4);
  expect(store.getRunners().job("c2")?.state).toBe("running");
};

test("stop: a runner that crashed while stopping ends the job, so it can be started", async () => {
  await stopping();
  runner("c2").last_seen = new Date(now - 700_000).toISOString();
  runner("c2").lease = new Date(now - 600_000).toISOString();
  await run(3);
  expect(store.getRunners().job("c2")).toMatchObject({
    state: "failed",
    error: "It stopped reporting before it was offline",
  });
  expect(store.getRunners().runner("c2").online).toBe(false);
  expect(store.whyNoStart("c2")).toBeNull();
});

test("a job ends when its runner is gone from bakers", async () => {
  await stopping();
  w.runners.splice(1, 1);
  await store.load();
  expect(store.getRunners().job("c2")).toBeNull();
});

test("stop: after ten minutes still online, Stop can be pressed again", async () => {
  await stopping();
  store.enqueue("stop", "c2");
  await run(2);
  expect(w.started.length).toBe(1);
  const { runnerStatus }: any = await import("../../mods/bakers/runner/presenter/detail.js");
  expect(runnerStatus("c2").reason).not.toBeNull();
  now += 600_000;
  setSystemTime(new Date(now));
  runner("c2").last_seen = new Date(now).toISOString();
  runner("c2").lease = new Date(now + 60_000).toISOString();
  await run(3);
  expect(runnerStatus("c2")).toMatchObject({
    busy: "Stopping, it finishes its queued steps",
    reason: null,
  });
  store.enqueue("stop", "c2");
  await run(1);
  expect(w.started.length).toBe(2);
});

const failed = () => store.getRunners().job("c1")?.error;
const PREFLIGHT =
  "warning: Sandbox preflight checks the host only; runtime microsandbox is not checked.\n";

test("start: the CLI's failure on stdout wins over its warnings on stderr", async () => {
  w.runner = async () => ({
    code: 1,
    stdout:
      "runner c1: recorded pid 7 is not running here; starting\nfailed to start runner c1: exited with code 1 before its first heartbeat — see /l.log\n",
    stderr: PREFLIGHT,
  });
  store.enqueue("start", "c1");
  await run(1);
  expect(failed()).toBe(
    "failed to start runner c1: exited with code 1 before its first heartbeat — see /l.log",
  );
});

test("start: a warning is shown only when the CLI said nothing else", async () => {
  w.runner = async () => ({ code: 1, stdout: "", stderr: `no checkout here\n${PREFLIGHT}` });
  store.enqueue("start", "c1");
  await run(1);
  expect(failed()).toBe("no checkout here");
  w.runner = async () => ({ code: 1, stdout: "", stderr: PREFLIGHT });
  store.enqueue("start", "c1");
  await run(1);
  expect(failed()).toBe(PREFLIGHT.trim());
});

test("start: exit 0 but never online keeps what the CLI said", async () => {
  w.runner = async () => ({
    code: 0,
    stdout: "runner c1 already running (pid 7, host cw-framework)\n",
    stderr: PREFLIGHT,
  });
  store.enqueue("start", "c1");
  await run(33);
  expect(failed()).toBe(
    "It did not come online within 30 s. bakers said: runner c1 already running (pid 7, host cw-framework)",
  );
});

test("stop: a note about another runner does not hide why it did not stop", async () => {
  w.runner = async () =>
    ok("could not stop runner c2: stale-pid\nnote: runner c9 also names this checkout\n");
  store.enqueue("stop", "c2");
  await run(1);
  expect(store.getRunners().job("c2")?.error).toBe("could not stop runner c2: stale-pid");
});

test("an overdue stop whose runner reads offline can be followed by a start", async () => {
  await stopping();
  now += 600_000;
  setSystemTime(new Date(now));
  // the heartbeat is recent, only the lease has lapsed: offline, but not silent
  runner("c2").last_seen = new Date(now - 60_000).toISOString();
  runner("c2").lease = new Date(now - 30_000).toISOString();
  await run(3);
  const { runnerStatus }: any = await import("../../mods/bakers/runner/presenter/detail.js");
  expect(runnerStatus("c2")).toMatchObject({ kind: "start", reason: null });
  store.enqueue("start", "c2");
  await run(1);
  expect(store.getRunners().job("c2")).toMatchObject({ kind: "start", state: "running" });
  expect(w.started.at(-1)?.[1]).toContain("start");
});

test("the crash message stays over later loads until the next action or the runner is back", async () => {
  const at = (s: number) => new Date(now + s * 1000).toISOString();
  const crash = async () => {
    await stopping();
    Object.assign(runner("c2"), { last_seen: at(-700), lease: at(-600) });
    await run(3);
    runner("c2").status = "offline"; // the server writes it once the lease is over
    await store.load();
    await store.load();
    expect(store.getRunners().job("c2")?.error).toBe("It stopped reporting before it was offline");
  };
  await crash();
  Object.assign(runner("c2"), { status: "online", last_seen: at(0), lease: at(60) });
  await store.load();
  expect(store.getRunners().job("c2")).toBeNull();
  await crash();
  store.enqueue("start", "c2");
  expect(store.getRunners().job("c2")).toEqual({ kind: "start", state: "running", error: null });
});

test("the machine's identity is read again before the command: another machine starts nothing", async () => {
  w.ids.worker = "someone-else";
  store.enqueue("start", "c1");
  await run(1);
  expect(failed()).toBe("cw-framework: Not set up in Herdr");
  expect(w.started).toEqual([]);
});

test("a machine whose identity cannot be read again starts nothing", async () => {
  const cli = env.exec;
  env.exec = async (c, a, o: any) => {
    if (o?.on === "worker") throw new Error("ssh: timed out");
    return cli(c, a, o);
  };
  store.enqueue("start", "c1");
  await run(1);
  expect(failed()).toBe("cw-framework: which machine this is could not be read: ssh: timed out");
  expect(w.started).toEqual([]);
});
