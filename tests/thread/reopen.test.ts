// Reopening a resolved thread: sent once, under way until the list tells, refused in bakers' words.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { read, reread, thread } from "../fixtures/threads";
import { cx, env, flush, reset, retire, tools } from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { takeWork }: any = await import("../../mods/bakers/core/signal.js");
const { threadGroups }: any = await import("../../mods/bakers/thread/presenter/groups.js");
const { threadMenu }: any = await import("../../mods/bakers/thread/presenter/menu.js");
const ops: any = await import("../../mods/bakers/thread/operations/thread.js");
const store: any = await import("../../mods/bakers/thread/store.js");

const START = Date.now();
beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(START));
});
afterEach(() => setSystemTime());

const sent = () => tools().filter(([t]) => t === "bakers_thread_resume");
const run = (n: number, state: string, o: any = {}) => ({
  id: `r${n}`,
  n,
  state,
  closed: true,
  ...o,
});
const ended = (...runs: any[]) => thread("a", "ended", { runs });
const taken = { bakers_thread_resume: { uuid: "a", state: "waiting" } };

test("two presses send one resume; it is under way until the list shows it waiting", async () => {
  const threads = [ended(run(1, "cancelled"))];
  await read(threads, taken);
  await Promise.all([perform(["thread.reopen", "a"]), perform(["thread.reopen", "a"])]);
  expect(sent()).toEqual([["bakers_thread_resume", { thread: "a" }]]);
  // bakers took it, the list still says ended
  await reread();
  expect(ops.isReopening("a")).toBe(true);
  await perform(["thread.reopen", "a"]);
  expect(sent()).toHaveLength(1);
  threads[0] = thread("a", "waiting", { runs: [run(1, "cancelled")] });
  await reread();
  expect(ops.isReopening("a")).toBe(false);
});

test("it is visible from the press on, also when its group is closed", async () => {
  await read([ended(run(1, "cancelled"))], taken);
  const pressed = perform(["thread.reopen", "a"]);
  expect([ops.isReopening("a"), store.isRevealed("a")]).toEqual([true, true]);
  await pressed;
});

test("refused: bakers' sentence is kept and the thread stays as it was", async () => {
  const threads = [ended(run(1, "cancelled"))];
  await read(threads, { bakers_thread_resume: new Error("A ticket took over its branch.") });
  const before = store.threadOf("a");
  await perform(["thread.reopen", "a"]);
  expect(ops.isReopening("a")).toBe(false);
  expect(ops.whyNotReopened("a")).toBe("A ticket took over its branch.");
  await reread();
  expect(store.threadOf("a")).toEqual(before);
  // once it went on elsewhere, the old refusal says nothing any more
  threads[0] = ended(run(1, "cancelled"), run(2, "done"));
  await reread();
  expect(ops.whyNotReopened("a")).toBeNull();
});

test("ended again with another run: no longer under way, and the second reason shows", async () => {
  const threads = [ended(run(1, "failed"))];
  const reasons = ["No agent x", "Update the runner"];
  await read(threads, { ...taken, bakers_thread_read: () => ({ reason: reasons.shift() }) });
  expect(store.reasonFor("a")).toBe("No agent x");
  await perform(["thread.reopen", "a"]);
  threads[0] = ended(run(1, "failed"), run(2, "failed"));
  await reread();
  expect(ops.isReopening("a")).toBe(false);
  expect(store.reasonFor("a")).toBe("Update the runner");
});

test("resolved and reopened a second time, it is sent again", async () => {
  const threads = [ended(run(1, "cancelled"))];
  await read(threads, taken);
  await perform(["thread.reopen", "a"]);
  threads[0] = thread("a", "running", { runs: [run(1, "cancelled"), run(2, "running")] });
  await reread();
  threads[0] = ended(run(1, "cancelled"), run(2, "cancelled"));
  await reread();
  await perform(["thread.reopen", "a"]);
  expect(sent()).toHaveLength(2);
});

// Nobody asks isReopening in between: the read itself has to end the move. A resume makes no run until the
// runner claims it, so the thread ends with the run it had.
test("resolved before a run was claimed: it is resolved, and can be reopened and deleted", async () => {
  // the oldest is the conversation in the middle, which stands in no group
  const main = thread("main", "running", { created: "2026-01-01T00:00:00Z" });
  const threads = [ended(run(1, "cancelled")), main];
  await read(threads, taken);
  await perform(["thread.reopen", "a"]);
  threads[0] = thread("a", "waiting", { runs: [run(1, "cancelled")] });
  await reread();
  threads[0] = ended(run(1, "cancelled"));
  await reread();
  const groups = threadGroups("p1").map((g: any) => [g.id, g.count]);
  expect(groups).toEqual([["resolved", 1]]);
  const reasons = threadMenu(store.threadOf("a")).map((i: any) => [i.label, i.reason]);
  expect(reasons).toEqual([
    ["Reopen", null],
    ["Delete...", null],
  ]);
  await perform(["thread.reopen", "a"]);
  expect(sent()).toHaveLength(2);
});

test("shown waiting and resolved before bakers' answer came: it is not under way again", async () => {
  const answer = Promise.withResolvers<any>();
  const threads = [ended(run(1, "cancelled"))];
  await read(threads, { bakers_thread_resume: () => answer.promise });
  const pressed = perform(["thread.reopen", "a"]);
  threads[0] = thread("a", "waiting", { runs: [run(1, "cancelled")] });
  await reread();
  threads[0] = ended(run(1, "cancelled"));
  await reread();
  expect(ops.isReopening("a")).toBe(true); // the call is still open
  answer.resolve({ uuid: "a", state: "waiting" });
  await pressed;
  expect(ops.isReopening("a")).toBe(false);
});

test("a refusal stays forgotten when the thread ends again with the run it had", async () => {
  const threads = [ended(run(1, "cancelled"))];
  await read(threads, { bakers_thread_resume: new Error("A ticket took over its branch.") });
  await perform(["thread.reopen", "a"]);
  threads[0] = thread("a", "waiting", { runs: [run(1, "cancelled")] }); // reopened elsewhere
  await reread();
  threads[0] = ended(run(1, "cancelled"));
  await reread();
  expect(ops.whyNotReopened("a")).toBeNull();
});

test("what the list never shows can be tried again after 60 s", async () => {
  await read([ended(run(1, "cancelled"))], taken);
  await perform(["thread.reopen", "a"]);
  setSystemTime(new Date(START + 59_000));
  expect(ops.isReopening("a")).toBe(true);
  setSystemTime(new Date(START + 61_000));
  expect(ops.isReopening("a")).toBe(false);
});

test("chosen in a menu, which closes at once, the call still comes to its end", async () => {
  await read([ended(run(1, "cancelled"))], taken);
  takeWork(cx()); // the status block is there
  env.props = { overlay: "overlay-1" };
  void perform(["thread.reopen", "a"], cx("menu"));
  retire("menu");
  expect(sent()).toEqual([]);
  env.props = {};
  takeWork(cx());
  await flush(4);
  expect(sent()).toHaveLength(1);
});

test("one that failed between two reads is in sight, also after its group was closed meanwhile", async () => {
  const threads = [ended(run(1, "cancelled"))];
  await read(threads, taken);
  await perform(["thread.reopen", "a"]);
  await perform(["thread.group", "resolved"]);
  expect(store.isRevealed("a")).toBe(false);
  threads[0] = ended(run(1, "cancelled"), run(2, "failed"));
  await reread();
  expect(store.isRevealed("a")).toBe(true);
});
