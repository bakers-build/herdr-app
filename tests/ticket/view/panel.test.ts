import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { applies, live, read, ticketPanel, NOW, resetMod } from "../../fixtures/shop";
import { bakersLayout } from "../../../scripts/layout.js";
import {
  click,
  closest,
  env,
  fetched,
  find,
  findText,
  flush,
  key,
  reset,
  runs,
  sent,
  texts,
  tools,
  walk,
} from "../../harness";

const { share }: any = await import("../../../mods/bakers/core/signal.js");
const { refresh }: any = await import("../../../mods/bakers/ticket/store.js");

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

test("header: identifier, state pill, Frozen, agent line, Edit... and ... (no Actions button)", async () => {
  env.terminals = [waits("studio-mac/t7")];
  const root = (await ticketPanel()).render();
  const head = find(root, "doc-header");
  expect(texts(head)).toEqual([
    "SHOP-41",
    "working",
    "Frozen",
    "Claude Code needs you on studio-mac, 35m",
    "Edit...",
    "...",
  ]);
  const id = findText(head, "SHOP-41");
  expect(id.calls.font_family).toEqual(["JetBrains Mono"]);
  expect(id.calls.text_size).toEqual([12]);
  const pill = find(root, "state-pill");
  expect(pill.calls.h).toEqual([24]);
  expect(pill.calls.rounded).toEqual([12]);
  expect(pill.calls.text_size).toEqual([11]);
  expect(
    findText(head, "Claude Code needs you on studio-mac, 35m").calls.text_color ??
      closest(head, "Claude Code needs you on studio-mac, 35m", "text_color"),
  ).toBeDefined();
  expect(find(root, "agent-line").calls.text_color).toEqual(["blocked"]);
});

test("the agent line says this computer for a local run terminal", async () => {
  env.terminals = [waits("t7")];
  const root = (await ticketPanel()).render();
  expect(texts(find(root, "agent-line"))).toEqual(["Claude Code needs you on this computer, 35m"]);
});

test("with several terminals the header, G and the run area show the one that waits", async () => {
  env.terminals = [live("t7", "SHOP-41", { status: "working" }), waits("vps/t2")];
  const copy = await ticketPanel();
  expect(texts(find(copy.render(), "agent-line"))).toEqual(["Claude Code needs you on vps, 35m"]);
  env.layout = bakersLayout(main);
  findNode(env.layout, "panel").hidden = false;
  findNode(env.layout, "panel-body").active = "ticket";
  env.calls.length = 0;
  key(copy.render(), "g");
  await applies();
  expect(findNode(env.layout, "run-terminal").content).toEqual({ terminal: "vps/t2" });
  expect(runs().filter(([c]) => c === "pane.focus")).toEqual([
    ["pane.focus", { terminal: "vps/t2" }],
  ]);
});

test("a ticket without any run says the agent needs you while its terminal waits", async () => {
  env.terminals = [live("t7", "SHOP-56", { status: "blocked" })];
  const root = (await ticketPanel("SHOP-56")).render();
  expect(texts(find(root, "agent-line"))).toEqual(["The agent needs you on this computer"]);
});

