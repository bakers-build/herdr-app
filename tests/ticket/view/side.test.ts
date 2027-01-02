// The tabs beside the open ticket: Run (the live terminal, else the earlier runs), Properties,
// Comments with the full text in an overlay; and Testing, the last tab of the ticket's text.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import {
  live,
  list,
  NOW,
  read,
  refuseLayouts,
  resetMod,
  settled,
  ticketWindow,
} from "../../fixtures/shop";
import {
  click,
  env,
  fetched,
  find,
  flush,
  key,
  load,
  mount,
  reset,
  runs,
  texts,
  walk,
} from "../../harness";

const { sideTabs, chosenTab }: any = await import("../../../mods/bakers/core/side.js");
const { leftTabs, chosenLeft }: any = await import("../../../mods/bakers/core/left.js");
const { findNode }: any = await import("../../../mods/bakers/core/herdr.js");
const { showDetail }: any = await import("../../../mods/bakers/core/front.js");
const store: any = await import("../../../mods/bakers/ticket/store.js");
const { PANEL_PLACEMENT }: any = await import("../../../mods/bakers/ticket/placement.js");

beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
});
const comments = { ...read };
const labels = list[0]?.labels;
afterEach(() => {
  setSystemTime();
  for (const id of ["u41", "u56"]) read[id] = comments[id];
  if (list[0]) list[0].labels = labels;
});

const at = (min: number) => new Date(NOW - min * 60000).toISOString();
const tabs = (id = "SHOP-41") =>
  sideTabs("ticket", id).map((t: any) =>
    [t.label(id), t.count?.(id) || null].filter(Boolean).join(" "),
  );
const shown = (id = "SHOP-41") => chosenTab("ticket", id).id;
const leftIds = (id = "SHOP-41") => leftTabs("ticket", id).map((t: any) => t.id);
const shownLeft = (id = "SHOP-41") => chosenLeft("ticket", id).id;
/** Chooses Testing in the middle. */
function chooseTesting() {
  env.shared["bakers.leftTab"] = { ticket: "testing" };
}
const row = (id: string): any => list.find((t: any) => t.identifier === id);
const markdownOf = (node: any) => {
  let md: any;
  walk(node, (n) => {
    if (n.kind === "markdown") md = n;
  });
  return md?.arg.text;
};
/** SHOP-41 with the label ready-to-test, an instruction and a preview link. */
function toTest(instruction = true) {
  row("SHOP-41").labels = [...labels, "ready-to-test"];
  read.u41 = {
    ...read.u41,
    comments: [
      ...read.u41.comments,
      ...(instruction
        ? [
            {
              id: "ti1",
              type: "testing_instruction",
              author: "Claude Code",
              created: at(1),
              body: "Open the cart and check out.",
            },
          ]
        : []),
    ],
    links: [{ uri: "https://shop-41.ddev.site/cart", title: "Preview" }],
  };
}

test("the tabs are Run, Properties and Comments with their number, also with ready-to-test", async () => {
  await ticketWindow();
  expect(tabs()).toEqual(["Run", "Properties", "Comments 3"]);
  expect(shown()).toBe("run");
  reset();
  resetMod();
  toTest();
  await ticketWindow();
  expect(tabs()).toEqual(["Run", "Properties", "Comments 4"]);
  expect(tabs().map((t: string) => t.replace(/ \d+$/, ""))).toEqual(PANEL_PLACEMENT.side);
});

test("the middle holds only text and documents", async () => {
  const root = (await ticketWindow()).middle();
  const ids: string[] = [];
  walk(root, (n: any) => {
    const id = n?.calls?.id?.[0];
    if (/^(zone|group)-/.test(id ?? "")) ids.push(id);
  });
  expect(ids).toEqual(["zone-description", "zone-acceptance-criteria"]);
  for (const id of ["ticket-tabs", "comments", "runs", "testing", "properties"])
    expect(find(root, id)).toBeUndefined();
});

test("T goes round the shown tabs, also from the side, and shows a hidden side", async () => {
  toTest();
  const w = await ticketWindow();
  env.shared["bakers.sideHidden"] = true;
  key(w.middle(), "t");
  expect(shown()).toBe("properties");
  expect(env.shared["bakers.sideHidden"]).toBe(false);
  key(w.side("ticket.properties"), "t");
  expect(shown()).toBe("comments");
  key(w.middle(), "t");
  expect(shown()).toBe("run");
});

test("a Testing tab once chosen beside the ticket leaves Run there, and T goes on from it", async () => {
  toTest();
  env.shared["bakers.sideTab"] = { ticket: "testing" };
  const w = await ticketWindow();
  expect(shown()).toBe("run");
  expect(shownLeft()).toBe("description");
  const turned = [1, 2, 3].map(() => {
    key(w.middle(), "t");
    return shown();
  });
  expect(turned).toEqual(["properties", "comments", "run"]);
});

