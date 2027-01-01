import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { live, read, settled, ticketPanel, NOW, resetMod } from "../../fixtures/shop";
import { bakersLayout } from "../../../scripts/layout.js";
import { env, find, flush, key, reset, runs, texts, tools, walk } from "../../harness";

const actions: any = await import("../../../mods/bakers/core/actions.js");
const { share }: any = await import("../../../mods/bakers/core/signal.js");

const main = await Bun.file(new URL("../../fixtures/herdr-main.json", import.meta.url)).json();
const { findNode }: any = await import("../../../mods/bakers/core/herdr.js");

/** A run terminal whose agent has waited for an answer for 35 minutes. */
function waits(address: string) {
  env.agents = [{ address, since: Date.now() - 35 * 60000 }];
  return live(address, "SHOP-41", { status: "blocked", report: { kind: "question" } });
}

beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW)); // ages do not depend on how long the suite has run
});

afterEach(() => setSystemTime());

test("with several terminals G and the run area show the one that waits", async () => {
  env.terminals = [live("t7", "SHOP-41", { status: "working" }), waits("vps/t2")];
  const copy = await ticketPanel();
  env.layout = bakersLayout(main);
  findNode(env.layout, "center").active = "detail-ticket";
  env.calls.length = 0;
  key(copy.render(), "g");
  expect(await settled()).toEqual(["vps/t2"]);
  expect(findNode(env.layout, "run-terminal").content).toEqual({ terminal: "vps/t2" });
});

test("the panel draws no Needs-you card, whatever the terminal says", async () => {
  for (const [id, waiting] of [
    ["SHOP-41", true],
    ["SHOP-41", false],
    ["SHOP-56", false],
    ["SHOP-49", false],
  ] as const) {
    reset();
    resetMod();
    env.terminals = waiting ? [waits("t7")] : [];
    const root = (await ticketPanel(id)).render();
    expect(find(root, "needs-card")).toBeUndefined();
    expect(texts(root)).not.toContain("NEEDS YOU");
  }
});

test("the description renders Markdown, without a heading of its own", async () => {
  const root = (await ticketPanel()).render();
  const section = find(root, "zone-description");
  expect(texts(section)).toEqual([]);
  let md: any;
  walk(section, (n) => {
    if (n.kind === "markdown") md = n;
  });
  expect(md.arg.text).toContain("**Acceptance**");
});

test("the document fills the panel, scrolling with 12 px padding", async () => {
  const root = (await ticketPanel()).render();
  const scroll = find(root, "panel-scroll");
  expect(scroll.calls.p).toEqual([12]);
  expect(scroll.calls.overflow_y_scrollbar).toBeDefined();
  expect(find(root, "doc")).toBeUndefined();
});

test("the key a opens the Actions menu and sends nothing", async () => {
  env.terminals = [live("t7")];
  for (const id of ["SHOP-41", "SHOP-56"]) {
    const copy = await ticketPanel(id);
    env.layout = bakersLayout(main);
    findNode(env.layout, "center").active = "detail-ticket";
    env.calls.length = 0;
    expect(key(copy.render(), "a").stopped).toBe(true);
    await flush();
    expect(runs().filter(([c]) => c === "pane.focus")).toEqual([]);
    expect(tools().filter(([t]) => !/_(read|list|search)$/.test(t))).toEqual([]);
    const menus = env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);
    expect(menus.map((m: any) => m.view)).toEqual(["menu"]);
    expect(menus[0].items.map((i: any) => i.label)).toContain("Edit...");
  }
});

test("a plan without a comment is approved through the state menu's Working...", async () => {
  await ticketPanel("SHOP-56", {
    read: { ...read, u56: { ...read.u56, comments: [] } },
  });
  env.calls.length = 0;
  await actions.perform(["ticket.state", "SHOP-56"]);
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  const working = spec.props.items.find((i: any) => i.label === "Working...");
  expect(working.disabled).toBeFalsy();
  expect(working.action).toEqual([
    "form.open",
    "state",
    { ticket: "SHOP-56", from: "plan", to: "working" },
  ]);
});