test("title at 18 px, 600", async () => {
  const root = (await ticketPanel()).render();
  const title = findText(root, "Checkout fails with an empty cart");
  expect(title.calls.text_size).toEqual([18]);
  expect(title.calls.font_semibold).toBeDefined();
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

test("the description renders Markdown under its heading and Edit...", async () => {
  const root = (await ticketPanel()).render();
  const section = find(root, "section-description");
  expect(texts(section).slice(0, 2)).toEqual(["DESCRIPTION", "Edit..."]);
  let md: any;
  walk(section, (n) => {
    if (n.kind === "markdown") md = n;
  });
  expect(md.arg.text).toContain("**Acceptance**");
});

test("comments in order with author, type and age; plan, spec and summary fold to their first line", async () => {
  const root = (await ticketPanel()).render();
  const section = find(root, "comments");
  expect(texts(section)).toEqual([
    "COMMENTS 3, NEWEST LAST",
    "Claude Code",
    "qualification",
    "2h",
    "Reproduced: POST /checkout with the id of an empty cart returns 500 from CheckoutController::start.",
    "You",
    "comment",
    "1h",
    "Agreed, fix it in the checkout controller, not in the cart.",
    "Claude Code",
    "question",
    "35m",
    "Should an empty cart redirect to the shop home, or show the empty-cart page with suggestions?",
  ]);
  expect(find(section, "comment-c3").calls.border_color).toBeUndefined();
});

test("a plan comment shows only its first line until clicked", async () => {
  const copy = await ticketPanel("SHOP-56");
  let section = find(copy.render(), "comments");
  expect(texts(section)).toContain("Plan");
  expect(texts(section)).not.toContain("Show the date.");
  click(find(section, "comment-p1"));
  section = find(copy.render(), "comments");
  let md: any;
  walk(section, (n) => {
    if (n.kind === "markdown") md = n;
  });
  expect(md.arg.text).toContain("Show the date.");
});

/** SHOP-56 with an older plan before its newest one; the older one is not loaded with the ticket. */
const plans = read.u56.comments;
afterEach(() => {
  read.u56.comments = plans;
});
async function olderPlanPanel() {
  read.u56.comments = [
    {
      id: "p0",
      type: "plan",
      author: "Claude Code",
      created: "2026-01-01T10:00:00Z",
      body: "Older plan text",
    },
    ...plans,
  ];
  return ticketPanel("SHOP-56");
}

const markdownText = (root: any) => {
  let md: any;
  walk(find(root, "comments"), (n) => {
    if (n.kind === "markdown") md = n;
  });
  return md?.arg.text;
};

test("an older plan says Click to read; opening it fetches only its body and shows it", async () => {
  const copy = await olderPlanPanel();
  let root = copy.render();
  expect(texts(find(root, "comment-p0"))).toContain("Click to read");
  expect(texts(find(root, "comments"))).not.toContain("Older plan text");
  const before = fetched().length;
  click(find(root, "comment-p0"));
  await flush();
  const requests = fetched()
    .slice(before)
    .map((u) => decodeURIComponent(u));
  expect(requests.length).toBe(1);
  expect(requests[0]).toContain("/bb_comment/bb_comment?");
  expect(requests[0]).toContain("fields[bb_comment--bb_comment]=body");
  root = copy.render();
  expect(markdownText(root)).toContain("Older plan text");
  expect(texts(find(root, "comment-p0"))).not.toContain("Click to read");
  // Folding and opening again reads nothing more.
  click(find(root, "comment-p0"));
  click(find(copy.render(), "comment-p0"));
  await flush();
  expect(fetched().length).toBe(before + 1);
  expect(markdownText(copy.render())).toContain("Older plan text");
});

test("a refresh landing while a body is read keeps the body the user opened", async () => {
  const copy = await olderPlanPanel();
  const fetch = env.fetch;
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  env.fetch = async (url: string, opts?: any) => {
    const u = decodeURIComponent(url);
    // Only the single-comment read waits; the refresh's own reads go through.
    if (u.includes("fields[bb_comment--bb_comment]=body") && !u.includes("operator]=IN"))
      await gate;
    return fetch(url, opts);
  };
  click(find(copy.render(), "comment-p0"));
  await flush();
  // A refresh replaces the detail with fresh, unloaded comments while the request is out.
  void refresh();
  await flush();
  release();
  await flush();
  const root = copy.render();
  expect(markdownText(root)).toContain("Older plan text");
  expect(texts(find(root, "comment-p0"))).not.toContain("Click to read");
});

test("a failed body read leaves the comment unread and says why", async () => {
  const copy = await olderPlanPanel();
  const root = copy.render();
  const fetch = env.fetch;
  env.fetch = async (url: string, opts?: any) =>
    decodeURIComponent(url).includes("fields[bb_comment--bb_comment]=body")
      ? { status: 500, ok: false, json: async () => ({}), text: async () => "boom" }
      : fetch(url, opts);
  click(find(root, "comment-p0"));
  await flush();
  const after = copy.render();
  expect(find(after, "failure")).toBeDefined();
  expect(texts(find(after, "comment-p0"))).toContain("Click to read");
  expect(markdownText(after)).toBeUndefined();
});

test("the document fills the panel, scrolling with 12 px padding", async () => {
  const root = (await ticketPanel()).render();
  const scroll = find(root, "panel-scroll");
  expect(scroll.calls.p).toEqual([12]);
  expect(scroll.calls.overflow_y_scrollbar).toBeDefined();
  expect(find(root, "doc")).toBeUndefined();
});

test("the key a does nothing: nothing opens, is sent or focused", async () => {
  env.terminals = [live("t7")];
  for (const id of ["SHOP-41", "SHOP-56"]) {
    const copy = await ticketPanel(id);
    env.calls.length = 0;
    expect(key(copy.render(), "a").stopped).toBe(false);
    await flush();
    expect(runs().filter(([c]) => c === "pane.focus")).toEqual([]);
    expect(tools().filter(([t]) => !/_(read|list|search)$/.test(t))).toEqual([]);
    expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  }
});

test("a plan without a comment is approved through the state menu's Working...", async () => {
  const copy = await ticketPanel("SHOP-56", {
    read: { ...read, u56: { ...read.u56, comments: [] } },
  });
  env.calls.length = 0;
  click(find(copy.render(), "state-pill"));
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
  findNode(env.layout, "panel").hidden = false;
  findNode(env.layout, "panel-body").active = "ticket";
  env.shared["bakers.runHidden"] = true;
  env.calls.length = 0;
  key(copy.render(), "g");
  expect(sent().filter(([c]) => c === "layout.set")).toHaveLength(1);
  await applies();
  expect(runs().filter(([c]) => c === "pane.focus")).toEqual([["pane.focus", { terminal: "t7" }]]);
  expect(runs().filter(([c]) => c === "agent.focus")).toEqual([]);
  expect(env.shared["bakers.runHidden"]).toBe(false);
});

test("the state pill opens the state menu", async () => {
  const copy = await ticketPanel();
  env.calls.length = 0;
  click(find(copy.render(), "state-pill"));
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  expect(spec.props.view).toBe("menu");
  expect(spec.props.items.map((i: any) => i.label)).toEqual([
    "Qualification...",
    "Plan...",
    "Working",
    "Review...",
    "Done...",
    "Cancelled...",
  ]);
  expect(spec.props.items[2]).toMatchObject({ current: true, disabled: true });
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
    height: 490,
  });
});