test("Testing is the last tab of the ticket's text, only with ready-to-test", async () => {
  toTest();
  const plan = { ...read.u41.comments[0], id: "plan1", type: "plan", body: "The plan" };
  const summary = { ...plan, id: "s1", type: "summary", body: "The summary" };
  read.u41.comments = [...read.u41.comments, plan, summary];
  await ticketWindow();
  expect(leftIds()).toEqual(["description", "plan", "summary", "testing"]);
  expect(leftTabs("ticket", "SHOP-41").at(-1).label("SHOP-41")).toBe(PANEL_PLACEMENT.tabs?.[0]);
  reset();
  resetMod();
  row("SHOP-41").labels = labels; // the instruction is still there
  await ticketWindow();
  expect(leftIds()).toEqual(["description", "plan", "summary"]);
});

test("Testing shows the instruction and the test links; a link opens in the browser", async () => {
  toTest();
  chooseTesting();
  const root = find((await ticketWindow()).middle(), "zone-testing");
  expect(markdownOf(root)).toBe("Open the cart and check out.");
  expect(texts(find(root, "testing-links"))).toEqual(["TEST LINKS", "Preview"]);
  env.calls.length = 0;
  click(find(root, "testing-link-0"));
  expect(env.calls.find((c) => c.fn === "exec")?.args).toEqual([
    "open",
    ["https://shop-41.ddev.site/cart"],
  ]);
  const drawn: string[] = [];
  walk(root, (n: any) => {
    if (n.kind === "markdown") drawn.push("Instruction");
    else if (n?.calls?.id?.[0] === "testing-links") drawn.push("Test links");
  });
  expect(drawn).toEqual(PANEL_PLACEMENT.testing);
});

test("Testing comes and goes with the label; chosen, it leaves the Description", async () => {
  const w = await ticketWindow();
  expect(leftIds()).toEqual(["description"]);
  const relabel = async (names: any) => {
    row("SHOP-41").labels = names;
    await store.getStore().refresh();
    await flush();
  };
  await relabel([...labels, "ready-to-test"]);
  expect(leftIds()).toEqual(["description", "testing"]);
  chooseTesting();
  expect(find(w.middle(), "zone-testing")).toBeDefined();
  await relabel(labels);
  expect(shownLeft()).toBe("description");
  expect(find(w.middle(), "zone-testing")).toBeUndefined();
  expect(find(w.middle(), "zone-description")).toBeDefined();
});

test("an instruction that is a numbered list shows as its steps", async () => {
  toTest();
  read.u41.comments.at(-1).body = "1. Open the shop.\n2. Go to `/checkout`.\n";
  chooseTesting();
  const root = find((await ticketWindow()).middle(), "zone-testing");
  const steps: string[] = [];
  walk(root, (n: any) => {
    if (n.kind === "markdown") steps.push(n.arg.text);
  });
  expect(steps).toEqual(["Open the shop.", "Go to `/checkout`."]);
  expect(texts(find(root, "testing-steps")).filter((t) => /^\d$/.test(t))).toEqual(["1", "2"]);
  expect(find(root, "testing-steps").calls.gap).toEqual([4]);
});

test("Testing without an instruction says so", async () => {
  toTest(false);
  chooseTesting();
  const w = await ticketWindow();
  expect(texts(find(w.middle(), "zone-testing"))).toContain("Nothing to test yet.");
});

test("D reaches Testing and goes on to the Description; a click chooses it too", async () => {
  toTest();
  const w = await ticketWindow();
  key(w.middle(), "d");
  expect(shownLeft()).toBe("testing");
  key(w.middle(), "d");
  expect(shownLeft()).toBe("description");
  const strip = mount(await load("bakers/main.js"), { view: "shell.left", kind: "ticket" });
  click(find(strip.render(), "left-tab-testing"));
  expect(shownLeft()).toBe("testing");
});

test("Comments lists all of them, newest last: type, author and age, then the first line", async () => {
  const root = (await ticketWindow()).side("ticket.comments");
  expect(texts(root)).toEqual([
    "Qualification · Claude Code · 2h",
    "Reproduced: POST /checkout with the id of an empty cart returns 500 from CheckoutController::start.",
    "Comment · You · 1h",
    "Agreed, fix it in the checkout controller, not in the cart.",
    "Question · Claude Code · 35m",
    "Should an empty cart redirect to the shop home, or show the empty-cart page with suggestions?",
  ]);
});

