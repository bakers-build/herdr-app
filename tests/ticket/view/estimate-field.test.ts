// The estimate, typed in the tab Properties: what is sent, when, and what the field shows after.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, mountTicket, read, resetMod } from "../../fixtures/shop";
import { cx, env, find, flush, key, reset, texts, tools } from "../../harness";

const { ESTIMATE_HELP }: any = await import("../../../mods/bakers/ticket/estimate.js");
const { share, signal }: any = await import("../../../mods/bakers/core/signal.js");
const { getStore }: any = await import("../../../mods/bakers/ticket/store.js");
const { findNode }: any = await import("../../../mods/bakers/core/herdr.js");
const { windowTask }: any = await import("../../../mods/bakers/ticket/window.js");

const before = { ...read.u41 };
beforeEach(() => {
  reset();
  resetMod();
});
afterEach(() => {
  setSystemTime();
  read.u41 = { ...before }; // the next file reads it too
});

/** The tab on SHOP-41, whose estimate is 8h; a write reaches the server. */
async function tab(id = "SHOP-41", update?: (args: any) => unknown) {
  activeSpace();
  const write = (args: any) => {
    if (args.ticket === "SHOP-41") read.u41.time_estimate = args.time_estimate;
    return {};
  };
  backend({ bakers_ticket_update: update ?? write });
  env.shared["bakers.selected"] = id;
  const { properties } = await mountTicket();
  env.calls.length = 0;
  return properties;
}
const field = (copy: any) => copy.inner.estimate;
const input = (copy: any) => field(copy).input;
const sent = () => tools().filter(([t]) => t === "bakers_ticket_update");
const says = (copy: any) => {
  const n = find(copy.render(), "note-time_estimate");
  return n ? texts(n)[0] : null;
};
/** Types a text as a person would: the field gets the keyboard first. */
function typed(copy: any, text: string) {
  input(copy).focus();
  input(copy).type(text);
}
/** Enter: the field's own event, then the key, which also reaches the tab; where the tab takes the keyboard,
 *  the field loses it. */
async function enter(copy: any) {
  input(copy).submit();
  key(copy.render(), "enter");
  if (!field(copy).editing) input(copy).blur();
  await flush();
}
const SIX: [string, any] = ["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 23400 }];

test("it shows the estimate, and asks for one where there is none", async () => {
  const copy = await tab();
  expect(input(copy).value()).toBe("8h");
  expect(input(copy).placeholder).toBe("Set estimate");
  share("bakers.selected", "SHOP-59");
  await flush();
  expect(input(copy).value()).toBe("");
});

test("Enter saves what was typed, once, and the keyboard goes back to the tab", async () => {
  const copy = await tab();
  typed(copy, "6h 30m");
  await enter(copy);
  input(copy).blur();
  await flush();
  expect(sent()).toEqual([SIX]);
  expect(field(copy).editing).toBe(false);
  expect(copy.inner.handle.focused).toBe(true);
  expect(input(copy).value()).toBe("6h 30m");
  expect(says(copy)).toBe("Saved");
});

test("leaving the field saves too", async () => {
  const copy = await tab();
  typed(copy, "6:30");
  input(copy).blur();
  await flush();
  expect(sent()).toEqual([SIX]);
  expect(input(copy).value()).toBe("6h 30m");
});

test("while it is saved the new value stands, not the old one", async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const copy = await tab("SHOP-41", async (args) => {
    await gate;
    read.u41.time_estimate = args.time_estimate;
    return {};
  });
  typed(copy, "6h 30m");
  await enter(copy);
  signal();
  await flush();
  expect(input(copy).value()).toBe("6h 30m");
  release();
  await flush();
  expect(input(copy).value()).toBe("6h 30m");
});

