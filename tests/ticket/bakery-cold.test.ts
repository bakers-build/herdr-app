// The Bakery's ticket content lives in memory (decision 1): after a Herdr start no row of the last session shows,
// the window's shared values hold only revisions, and within a session a failed refresh keeps the rows.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { cx, env, flush, load, mount } from "../harness";
import { refused, seedChatLog, seedDoc, seedFeed, world } from "../fixtures/bakery";
import { snapshot } from "../bakery/normalise";
import {
  ERR,
  FEED_ALL,
  FEED_MINE,
  T0,
  base,
  cleanup,
  cold,
  renderRoute,
  scene,
} from "../bakery/scenes";

const { bakery } = await import("../../mods/bakers/ticket/store.js");
const { get } = await import("../../mods/bakers/core/registry.js");
const shell = await import("../../mods/bakers/shell/state.js");
const chat = await import("../../mods/bakers/chat/state.js");

afterEach(cleanup);

const TITLES = [...new Set([...FEED_MINE.rows, ...FEED_ALL.rows].map((r) => r.title))];
const rev = () => env.shared["bakery.tickets.rev"] as any;
/** The fixture titles a text holds. */
const titlesIn = (text: string) => TITLES.filter((t) => text.includes(t));
/** The fixture titles any shared value holds. */
const sharedTitles = () => titlesIn(JSON.stringify(Object.values(env.shared)));
/** A route drawn as it is now (its first timers' round run). */
async function drawn(route: string) {
  const view = mount(await load("bakers/main.js"), { view: route });
  await flush();
  return JSON.stringify(snapshot(view.render(cx())));
}
/** The owner's ticket.refresh round, at `at`; the number of loads it ran (each publishes the revision). */
async function refreshAt(at: number) {
  setSystemTime(new Date(at));
  const from = env.log.shared.length;
  get("bakery.task", "ticket.refresh").run(cx(), {});
  await flush();
  return env.log.shared.slice(from).filter(([k]) => k === "bakery.tickets.rev").length;
}

test("persisted rows and a failed first refresh: no row survives the start", async () => {
  for (const name of ["tickets-error", "side-error", "switcher-error", "asks-error"]) {
    const text = JSON.stringify(snapshot(await renderRoute(scene(name))));
    expect([name, titlesIn(text)]).toEqual([name, []]);
    expect(env.shared["bakers.tickets"]).toBe(null);
    expect(sharedTitles()).toEqual([]);
    expect(rev().mine).toEqual({ at: T0, error: true, count: 0 });
  }
  expect(bakery.data()).toEqual({ rows: [], at: T0, error: ERR });
  // Tried again every 20 s, as long as it fails.
  expect(await refreshAt(T0 + 19_000)).toBe(0);
  expect(await refreshAt(T0 + 20_000)).toBe(1);
});

test("persisted rows and a successful first refresh: the loaded rows show", async () => {
  cold("loads");
  await flush();
  const text = await drawn("ticket.overview");
  expect(titlesIn(text).sort()).toEqual(FEED_MINE.rows.map((r) => r.title).sort());
  expect(env.shared["bakers.tickets"]).toBe(null);
  expect(rev().mine).toEqual({ at: T0, error: false, count: 5 });
});

test("the window's shared values hold no ticket content", async () => {
  cold("loads");
  await flush();
  await drawn("ticket.overview");
  await bakery.refresh(true, "all");
  expect(bakery.data("all")?.rows.length).toBe(5);
  expect(sharedTitles()).toEqual([]);
});

test("the persisted old feed is cleared once at the first start", async () => {
  base("none");
  const OLD = [
    "bakers.tickets",
    "bakers.tickets.all",
    "bakers.tickets.loading.mine",
    "bakers.tickets.loading.all",
    "bakers.ticket.doc",
    "bakers.chat.log",
  ];
  for (const k of OLD) env.shared[k] = k.includes("loading") ? T0 : FEED_MINE;
  env.shared["bakers.ticket.doc"] = null; // one already empty: not written
  shell.startBakery(cx(), {}, false);
  const writes = () => env.log.shared.filter(([k]) => OLD.includes(k as string));
  expect(writes()).toEqual(OLD.filter((k) => k !== "bakers.ticket.doc").map((k) => [k, null]));
  for (const k of OLD) expect(env.shared[k]).toBe(null);
  shell.startBakery(cx(), {}, false);
  expect(writes()).toHaveLength(5);
});

test("the shell clears the chat log through its revision", () => {
  base();
  const tab = { id: "tb1", panes: 1 } as any;
  expect(shell.canSwitchView(tab)).toBe(true);
  seedChatLog({ identifier: "HERDRAPP-43", path: "/l.jsonl" });
  expect(shell.canSwitchView(tab)).toBe(false);
  expect(chat.chatLog()).toEqual({ identifier: "HERDRAPP-43", path: "/l.jsonl" });
  shell.showTab(tab);
  expect(env.shared["bakery.chat.log.rev"]).toBe(null);
  expect(chat.chatLog()).toBe(null);
  expect(shell.canSwitchView(tab)).toBe(true);
});

