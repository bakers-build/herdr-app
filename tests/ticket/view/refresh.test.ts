// The refresh at the foot of the left column (route ticket.refresh), beside the status block whose window
// tasks read what it asks for.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, NOW, resetMod } from "../../fixtures/shop";
import { click, cx, env, find, flush, load, mount, reset, texts, walk } from "../../harness";

const { getStore }: any = await import("../../../mods/bakers/ticket/store.js");
const { viewOf }: any = await import("../../../mods/bakers/core/router.js");

beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
  activeSpace();
});
afterEach(() => setSystemTime());

/** Both blocks as Herdr mounts them; the refresh, drawn anew with every call. */
async function mounted() {
  const Bakers = await load("bakers/main.js");
  mount(Bakers, { view: "shell.status" });
  const copy = mount(Bakers, { view: "ticket.refresh" });
  await flush();
  return () => find(copy.render(), "bakers-refresh");
}
const turns = (root: any) => {
  let spins = false;
  walk(root, (n) => {
    if (n.kind === "svg" && n.calls.spin) spins = true;
  });
  return spins;
};
/** Holds back every answer of the server until the returned function is called. */
function held() {
  const real = env.fetch;
  let go = () => {};
  const gate = new Promise<void>((ok) => {
    go = ok;
  });
  env.fetch = async (url: string, opts?: any) => {
    await gate;
    return real(url, opts);
  };
  return () => {
    env.fetch = real;
    go();
  };
}
/** Counts the store's full reads from here on. */
function fullReads() {
  const store = getStore();
  const { refresh } = store;
  let n = 0;
  store.refresh = () => {
    n++;
    return refresh();
  };
  return () => n;
}

test("the age of the last full read, with the keys that are bound in the tooltip", async () => {
  backend();
  env.keys = [{ section: "global", keys: "cmd-shift-r", action: "bakers.refresh" }];
  const block = await mounted();
  expect(texts(block())).toEqual(["1m ago"]);
  expect(block().calls.tooltip).toEqual(["updated 1m ago (cmd-shift-R)"]);
  env.keys = [{ section: "global", keys: "cmd-shift-r", action: "pane.zoom" }];
  expect(block().calls.tooltip).toEqual(["updated 1m ago"]);
});

test("a click reads everything, a second one meanwhile nothing; the icon turns until it is over", async () => {
  backend();
  const block = await mounted();
  expect(turns(block())).toBe(false);
  const reads = fullReads();
  const release = held();
  click(block());
  expect(turns(block())).toBe(true);
  await flush();
  expect([turns(block()), texts(block())]).toEqual([true, []]);
  click(block());
  await flush();
  release();
  await flush();
  expect(reads()).toBe(1);
  expect([turns(block()), texts(block())]).toEqual([false, ["1m ago"]]);
});

test("the first load turns the icon too, and a click then reads nothing more", async () => {
  backend();
  const release = held();
  const block = await mounted();
  expect([turns(block()), texts(block())]).toEqual([true, []]);
  const reads = fullReads();
  click(block());
  await flush();
  release();
  await flush();
  expect(reads()).toBe(0);
  expect(turns(block())).toBe(false);
});

test("offline a click tries again, and after a successful read the age is back", async () => {
  const block = await mounted();
  expect([turns(block()), texts(block())]).toEqual([false, ["offline"]]);
  expect(String(block().calls.tooltip[0])).toStartWith("bakers offline: ");
  click(block());
  await flush();
  expect([turns(block()), texts(block())]).toEqual([false, ["offline"]]); // it failed again
  backend();
  click(block());
  await flush();
  expect(texts(block())).toEqual(["1m ago"]);
});

test("the age moves on without a signal, with one redraw", async () => {
  backend();
  await mounted();
  env.timers.length = 0;
  const copy = new (viewOf("ticket.refresh"))({});
  const c = cx();
  copy.init({}, c);
  const look = () => {
    for (const t of env.timers.filter((t) => t.every && t.ms === 300)) t.fn(c);
  };
  look();
  expect(c.notified).toBe(0);
  setSystemTime(new Date(NOW + 6 * 60_000));
  look();
  look();
  expect(c.notified).toBe(1);
  expect(texts(copy.render())).toEqual(["6m ago"]);
});