test("nothing is sent for the same text or the same time; an empty text takes the estimate away", async () => {
  const copy = await tab();
  typed(copy, "8h");
  await enter(copy);
  typed(copy, "8:00");
  await enter(copy);
  expect(sent()).toEqual([]);
  expect(input(copy).value()).toBe("8h");
  typed(copy, " ");
  await enter(copy);
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 0 }]]);
  expect(input(copy).value()).toBe("");
});

test("a text that is no time is not sent: after Enter it stays to be corrected, after leaving the old one is back", async () => {
  const copy = await tab();
  typed(copy, "soon");
  await enter(copy);
  expect(sent()).toEqual([]);
  expect(says(copy)).toBe(ESTIMATE_HELP);
  expect(ESTIMATE_HELP).toBe("Write the estimate like 8h, 45m or 6h 30m.");
  expect(input(copy).value()).toBe("soon");
  expect(field(copy).editing).toBe(true);
  input(copy).blur();
  await flush();
  expect(sent()).toEqual([]);
  expect(input(copy).value()).toBe("8h");
});

test("Esc drops what was typed", async () => {
  const copy = await tab();
  typed(copy, "6h");
  key(copy.render(), "escape");
  input(copy).blur();
  await flush();
  expect(sent()).toEqual([]);
  expect(input(copy).value()).toBe("8h");
  expect(copy.inner.handle.focused).toBe(true);
});

test("a refused save shows the server's words and the old value", async () => {
  const copy = await tab("SHOP-41", () => {
    throw new Error("Estimates are locked.");
  });
  typed(copy, "6h");
  await enter(copy);
  expect(says(copy)).toContain("Estimates are locked.");
  expect(input(copy).value()).toBe("8h");
});

test("a value changed on the server meanwhile is not overwritten", async () => {
  const copy = await tab();
  typed(copy, "6h");
  read.u41.time_estimate = 3600;
  await getStore().ticket("SHOP-41"); // it lands while the text is typed
  await flush();
  expect(input(copy).value()).toBe("6h");
  await enter(copy);
  expect(sent()).toEqual([]);
  expect(says(copy)).toBe("Someone changed this meanwhile. The page shows their value.");
  expect(input(copy).value()).toBe("1h");
});

test("another ticket opened while typing: the text is saved to the first", async () => {
  const copy = await tab();
  typed(copy, "6h 30m");
  share("bakers.selected", "SHOP-59");
  await flush();
  expect(sent()).toEqual([SIX]);
  expect(input(copy).value()).toBe("");
  expect(field(copy).editing).toBe(false);
});

test("the letters typed are no keys of the ticket, and Up and Down stay in the field", async () => {
  const copy = await tab();
  input(copy).focus();
  for (const k of ["x", "e", "down"]) key(copy.render(), k);
  expect(env.calls.filter((c) => c.fn === "openOverlay")).toEqual([]);
  expect(copy.inner.cursor.at).toBe(null);
});

test("the keyboard reaches it with Down and opens it with Enter; a press beside the text does too", async () => {
  const copy = await tab();
  for (let i = 0; i < 7; i++) key(copy.render(), "down");
  expect(copy.inner.cursor.at).toBe("time_estimate");
  expect(field(copy).editing).toBe(false);
  key(copy.render(), "enter");
  expect(field(copy).editing).toBe(true);
  key(copy.render(), "escape");
  input(copy).blur(); // the tab took the keyboard
  let stopped = false;
  const cx = { stop_propagation: () => (stopped = true), notify() {} };
  const frame = find(copy.render(), "value-time_estimate");
  frame.calls["on_mouse_down:left"][1]({}, cx);
  expect(stopped).toBe(true); // else the tab took the keyboard from it
  expect(field(copy).editing).toBe(true);
  expect(find(copy.render(), "value-time_estimate").calls.border_color).toEqual(["accent"]);
});

test("a done ticket's estimate is still typed, also with the keyboard", async () => {
  const copy = await tab("SHOP-49");
  key(copy.render(), "down"); // the only one that can be changed
  key(copy.render(), "enter");
  typed(copy, "2h");
  await enter(copy);
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-49", time_estimate: 7200 }]]);
});