test("a log revision left by a start whose memory is gone is cleared at the next start", () => {
  base();
  env.shared["bakery.chat.log.rev"] = T0;
  shell.startBakery(cx(), {}, false);
  expect(env.shared["bakery.chat.log.rev"]).toBe(null);
  // A log the memory holds keeps its revision.
  seedChatLog({ identifier: "HERDRAPP-43", path: "/l.jsonl" });
  shell.startBakery(cx(), {}, false);
  expect(env.shared["bakery.chat.log.rev"]).toBe(T0);
});

test("a failed refresh keeps the rows in memory and the error", async () => {
  cold("loads");
  await flush();
  world(() => refused(401, "The token is not valid."));
  setSystemTime(new Date(T0 + 20_000));
  await bakery.refresh(true);
  expect(bakery.data()?.rows.map((r: any) => r.title)).toEqual(FEED_MINE.rows.map((r) => r.title));
  expect(bakery.data()?.error).toContain("The token is not valid.");
  expect(rev().mine).toEqual({ at: T0 + 20_000, error: true, count: 5 });
  const text = await drawn("ticket.overview");
  expect(titlesIn(text).sort()).toEqual(FEED_MINE.rows.map((r) => r.title).sort());
  expect(text).toContain("bakers: ");
  expect(text).toContain("The token is not valid.");
});

test("every copy redraws after a load", async () => {
  cold("loads");
  await flush();
  const revs = () => env.log.shared.filter(([k]) => k === "bakery.tickets.rev").map(([, v]) => v);
  const before = revs().length;
  setSystemTime(new Date(T0 + 1000));
  await bakery.refresh(true, "all");
  world(() => refused(401, "The token is not valid."));
  setSystemTime(new Date(T0 + 2000));
  await bakery.refresh(true);
  expect(revs().slice(before)).toEqual([
    {
      mine: { at: T0, error: false, count: 5 },
      all: { at: T0 + 1000, error: false, count: 5 },
    },
    {
      mine: { at: T0 + 2000, error: true, count: 5 },
      all: { at: T0 + 1000, error: false, count: 5 },
    },
  ]);
});

test("bakers.open:<id> while the first load runs opens that ticket once the load answers", async () => {
  const focus = () => get("bakery.task", "ticket.focus").run(cx(), {});
  cold("loads");
  expect(bakery.data()).toBe(null);
  await shell.dispatch("open:HERDRAPP-41");
  focus();
  expect(env.shared["bakers.open.request"]).toBe("HERDRAPP-41");
  expect(env.shared["bakers.detail"] ?? null).toBe(null);
  await flush();
  focus();
  expect(env.shared["bakers.detail"]).toMatchObject({ identifier: "HERDRAPP-41", tab: "ticket" });
  expect(env.shared["bakers.open.request"]).toBe(null);
  // Once a load has answered, a ticket it does not hold is dropped.
  await shell.dispatch("open:NOPE-1");
  focus();
  expect(env.shared["bakers.open.request"]).toBe(null);

  // A first load that never answers keeps the request 20 s, then drops it.
  cleanup();
  cold("waits");
  await shell.dispatch("open:HERDRAPP-41");
  focus();
  setSystemTime(new Date(T0 + 19_900));
  focus();
  expect(env.shared["bakers.open.request"]).toBe("HERDRAPP-41");
  setSystemTime(new Date(T0 + 20_000));
  focus();
  expect(env.shared["bakers.open.request"]).toBe(null);
  expect(env.shared["bakers.detail"] ?? null).toBe(null);
});

test("revisions left by a start whose memory is gone are cleared at the next start", () => {
  base("none");
  const REV = { mine: { at: T0, error: false, count: 5 }, all: null };
  env.shared["bakery.tickets.rev"] = REV;
  env.shared["bakery.ticket.doc.rev"] = T0;
  shell.startBakery(cx(), {}, false);
  expect(env.shared["bakery.tickets.rev"]).toBe(null);
  expect(env.shared["bakery.ticket.doc.rev"]).toBe(null);
  // Revisions whose memory holds rows and documents stay.
  seedFeed("mine", FEED_MINE);
  seedDoc({ "HERDRAPP-41": { at: T0 } });
  env.shared["bakery.tickets.rev"] = REV;
  env.shared["bakery.ticket.doc.rev"] = T0;
  shell.startBakery(cx(), {}, false);
  expect(env.shared["bakery.tickets.rev"]).toEqual(REV);
  expect(env.shared["bakery.ticket.doc.rev"]).toBe(T0);
});
