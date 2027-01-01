// core/changes: what the server's list of changes says, and when the app asks by time instead.
import { beforeEach, expect, setSystemTime, test } from "bun:test";
import { env, reset, tools } from "../harness";

const list: any = await import("../../mods/bakers/core/changes.js");

type Answer = { changes?: any[]; last: number; more?: boolean; full_read?: boolean };
/** What the tool answers, one after the other; an error is what the CLI prints. */
let answers: (Answer | string | Promise<any>)[];
beforeEach(() => {
  reset();
  setSystemTime();
  list._resetForTests();
  answers = [];
  env.exec = async () => {
    const a = await answers.shift();
    if (a === undefined) throw new Error("not expected");
    if (typeof a === "string")
      return { code: 4, stdout: "", stderr: JSON.stringify({ error: { message: a } }) };
    return { code: 0, stdout: JSON.stringify(a), stderr: "" };
  };
});
const asked = () => tools().map(([tool, args]) => [tool, args.last ?? null]);
const change = (type: string, uuid: string, operation = "changed") => ({ type, uuid, operation });
/** A number the rounds may ask from. */
async function known(last: number) {
  answers.push({ last, full_read: true });
  (await list.changes()).done();
  env.calls.length = 0;
}

test("without a number it is asked for first, and the round reads everything by time", async () => {
  answers.push({ last: 7, full_read: true, changes: [change("bb_ticket", "old")] });
  const first = await list.changes();
  expect(first).toMatchObject({ full: false, every: true, changed: null, gone: {} });
  expect(asked()).toEqual([["bakers_change_list", null]]);
});

test("then one question names what changed and what is gone, by type", async () => {
  await known(7);
  answers.push({
    last: 9,
    changes: [
      change("bb_ticket", "t1", "added"),
      change("bb_run", "r1"),
      change("bb_ticket", "t2", "deleted"),
    ],
  });
  expect(await list.changes()).toMatchObject({
    full: false,
    every: true,
    changed: { tickets: ["t1"], runs: ["r1"] },
    gone: { tickets: ["t2"] },
  });
  expect(asked()).toEqual([["bakers_change_list", 7]]);
});

test("the number moves only when the round is done", async () => {
  await known(7);
  answers.push({ last: 9 }, { last: 9 }, { last: 9 });
  await list.changes();
  (await list.changes()).done();
  await list.changes();
  expect(asked().map(([, last]) => last)).toEqual([7, 7, 9]);
});

test("more is read to its end, and the last word on an entry counts", async () => {
  await known(7);
  answers.push(
    {
      last: 8,
      more: true,
      changes: [change("bb_ticket", "t1", "deleted"), change("bb_ticket", "t2")],
    },
    {
      last: 9,
      changes: [change("bb_ticket", "t1", "added"), change("bb_ticket", "t2", "deleted")],
    },
  );
  const { changed, gone } = await list.changes();
  expect([changed, gone]).toEqual([{ tickets: ["t1"] }, { tickets: ["t2"] }]);
  expect(asked().map(([, last]) => last)).toEqual([7, 8]);
});

test("a log that cannot tell what was missed asks for a full read, and goes on from its number", async () => {
  await known(7);
  answers.push({ last: 50, full_read: true }, { last: 50 });
  expect(await list.changes()).toMatchObject({ full: true });
  expect(await list.changes()).toMatchObject({ full: false, changed: null }); // the full read may have begun before
  expect(asked().map(([, last]) => last)).toEqual([7, 50]);
});

test("a server without the tool is asked by time, and not again until a full read", async () => {
  answers.push(
    "unknown tool 'tool_api__bakers_change_list'",
    { last: 3, full_read: true },
    { last: 3 },
  );
  expect(await list.changes()).toMatchObject({ full: false, every: false, changed: null });
  await list.changes();
  expect(asked()).toHaveLength(1);
  await list.startList();
  expect(asked()).toHaveLength(2);
  expect(await list.changes()).toMatchObject({ every: true });
});

test("a failed question reads by time and is asked from the same number next", async () => {
  await known(7);
  answers.push("HTTP 500", { last: 8, changes: [change("bb_thread", "h1")] });
  expect(await list.changes()).toMatchObject({ every: false, changed: null, gone: {} });
  expect(await list.changes()).toMatchObject({ changed: { threads: ["h1"] } });
  expect(asked().map(([, last]) => last)).toEqual([7, 7]);
});

test("a number asked for at the start is shared; one that never comes is asked for again", async () => {
  answers.push(new Promise(() => {}), { last: 3, full_read: true });
  void list.startList();
  void list.changes();
  await Promise.resolve();
  expect(asked()).toHaveLength(1);
  setSystemTime(new Date(Date.now() + 11_000));
  expect(await list.changes()).toMatchObject({ every: true });
  expect(asked()).toHaveLength(2);
  setSystemTime();
});

test("a server that lost the tool for a while is asked again with a full read", async () => {
  await known(7);
  answers.push(
    "unknown tool 'tool_api__bakers_change_list'",
    { last: 9, full_read: true },
    { last: 9 },
  );
  expect(await list.changes()).toMatchObject({ every: false });
  await list.startList();
  expect(await list.changes()).toMatchObject({ every: true, changed: null });
});
