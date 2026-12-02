// The ticket switcher and the keyboard (Review Focus 3): the layout's keys bakers.switcher (Ctrl+Tab),
// bakers.switcher:prev (Ctrl+Shift+Tab) and bakers.switcher:open (⌘⇧K) reach the runtime owner, which opens a
// switcher only when none is open; an open one moves through its own loop. Also the top bar's Tickets button,
// and the palette's writes with the Bakery's words.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { cx, deliver, env, flush, key, mount, tools } from "../../harness";
import { effects, snapshot } from "../../bakery/normalise";
import { T0, answerTools, base, cleanup, findId, renderLegacy, scene } from "../../bakery/scenes";

const { startBakery } = await import("../../../mods/bakers/shell/state.js");
const { KEY_SWITCHER } = await import("../../../mods/bakers/ticket/state.js");
const { SwitcherButton } = await import("../../../mods/bakers/ticket/view/switcher-button.js");
const Bakers = (await import("../../../mods/bakers/main.js")).default;

let now = T0;
beforeEach(() => {
  base();
  now = T0;
  env.overlayId = "sw1";
});
afterEach(cleanup);

/** A key of the layout: the owner's 150 ms repeat guard is behind it, then every copy gets the command. */
async function press(command: string) {
  now += 1000;
  setSystemTime(new Date(now));
  deliver(command);
  await flush();
}
const opened = () =>
  env.calls.filter(
    (c) => c.fn === "openOverlay" && (c.args[0] as any)?.props?.view === "ticket.switcher",
  );
const ran = (name: string) => env.calls.filter((c) => c.fn === "run" && c.args[0] === name);

/** The owner (the top bar's copy) running, as Herdr starts it. */
async function owner() {
  startBakery(cx("top"), {}, true);
  await flush();
}
/** The switcher Herdr opens for the owner's overlay: a bakers copy on the route, with a keyboard handle whose
 *  releases are counted. */
async function switcher() {
  const released = { n: 0 };
  const c = cx();
  c.focus_handle = () => ({ focus() {}, release: () => released.n++ });
  env.props = { view: "ticket.switcher", overlay: "sw1" };
  const copy = new Bakers();
  copy.init(env.props, c);
  await flush();
  return { copy, view: copy.inner, released };
}

test("a second ctrl-tab while the switcher is open moves and never opens a second", async () => {
  await owner();
  await press("switcher");
  expect(opened()).toHaveLength(1);
  const { view } = await switcher();
  expect(env.shared[KEY_SWITCHER]).toBe("sw1");
  const at = view.at;
  await press("switcher");
  expect(opened()).toHaveLength(1);
  expect(view.at).toBe((at + 1) % view.items.length);
  await press("switcher:prev");
  expect(view.at).toBe(at);
  expect(ran("tab.prev")).toEqual([]);
});

test("ctrl-shift-tab with no switcher runs tab.prev", async () => {
  await owner();
  await press("switcher:prev");
  expect(ran("tab.prev")).toEqual([{ fn: "run", args: ["tab.prev"] }]);
  expect(opened()).toEqual([]);
});

test("bakers.switcher:open with a switcher open changes nothing", async () => {
  await owner();
  await press("switcher:open");
  expect(opened()).toHaveLength(1);
  const { view } = await switcher();
  const at = view.at;
  const from = env.calls.length;
  await press("switcher:open");
  expect(effects(env.calls.slice(from))).toEqual([]);
  expect(view.at).toBe(at);
});

test("Esc and a landing release the keyboard and clear bakers-switcher.overlay", async () => {
  await owner();
  await press("switcher");
  // Esc: the switcher closes itself and gives the keyboard back; Herdr then closes the copy.
  const esc = await switcher();
  key(findId(esc.view.render(cx()), "switcher"), "escape");
  expect(env.log.closed).toEqual(["sw1"]);
  expect(esc.released.n).toBe(1);
  await esc.copy.close(cx());
  expect(env.shared[KEY_SWITCHER]).toBe(null);
  expect(esc.released.n).toBe(2);
  // So the next ctrl-tab opens a new one, and letting go of Ctrl lands it.
  await press("switcher");
  expect(opened()).toHaveLength(2);
  const land = await switcher();
  const root = () => findId(land.view.render(cx()), "switcher");
  root()._h.on_modifiers_changed({ modifiers: { control: true } });
  root()._h.on_modifiers_changed({ modifiers: {} });
  expect(env.log.closed).toEqual(["sw1", "sw1"]);
  expect(land.released.n).toBe(1);
  expect(env.shared["bakers.open.request"]).toBe("HERDRAPP-42");
  await land.copy.close(cx());
  expect(env.shared[KEY_SWITCHER]).toBe(null);
});

test("a switcher left open by a previous run blocks no key: the owner clears it at start", async () => {
  env.shared[KEY_SWITCHER] = "old"; // Herdr quit with a switcher open; no overlay survives a start
  await owner();
  expect(env.shared[KEY_SWITCHER]).toBe(null);
  await press("switcher");
  expect(opened()).toHaveLength(1);
  await press("switcher:open");
  expect(opened()).toHaveLength(2);
  await press("switcher:prev");
  expect(ran("tab.prev")).toEqual([{ fn: "run", args: ["tab.prev"] }]);
});