test("the header has no Actions button: the ... menu and cmd-K carry the actions", async () => {
  const copy = await ticketPanel();
  expect(find(copy.render(), "actions")).toBeUndefined();
});

test("the panel draws the whole ticket in order, canvas then inspector, nothing pinned below the scroll", async () => {
  const root = (await ticketPanel()).render();
  const order: string[] = [];
  const want = [
    "doc-header",
    "title",
    "zone-description",
    "zone-acceptance-criteria",
    "zone-summary",
    "zone-comments",
    "zone-activity",
    "group-reviews",
    "group-properties",
    "group-code",
    "group-links",
    "group-status",
    "group-agent-and-runner",
  ];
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

test("the title's line height is in px: Herdr reads a bare number as a multiple of the text size", async () => {
  const title = find((await ticketPanel()).render(), "title");
  expect(title.calls.line_height).toEqual(["23px"]);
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
  expect(texts(find(copy.render(), "doc-header"))[0]).toBe("SHOP-41");
  share("bakers.selected", "SHOP-56");
  await flush();
  copy.render();
  await flush();
  expect(texts(find(copy.render(), "doc-header"))[0]).toBe("SHOP-56");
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
  const head = texts(find(copy.render(), "doc-header"));
  expect(env.shared["bakers.panelTicket"]).toEqual({ id: "SHOP-56", state: head[1] });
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