test("G shows and focuses the run", async () => {
  env.terminals = [live("t7")];
  const copy = await ticketPanel();
  env.layout = bakersLayout(main);
  findNode(env.layout, "center").active = "detail-ticket";
  env.shared["bakers.sideHidden"] = true;
  env.calls.length = 0;
  key(copy.render(), "g");
  expect(await settled()).toEqual(["t7"]);
  expect(runs().filter(([c]) => c === "agent.focus")).toEqual([]);
  expect(env.shared["bakers.sideHidden"]).toBe(false);
});

test("R starts Move to... on the palette's runners page", async () => {
  const copy = await ticketPanel();
  env.calls.length = 0;
  key(copy.render(), "r");
  expect(env.calls.find((c) => c.fn === "openOverlay")?.args[0]).toMatchObject({
    props: { view: "ticket.actions", ticket: "SHOP-41", page: "move" },
  });
  expect(env.calls.find((c) => c.fn === "openOverlay")?.args[0]).toEqual({
    mod: "bakers",
    props: { view: "ticket.actions", ticket: "SHOP-41", page: "move" },
    kind: "window",
    key: "bakers.actions",
    width: 480,
    height: 622,
  });
});

test("the middle draws the ticket's text in order, nothing pinned below the scroll", async () => {
  const before = read.u41;
  const comment = { id: "a1", type: "acceptance", author: "pg", created: "1", body: "AC1" };
  read.u41 = { ...before, comments: [...before.comments, comment] };
  const root = (await ticketPanel()).render();
  read.u41 = before;
  const order: string[] = [];
  const want = ["zone-description", "zone-acceptance-criteria"];
  walk(root, (n: any) => {
    const id = n?.calls?.id?.[0];
    if (want.includes(id) && !order.includes(id)) order.push(id);
  });
  expect(order).toEqual(want);
  expect(find(root, "composer")).toBeUndefined();
  expect(find(root, "composer-form")).toBeUndefined();
  expect(texts(root)).not.toContain("cmd-Enter sends");
  expect(root.nodes.at(-1).calls.id).toEqual(["panel-scroll"]);
});

test("the scroll holds one column that keeps its height, so a long ticket scrolls instead of squashing", async () => {
  const scroll = find((await ticketPanel()).render(), "panel-scroll");
  expect(scroll.nodes.length).toBe(1);
  const content = scroll.nodes[0];
  expect(content.calls.id).toEqual(["panel-content"]);
  expect(content.calls.flex_none).toBeDefined();
});

test("a new selection loads that ticket and never takes the focus", async () => {
  const copy = await ticketPanel();
  expect((env.shared["bakers.panelTicket"] as any).id).toBe("SHOP-41");
  share("bakers.selected", "SHOP-56");
  await flush();
  copy.render();
  await flush();
  expect((env.shared["bakers.panelTicket"] as any).id).toBe("SHOP-56");
  expect(env.calls.filter((c) => c.fn === "focus")).toEqual([]);
  expect(copy.inner.handle.focused).toBeFalsy();
});

test("a click into the panel focuses it, so its keys reach it", async () => {
  const copy = await ticketPanel();
  const root = copy.render();
  expect(copy.inner.handle.focused).toBeFalsy();
  root.calls["on_mouse_down:left"][1]({}, { stop_propagation() {} });
  expect(copy.inner.handle.focused).toBe(true);
});

test("the panel publishes the ticket it shows (bakers.panelTicket), once per ticket and state", async () => {
  const copy = await ticketPanel();
  copy.render();
  expect(env.shared["bakers.panelTicket"]).toEqual({ id: "SHOP-41", state: "working" });
  const writes = () =>
    env.calls.filter((c) => c.fn === "setShared" && c.args[0] === "bakers.panelTicket").length;
  expect(writes()).toBe(1);
  share("bakers.selected", "SHOP-56");
  await flush();
  copy.render();
  await flush();
  expect(env.shared["bakers.panelTicket"]).toEqual({ id: "SHOP-56", state: "plan" });
  expect(writes()).toBe(2);
});

test("the panel publishes nothing while no ticket is selected", async () => {
  const copy = await ticketPanel();
  env.shared["bakers.panelTicket"] = undefined;
  share("bakers.selected", null);
  await flush();
  copy.render();
  expect(env.shared["bakers.panelTicket"]).toBeUndefined();
});
