// ticket/changes: whether a ticket read again is the same, and what Recently closed takes of a round.
import { expect, test } from "bun:test";
import "../harness";

const { createGone, lacksEnd, mergeClosed, mergeComments, relationMoved, sameRow }: any =
  await import("../../mods/bakers/ticket/changes.js");

const run = (uuid: string, o: any = {}) => ({
  uuid,
  state: "running",
  agent: "claude",
  number: 1,
  step: null,
  started_at: "2026-12-31T10:00:00Z",
  ended_at: null,
  closed: false,
  owner: "u-me",
  executor: null,
  ...o,
});
const row = (o: any = {}) => ({
  id: "u1",
  identifier: "SHOP-1",
  title: "Pay",
  state: "working",
  labels: ["a", "b"],
  frozen: false,
  frozen_at: null,
  closed: false,
  closed_date: null,
  changed: "2026-12-31T10:00:00Z",
  assignee: null,
  claim_machine: null,
  runner: "c1",
  project: "p1",
  type: "bug",
  blockers: ["x", "y"],
  runs: [run("r1"), run("r2")],
  ...o,
});

test("a run's executor is no difference, nor what only a full read knows", () => {
  const read = row({ runs: [run("r1", { executor: "orca" }), run("r2")], workflow: "bb_work" });
  expect(sameRow(row(), read)).toBe(true);
  expect(sameRow(read, row())).toBe(true);
});

test("the size of a run's error log, which only a full read knows, is no difference", () => {
  const read = row({ runs: [run("r1", { error_bytes: 21 }), run("r2", { error_bytes: 0 })] });
  const listed = row({ runs: [run("r1", { error_bytes: null }), run("r2")] });
  expect(sameRow(listed, read)).toBe(true);
  expect(sameRow(read, listed)).toBe(true);
});

test("an error log that came after the end is missed", () => {
  const ended = run("r1", { state: "failed", closed: true, error_bytes: 0 });
  expect(lacksEnd([ended], [ended])).toBe(false);
  expect(lacksEnd([ended], [{ ...ended, error_bytes: 21 }])).toBe(true);
});

test("labels, blockers or runs in another order are none", () => {
  const other = row({ labels: ["b", "a"], blockers: ["y", "x"], runs: [run("r2"), run("r1")] });
  expect(sameRow(row(), other)).toBe(true);
});

test("ended runs make no other row", () => {
  const ended = [run("r0", { state: "done", closed: true }), run("r9", { state: "expired" })];
  const other = row({ runs: [...ended, run("r1"), run("r2")] });
  expect(sameRow(row(), other)).toBe(true);
  expect(sameRow(other, row())).toBe(true);
});

test("a run's state is one, and so is any fact of the row", () => {
  expect(sameRow(row(), row({ runs: [run("r1", { state: "done" }), run("r2")] }))).toBe(false);
  expect(sameRow(row(), row({ runs: [run("r1")] }))).toBe(false);
  for (const o of [
    { title: "Other" },
    { labels: ["a"] },
    { changed: "2026-12-31T10:00:09Z" },
    { closed: true },
    { claim_machine: "m1" },
  ])
    expect(sameRow(row(), row(o))).toBe(false);
});

const at = (day: number) => `2026-12-${day}T10:00:00Z`;
const record = (uuid: string, day: number, o: any = {}) => ({
  uuid,
  closed: true,
  closedDate: at(day),
  project: "p1",
  ...o,
});
const uuids = (rows: any[]) => rows.map((r) => r.uuid);
const HELD = [record("a", 20), record("b", 15)];

test("a ticket closed now stands first", () => {
  expect(uuids(mergeClosed(HELD, [record("c", 30)], "p1"))).toEqual(["c", "a", "b"]);
});

test("one held is replaced, a reopened one goes", () => {
  const changed = [record("a", 20, { title: "New" }), record("b", 15, { closed: false })];
  const rows = mergeClosed(HELD, changed, "p1");
  expect(uuids(rows)).toEqual(["a"]);
  expect(rows[0].title).toBe("New");
});

test("another project's stays out; without a project every one counts", () => {
  const other = [record("c", 30, { project: "p2" })];
  expect(uuids(mergeClosed(HELD, other, "p1"))).toEqual(["a", "b"]);
  expect(uuids(mergeClosed(HELD, other, undefined))).toEqual(["c", "a", "b"]);
});