const messages = () => env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0]);
/** The tab as it stands on screen, with the window's task beside it. */
async function onScreen(update?: (args: any) => unknown) {
  const copy = await tab("SHOP-41", update);
  findNode(env.layout, "center").active = "detail-ticket";
  env.shared["bakers.sideTab"] = { ticket: "properties" };
  await windowTask().run(cx());
  await flush();
  env.calls.length = 0;
  return copy;
}
const HELP = { title: "SHOP-41: Estimate was not saved", body: ESTIMATE_HELP, level: "error" };
const LOCKED = () => {
  throw new Error("Estimates are locked.");
};

test("a text that is no time, left by a click on another ticket: one message names the first", async () => {
  const copy = await onScreen();
  typed(copy, "abc");
  input(copy).blur(); // the press takes the keyboard before the click selects
  await flush();
  expect(messages()).toEqual([]); // its row says it
  share("bakers.selected", "SHOP-59");
  await flush();
  expect(messages()).toEqual([HELP]);
  signal();
  await flush();
  expect(messages()).toHaveLength(1);
});

test("the other ticket is there before the field loses the keyboard: one message too", async () => {
  const copy = await onScreen();
  typed(copy, "abc");
  share("bakers.selected", "SHOP-59");
  await flush();
  expect(messages()).toEqual([HELP]);
});

test("leaving for another tab beside the ticket tells it as well", async () => {
  const copy = await onScreen();
  typed(copy, "abc");
  input(copy).blur();
  share("bakers.sideTab", { ticket: "comments" });
  await flush();
  expect(messages()).toEqual([HELP]);
});

test("the server refuses it after another ticket was opened: one message", async () => {
  const copy = await onScreen(LOCKED);
  typed(copy, "6h");
  input(copy).blur();
  share("bakers.selected", "SHOP-59");
  await flush();
  expect(messages()).toMatchObject([{ title: HELP.title, level: "error" }]);
  expect((messages()[0] as any).body).toContain("Estimates are locked.");
});

test("no message while the row is on screen, after it was read there, or after Esc", async () => {
  const copy = await onScreen(LOCKED);
  typed(copy, "6h");
  await enter(copy);
  expect(says(copy)).toContain("Estimates are locked.");
  setSystemTime(new Date(Date.now() + 4000));
  share("bakers.selected", "SHOP-59");
  await flush();
  expect(messages()).toEqual([]);
  share("bakers.selected", "SHOP-41");
  await flush();
  typed(copy, "abc");
  await enter(copy);
  key(copy.render(), "escape");
  expect(says(copy)).toBe(null);
  share("bakers.selected", "SHOP-59");
  await flush();
  expect(messages()).toEqual([]);
});

test("a read that began before the save was done does not bring the old estimate back", async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const copy = await tab("SHOP-41", async (args) => {
    await gate;
    read.u41.time_estimate = args.time_estimate;
    return {};
  });
  typed(copy, "6h 30m");
  await enter(copy);
  await getStore().ticket("SHOP-41"); // it still has the 8h
  await flush();
  expect(input(copy).value()).toBe("6h 30m");
  release();
  await flush();
  expect(input(copy).value()).toBe("6h 30m");
  typed(copy, "2h"); // and a new edit is no conflict
  await enter(copy);
  await flush();
  expect(says(copy)).toBe("Saved");
  expect(sent().map(([, a]) => a.time_estimate)).toEqual([23400, 7200]);
});

test("after the save the next read decides, also when it has another value", async () => {
  const copy = await tab("SHOP-41", () => {
    read.u41.time_estimate = 3600; // somebody else was there right after
    return {};
  });
  typed(copy, "6h 30m");
  await enter(copy);
  expect(input(copy).value()).toBe("1h");
});