test("the newest question has the red dot while the agent waits for its answer", async () => {
  const w = await ticketWindow();
  const dots = () =>
    read.u41.comments
      .map((c: any) => c.id)
      .filter((id: string) =>
        find(find(w.side("ticket.comments"), `comment-${id}`), "run-dot-blocked"),
      );
  expect(dots()).toEqual([]);
  env.terminals = [live("t7", "SHOP-41", { status: "blocked", report: { kind: "question" } })];
  expect(dots()).toEqual(["c3"]);
  env.terminals = [live("t7", "SHOP-41", { status: "blocked", report: { kind: "permission" } })];
  expect(dots()).toEqual([]);
});

/** Opens a comment as a click does: the overlay's view, mounted. */
async function overlay(w: any, id: string) {
  env.calls.length = 0;
  click(find(w.side("ticket.comments"), `comment-${id}`));
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  expect(spec).toMatchObject({ kind: "dialog", width: 0.6, height: 0.8 });
  const copy = mount(await load("bakers/main.js"), { ...spec.props, overlay: "overlay-3" });
  await flush();
  return copy;
}

test("a click on a comment opens its full text; Close closes it", async () => {
  const copy = await overlay(await ticketWindow("SHOP-56"), "p1");
  const root = copy.render();
  expect(texts(find(root, "comment-head"))).toEqual(["Plan · Claude Code · 12m", "Close"]);
  expect(markdownOf(root)).toContain("Show the date.");
  env.calls.length = 0;
  click(find(root, "comment-close"));
  expect(env.calls).toEqual([{ fn: "closeOverlay", args: ["overlay-3"] }]);
});

const older = {
  id: "p0",
  type: "plan",
  author: "Claude Code",
  created: "2026-01-01T10:00:00Z",
  body: "Older plan text",
};

test("a comment read without its body is read in the overlay, once", async () => {
  read.u56 = { ...read.u56, comments: [older, ...read.u56.comments] };
  const w = await ticketWindow("SHOP-56");
  expect(texts(find(w.side("ticket.comments"), "comment-p0"))).toContain("Click to read");
  const bodies = () =>
    fetched().filter((u) => /fields\[bb_comment--bb_comment\]=body/.test(decodeURIComponent(u)));
  const copy = await overlay(w, "p0");
  expect(bodies()).toHaveLength(1);
  expect(markdownOf(copy.render())).toBe("Older plan text");
  expect(texts(find(w.side("ticket.comments"), "comment-p0"))).toContain("Older plan text");
  await overlay(w, "p0");
  expect(bodies()).toHaveLength(0); // it is known now
});

test("a refresh landing while a body is read keeps the body the user opened", async () => {
  read.u56 = { ...read.u56, comments: [older, ...read.u56.comments] };
  const w = await ticketWindow("SHOP-56");
  const serve = env.fetch;
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  env.fetch = async (url: string, opts?: any) => {
    const u = decodeURIComponent(url);
    // Only the single-comment read waits; the refresh's own reads go through.
    if (u.includes("fields[bb_comment--bb_comment]=body") && !u.includes("operator]=IN"))
      await gate;
    return serve(url, opts);
  };
  const copy = await overlay(w, "p0");
  void store.getStore().refresh();
  await flush();
  release();
  await flush();
  expect(markdownOf(copy.render())).toBe("Older plan text");
  expect(texts(find(w.side("ticket.comments"), "comment-p0"))).toContain("Older plan text");
});

test("a body that cannot be read says why in the overlay, with Retry", async () => {
  read.u56 = { ...read.u56, comments: [older, ...read.u56.comments] };
  const w = await ticketWindow("SHOP-56");
  const serve = env.fetch;
  env.fetch = async (url: string, opts?: any) =>
    decodeURIComponent(url).includes("fields[bb_comment--bb_comment]=body")
      ? new Response("boom", { status: 500 })
      : serve(url, opts);
  const copy = await overlay(w, "p0");
  expect(texts(find(copy.render(), "failure"))[0]).toContain("HTTP 500");
  env.fetch = serve;
  click(find(copy.render(), "retry"));
  await flush();
  expect(markdownOf(copy.render())).toBe("Older plan text");
});

const ENDED = [
  {
    id: "r7",
    number: 1,
    state: "done",
    step: "plan",
    agent: "claude",
    started_at: at(300),
    ended_at: at(235),
    closed: true,
  },
  {
    id: "r8",
    number: 2,
    state: "failed",
    step: "working",
    agent: "codex",
    started_at: at(120),
    ended_at: at(90),
    closed: true,
  },
];
const withRuns = (runs: any[]) => ({
  jsonapi: { tickets: list.map((t: any) => (t.id === "u56" ? { ...t, runs } : t)) },
});