test("one that belongs on a page not read yet waits for that page", () => {
  const old = [record("c", 10)];
  expect(uuids(mergeClosed(HELD, old, "p1", true))).toEqual(["a", "b"]);
  expect(uuids(mergeClosed(HELD, old, "p1", false))).toEqual(["a", "b", "c"]);
});

test("comments: a new one joins by its time, an edited one is replaced, the same change nothing", () => {
  const c = (id: string, day: number, body = "x") => ({ id, created: at(day), body, loaded: true });
  const before = [c("a", 10), c("b", 12)];
  expect(mergeComments(before, [c("b", 12)])).toBe(before);
  const after = mergeComments(before, [c("d", 11), c("b", 12, "edited"), { id: "e", body: "" }]);
  expect(after.map((x: any) => [x.id, x.body])).toEqual([
    ["a", "x"],
    ["d", "x"],
    ["b", "edited"],
  ]);
  expect(after[0]).toBe(before[0]);
});

test("what only a ticket's own read knows of a run makes no other row", () => {
  const run = { uuid: "r1", state: "running", runner: "c1" };
  const row = {
    id: "w1",
    runs: [{ ...run, executor: null, folder: null, runtime: null, machine: null }],
  };
  const own = { executor: "herdr-core", folder: "/work/shop", runtime: "host", machine: "m1" };
  expect(sameRow(row, { id: "w1", runs: [{ ...run, ...own }] })).toBe(true);
  expect(sameRow(row, { id: "w1", runs: [{ ...run, runner: "c2" }] })).toBe(false);
});

test("what is gone is kept out of the answers of reads that began before, and then forgotten", () => {
  const gone = createGone();
  const held = [{ id: "c1" }, { id: "c2" }];
  gone.begin(1);
  gone.begin(2);
  gone.add(["c2"], 3);
  gone.begin(4);
  expect(gone.left(held, 2)).toEqual([{ id: "c1" }]);
  expect(gone.left(held, 4)).toBe(held);
  gone.end(2);
  expect(gone.left(held, 1)).toEqual([{ id: "c1" }]); // the first may still answer
  gone.end(1);
  expect(gone.left(held, 1)).toBe(held);
});

test("what is gone while nothing is read is not kept", () => {
  const gone = createGone();
  const held = [{ id: "c1" }];
  gone.add(["c1"], 1);
  expect(gone.left(held, 0)).toBe(held);
});

test("relationMoved: whether a row tells something else of a ticket's relations than it shows", () => {
  const rel = (uuid: string, state: string) => ({ uuid, identifier: uuid, title: "Pay", state });
  const ticket = {
    id: "t",
    blockedBy: [rel("a", "plan"), rel("x", "done")],
    blocks: [rel("b", "plan")],
  };
  const moved = (o: any) => relationMoved(ticket, row({ blockers: [], ...o }));
  expect(moved({ id: "a", state: "plan" })).toBe(false);
  expect(moved({ id: "x", state: "done", closed: true })).toBe(false);
  expect(moved({ id: "b", state: "plan", blockers: ["t"] })).toBe(false);
  expect(moved({ id: "z" })).toBe(false);
  expect(moved({ id: "a", state: "done" })).toBe(true);
  expect(moved({ id: "a", state: "plan", title: "Pay twice" })).toBe(true);
  expect(moved({ id: "b", state: "plan", blockers: [] })).toBe(true);
  expect(moved({ id: "z", blockers: ["t"] })).toBe(true);
  // what it blocks could not be read: who names it tells nothing, or every round would read it again
  const unread = { ...ticket, blocks: [], blocksError: "HTTP 500" };
  expect(relationMoved(unread, row({ id: "z", blockers: ["t"] }))).toBe(false);
  // one read before, as the list has it
  expect(relationMoved({ id: "t" }, row({ id: "z", blockers: [] }))).toBe(false);
});

test("while it is not read yet what a ticket blocks, no row tells anything else of it", () => {
  const unread = { id: "u1", blockedBy: [], blocks: undefined, blocksError: null };
  expect(relationMoved(unread, { id: "u2", state: "plan", title: "x", blockers: ["u1"] })).toBe(
    false,
  );
});
