// The error logs of the open ticket's runs (run/store.js): when one is asked for and what is kept of it.
import { beforeEach, expect, test } from "bun:test";
import { cli, env, fetched, flush, reset } from "../harness";

const api: any = await import("../../mods/bakers/core/api.js");
const store: any = await import("../../mods/bakers/run/store.js");
const { all }: any = await import("../../mods/bakers/core/registry.js");
const { version }: any = await import("../../mods/bakers/core/signal.js");

const ended = { uuid: "r1", state: "failed" };
const going = { uuid: "r1", state: "running" };
const answer = (status: number, text = "") => ({
  status,
  ok: status < 400,
  text: async () => text,
});

beforeEach(() => {
  reset();
  api._resetForTests();
  store._resetForTests();
  cli({});
  env.fetch = async () => answer(200, "Error: no\n");
  store.hold("SHOP-1");
});

const phase = () => store.logOf("r1")?.phase;
async function read(run: any, o?: any) {
  store.readLog(run, o);
  await flush(5);
}

test("the log is asked for on its own route; whoever draws it hears that it came", async () => {
  expect(store.logOf("r1")).toBeNull();
  const before = version();
  store.readLog(ended);
  expect(phase()).toBe("reading");
  await flush(5);
  expect(fetched()).toEqual(["https://bakers.test/_bakers-api/run/r1/log/error_log"]);
  expect(store.logOf("r1")).toMatchObject({
    phase: "text",
    text: "Error: no\n",
    end: { lines: ["Error: no"], cut: null },
  });
  expect(version()).toBe(before + 1);
});

test("the log of an ended run is read once, also when asked again", async () => {
  await read(ended);
  await read(ended);
  await read(ended, { again: true });
  expect(fetched()).toHaveLength(1);
});

test("one request at a time", async () => {
  store.readLog(ended);
  await read(ended, { again: true });
  expect(fetched()).toHaveLength(1);
});

test("a run that goes on is read again when asked and once it has ended; its text stays meanwhile", async () => {
  await read(going);
  await read(going);
  expect(fetched()).toHaveLength(1);
  store.readLog(going, { again: true });
  expect(phase()).toBe("text");
  await flush(5);
  expect(fetched()).toHaveLength(2);
  await read(ended);
  await read(ended);
  expect(fetched()).toHaveLength(3);
});

test("a failed read keeps the text read before, also while it is read once more", async () => {
  await read(going);
  env.fetch = async () => answer(500);
  await read(going, { again: true });
  const kept = { text: "Error: no\n", end: { lines: ["Error: no"], cut: null } };
  expect(store.logOf("r1")).toMatchObject({ phase: "failed", ...kept });
  store.readLog(going, { again: true });
  expect(store.logOf("r1")).toMatchObject({ phase: "text", ...kept });
  await flush(5);
  expect(phase()).toBe("failed");
});

test("no log, no access and a failure are told apart; only asking again reads after a failure", async () => {
  env.fetch = async () => answer(204);
  await read(ended);
  expect(phase()).toBe("none");
  for (const [status, name] of [
    [403, "denied"],
    [500, "failed"],
  ] as const) {
    store._resetForTests();
    env.fetch = async () => answer(status);
    await read(ended);
    expect(phase()).toBe(name);
  }
  const before = fetched().length;
  await read(ended);
  expect(fetched()).toHaveLength(before);
  env.fetch = async () => answer(200, "x");
  await read(ended, { again: true });
  expect(phase()).toBe("text");
});

test("a CLI that hands out no token cannot read it", async () => {
  env.exec = async () => ({ code: 1, stdout: "", stderr: "unknown command 'auth'" });
  await read(ended);
  expect(phase()).toBe("no-sign-in");
  expect(fetched()).toEqual([]);
});

test("an answer after the ticket was left is dropped, and so is what was read", async () => {
  await read(ended);
  store.hold("SHOP-1");
  expect(phase()).toBe("text");
  store.hold("SHOP-2");
  expect(store.logOf("r1")).toBeNull();
  store.readLog(ended);
  store.hold("SHOP-1");
  await flush(5);
  expect(store.logOf("r1")).toBeNull();
});

test("a read without an answer for 30 s has failed, told by the window's task; its late answer is dropped", async () => {
  let late: (r: any) => void = () => {};
  env.fetch = () => new Promise((ok) => (late = ok));
  store.readLog(ended);
  await flush(5);
  const watch = all("window.task").find((t: any) => t.id === "run.watch");
  watch.run();
  expect(phase()).toBe("reading");
  const before = version();
  store.expireLogs(Date.now() + 30_000);
  expect(phase()).toBe("failed");
  expect(version()).toBe(before + 1);
  late(answer(200, "late"));
  await flush(5);
  expect(phase()).toBe("failed");
});