test("without a live run Run lists the earlier runs, newest first; a click unfolds one", async () => {
  const w = await ticketWindow("SHOP-56", withRuns(ENDED));
  const side = () => w.side("ticket.runs");
  click(find(side(), "run-r8")); // it failed, so it is unfolded by itself
  expect(texts(find(side(), "runs"))).toEqual([
    "Run 2 · working · 2h",
    "failed",
    "Run 1 · plan · 5h",
    "done",
  ]);
  click(find(side(), "run-r7"));
  const facts = texts(find(side(), "run-facts-r7"));
  const local = (min: number) => {
    const d = new Date(NOW - min * 60000);
    const two = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
  };
  expect(facts).toEqual([
    "Result",
    "done",
    "Agent",
    "Claude Code",
    "Started",
    local(300),
    "Ended",
    local(235),
    "Duration",
    "1h 5m",
  ]);
  click(find(side(), "run-r7"));
  expect(find(side(), "run-facts-r7")).toBeUndefined();
});

test("a run that goes on elsewhere says why its terminal is not here; none says so", async () => {
  const going = {
    id: "r9",
    number: 3,
    state: "running",
    step: "working",
    agent: "claude",
    started_at: at(5),
    closed: false,
  };
  const w = await ticketWindow("SHOP-56", withRuns([going]));
  expect(texts(w.side("ticket.runs"))).toEqual([
    "No live run terminal",
    "Run 3 · working · 5m",
    "running",
  ]);
  click(find(w.side("ticket.runs"), "run-r9"));
  expect(texts(find(w.side("ticket.runs"), "run-facts-r9"))).toContain("Still running");
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
  const none = await ticketWindow("SHOP-56");
  expect(texts(none.side("ticket.runs"))).toEqual(["No runs yet"]);
});

test("the Run tab is the terminal while one lives, else the earlier runs", async () => {
  env.terminals = [live("t7")];
  await ticketWindow();
  showDetail("ticket");
  await settled();
  expect(findNode(env.layout, "panel-body").active).toBe("run");
  expect(findNode(env.layout, "run-terminal").content).toEqual({ terminal: "t7" });
  env.terminals = [];
  await settled();
  expect(findNode(env.layout, "panel-body").active).toBe("side");
});

const shell = { address: "vps/t20", state: "live", labels: { "bakers.exec": "SHOP-41" } };

test("Large opens the shown terminal in the overlay: the agent's or a shell's", async () => {
  env.terminals = [live("t7"), shell];
  const w = await ticketWindow();
  showDetail("ticket");
  await settled();
  const large = async () => {
    env.calls.length = 0;
    click(find(w.side("ticket.run"), "run-large"));
    await flush(2);
    const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
    return spec.layout.children[1].content;
  };
  expect(await large()).toEqual({ terminal: "t7" });
  click(find(w.side("ticket.run"), "run-tab-vps/t20"));
  expect(await large()).toEqual({ terminal: "vps/t20" });
  expect(runs().filter(([c]) => c === "terminal.kill")).toEqual([]);
});

test("the ticket's middle takes the keyboard when asked, only in front", async () => {
  const w = await ticketWindow();
  let taken = 0;
  w.panel.inner.handle.focus = () => taken++;
  findNode(env.layout, "sidebar").hidden = true;
  showDetail("ticket");
  await flush();
  expect(taken).toBe(1);
  showDetail("project");
  await flush();
  expect(taken).toBe(1);
});

test("D pressed in a tab turns the text in the middle, round and round", async () => {
  const plan = { ...read.u41.comments[0], id: "plan1", type: "plan", body: "The plan" };
  const summary = { ...plan, id: "s1", type: "summary", body: "The summary" };
  read.u41 = { ...read.u41, comments: [summary, plan] };
  const { middle, side } = await ticketWindow("SHOP-41");
  const first = markdownOf(middle());
  const turned = [1, 2, 3].map(() => {
    key(side("ticket.comments"), "d");
    return markdownOf(middle());
  });
  expect(turned).toEqual(["The plan", "The summary", first]);
});

test("a live run whose terminal Herdr refused to show says so above the runs", async () => {
  const going = { id: "r9", number: 3, state: "running", started_at: at(5), closed: false };
  env.terminals = [live("t9", "SHOP-56")];
  refuseLayouts();
  const w = await ticketWindow("SHOP-56", withRuns([going]));
  showDetail("ticket");
  await settled();
  expect(findNode(env.layout, "panel-body").active).toBe("side");
  expect(texts(w.side("ticket.runs"))[0]).toBe(
    "Herdr could not show its terminal; Show agent tries again",
  );
});