test("a switcher whose init throws leaves bakers-switcher.overlay empty", async () => {
  const c = cx();
  c.focus_handle = () => {
    throw new Error("no focus");
  };
  env.props = { view: "ticket.switcher", overlay: "sw1" };
  expect(() => new Bakers().init(env.props, c)).toThrow("no focus");
  expect(env.shared[KEY_SWITCHER] ?? null).toBe(null);
});

test("the switcher opens as K, 560 x 460", async () => {
  const K = "dialog"; // Task 18 Step 0: Herdr dims the window behind the legacy mod.open overlay
  const spec = {
    mod: "bakers",
    props: { view: "ticket.switcher" },
    kind: K,
    width: 560,
    height: 460,
  };
  await owner();
  await press("switcher");
  expect(opened().map((c) => c.args[0])).toEqual([spec]);
  env.shared[KEY_SWITCHER] = null;
  await press("switcher:open");
  expect(opened().map((c) => c.args[0])).toEqual([spec, spec]);
});

/** What a click on an element does: the effects from the click on. */
async function click(el: any) {
  const from = env.calls.length;
  el._h.on_click({ click_count: 1, modifiers: {} }, cx());
  await flush();
  return effects(env.calls.slice(from));
}

test("ticket.switcher-button is the top bar's Tickets button, and opens the switcher", async () => {
  const legacyEl = findId(await renderLegacy(scene("top")), "bk-tickets");
  const legacy = { look: snapshot(legacyEl), click: await click(legacyEl) };
  cleanup();
  base();
  const el = mount(SwitcherButton, { view: "ticket.switcher-button" }).render(cx());
  const now = { look: snapshot(el), click: await click(el) };
  expect(now).toEqual(legacy);
  expect(now.click).toEqual([{ overlay: "ticket.switcher" }]);
  expect(now).toMatchSnapshot();
});

// --- the palette's writes ---

/** One write from a palette on `ticket`: the steps on its view, then the bakers tools called and the toasts. */
async function write(ticket: string, steps: (v: any) => unknown, garbled = false) {
  cleanup();
  base();
  if (garbled) answerTools(() => ({ code: 0, stdout: "Done, no JSON", stderr: "" }));
  const v = mount(Bakers, { view: "ticket.palette", ticket, page: null, overlay: "o1" }).inner;
  await flush();
  await steps(v);
  await flush();
  const notes = env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0] as any);
  return { tools: tools(), notes };
}
const item = (v: any, id: string) => {
  const it = v.items().find((x: any) => x.id === id);
  if (!it) throw new Error(`no ${id}`);
  return it;
};
const WRITES: [string, string, (v: any) => unknown, [string, any]][] = [
  [
    "freeze",
    "HERDRAPP-43",
    (v) => {
      v.push("freeze");
      return item(v, "f-go").run();
    },
    ["bakers_ticket_update", { ticket: "HERDRAPP-43", frozen: true }],
  ],
  [
    "unfreeze",
    "HERDRAPP-41",
    (v) => item(v, "t-freeze").run(),
    ["bakers_ticket_update", { ticket: "HERDRAPP-41", frozen: false }],
  ],
  [
    "state",
    "HERDRAPP-41",
    (v) => {
      v.push("state");
      return item(v, "s-review").run();
    },
    ["bakers_ticket_transition", { ticket: "HERDRAPP-41", state: "review" }],
  ],
  [
    "cancel run",
    "HERDRAPP-43",
    (v) => {
      v.push("cancel");
      v.top().input.set_value("Wrong runner");
      return item(v, "c-go").run();
    },
    ["bakers_run_cancel", { ticket: "HERDRAPP-43", reason: "Wrong runner" }],
  ],
  [
    "new ticket",
    "HERDRAPP-41",
    (v) => {
      v.push("new");
      v.top().input.set_value("Ship the port");
      return item(v, "n-go").run();
    },
    ["bakers_ticket_create", { title: "Ship the port", workflow: "bb_work", project: "p-app" }],
  ],
  [
    "approve plan",
    "HERDRAPP-42",
    (v) => item(v, "t-approve").run(),
    ["bakers_ticket_transition", { ticket: "HERDRAPP-42", state: "working" }],
  ],
];
const UNREADABLE: Record<string, string> = {
  freeze: "tool_api__bakers_ticket_update",
  unfreeze: "tool_api__bakers_ticket_update",
  state: "tool_api__bakers_ticket_transition",
  "cancel run": "tool_api__bakers_run_cancel",
  "new ticket": "tool_api__bakers_ticket_create",
  "approve plan": "approve plan",
};

test("the palette's writes keep the Bakery's words", async () => {
  for (const [name, ticket, steps, sent] of WRITES) {
    const ok = await write(ticket, steps);
    expect([name, ok.tools]).toEqual([name, [sent]]);
    expect([name, ok.notes.map((n) => n.level)]).toEqual([name, ["success"]]);
    const bad = await write(ticket, steps, true);
    expect([name, bad.tools]).toEqual([name, [sent]]);
    expect([name, bad.notes.map((n) => [n.level, n.body])]).toEqual([
      name,
      [["error", `bakers returned unreadable output for ${UNREADABLE[name]}`]],
    ]);
  }
});
