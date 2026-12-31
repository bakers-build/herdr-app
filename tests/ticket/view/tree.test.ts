// The tree in the sidebar: mouse, keys, filter menu, Recently closed, failures, the narrow form.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, live, NOW, resetMod } from "../../fixtures/shop";
import {
  click,
  cx,
  env,
  fetched,
  find,
  findText,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  runs,
  texts,
  walk,
} from "../../harness";

const { findNode }: any = await import("../../../mods/bakers/core/herdr.js");
const { closeObject, openTabs }: any = await import("../../../mods/bakers/core/opened.js");
const { inFront } = await import("../../fixtures/front");
const { showDetail, showTerminals, keyboardAsked } = inFront;
const { share }: any = await import("../../../mods/bakers/core/signal.js");
const store: any = await import("../../../mods/bakers/ticket/store.js");
const stale: any = await import("../../../mods/bakers/core/stale.js");
const terminal: any = await import("../../../mods/bakers/ticket/terminal.js");

const W1 = { id: "w1", name: "acme" };
const PROJECTS = [
  { id: "p1", name: "shop", key: "SHOP", workspace: W1 },
  { id: "p2", name: "api", key: "ACMEAPI", workspace: W1 },
  { id: "p3", name: "empty", key: "NIL", workspace: W1 },
];
const mine = [{ id: "r1", state: "running", agent: "claude", closed: false, runner: "c1" }];
const TICKETS = [
  {
    id: "u1",
    identifier: "SHOP-1",
    title: "Pay by card",
    state: "plan",
    project: "p1",
    type: "bug",
  },
  { id: "u2", identifier: "SHOP-2", title: "Basket", state: "working", project: "p1", runs: mine },
  { id: "u3", identifier: "API-1", title: "Rate limit", state: "review", project: "p2" },
];
const DEFAULT = {
  myRuns: false,
  mine: false,
  state: "open",
  label: null,
  type: null,
  project: null,
};

beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
  activeSpace();
});
afterEach(() => setSystemTime());

const served = (extra: any = {}) =>
  backend({ jsonapi: { projects: PROJECTS, tickets: TICKETS, ...extra } });
async function mountTree() {
  const copy = mount(await load("bakers/main.js"), { view: "ticket.tree" });
  await flush();
  copy.render();
  return copy;
}
async function tree(extra?: any) {
  served(extra);
  return mountTree();
}
/** The rows drawn, in order: a project's uuid or a ticket's identifier. */
function rows(copy: any): string[] {
  const out: string[] = [];
  walk(copy.render(), (n: any) => {
    const m = /^(?:project|row)-(.+)$/.exec(String(n?.calls?.id?.[0] ?? ""));
    if (m) out.push(m[1]);
  });
  return out;
}
/** What came to the front, in order. */
const shown = () =>
  runs()
    .filter(([c, a]: any) => c === "layout.select" && a.stack === "center")
    .map(([, a]: any) => a.child);
const selected = (copy: any, id: string) => find(copy.render(), id).calls.selected?.[0] ?? false;
const menu = () => {
  const o: any = env.calls.filter((c) => c.fn === "openOverlay").at(-1)?.args[0];
  return o.props.items as any[];
};

test("projects with their number of open tickets, folded at first", async () => {
  const copy = await tree();
  expect(rows(copy)).toEqual(["p2", "p1"]);
  expect(texts(find(copy.render(), "project-p1"))).toEqual(["shop", "2"]);
});

test("the arrow only folds; the row opens the project", async () => {
  const copy = await tree();
  click(find(copy.render(), "fold-p1"));
  expect(rows(copy)).toEqual(["p2", "p1", "SHOP-1", "SHOP-2"]);
  expect(texts(find(copy.render(), "row-SHOP-1"))).toEqual(["SHOP-1", "plan", "Pay by card"]);
  expect(shown()).toEqual([]);
  click(find(copy.render(), "project-p1"));
  expect(shown()).toEqual(["detail-project"]);
  expect(env.shared["bakers.project"]).toBe("p1");
  expect(selected(copy, "project-p1")).toBe(true);
  click(find(copy.render(), "fold-p1"));
  expect(rows(copy)).toEqual(["p2", "p1"]);
});

test("a click on a ticket opens it", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  click(find(copy.render(), "row-SHOP-2"));
  expect(env.shared["bakers.selected"]).toBe("SHOP-2");
  expect(shown()).toEqual(["detail-ticket"]);
  expect(selected(copy, "row-SHOP-2")).toBe(true);
  expect(selected(copy, "row-SHOP-1")).toBe(false);
});

test("what is unfolded survives a new mount", async () => {
  const copy = await tree();
  click(find(copy.render(), "fold-p2"));
  expect(env.shared["bakers.unfolded"]).toEqual(["p2"]);
  expect(rows(await mountTree())).toEqual(["p2", "API-1", "p1"]);
});

test("Up and Down move and the detail follows; Right unfolds, Left folds and goes to the project", async () => {
  const copy = await tree();
  const press = (k: string) => key(copy.render(), k);
  press("down");
  expect(env.shared["bakers.project"]).toBe("p2");
  press("down");
  expect(env.shared["bakers.project"]).toBe("p1");
  press("right");
  expect(rows(copy)).toEqual(["p2", "p1", "SHOP-1", "SHOP-2"]);
  press("down");
  expect(env.shared["bakers.selected"]).toBe("SHOP-1");
  expect(shown().at(-1)).toBe("detail-ticket");
  press("left"); // from a ticket to its project
  expect(selected(copy, "project-p1")).toBe(true);
  expect(shown().at(-1)).toBe("detail-project");
  press("left");
  expect(rows(copy)).toEqual(["p2", "p1"]);
  press("up");
  press("up"); // the first row stays
  expect(env.shared["bakers.project"]).toBe("p2");
});

test("the arrow keys replace one preview tab; a click and Enter open a lasting one", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  const tabs = () => openTabs().map((t: any) => (t.preview ? `(${t.id})` : t.id));
  const press = (k: string) => key(copy.render(), k);
  for (const [k, now] of [
    ["down", ["(p2)"]],
    ["down", ["(p1)"]],
    ["down", ["(SHOP-1)"]],
    ["enter", ["SHOP-1"]],
    ["down", ["SHOP-1", "(SHOP-2)"]],
    ["left", ["SHOP-1", "(p1)"]],
  ] as [string, string[]][]) {
    press(k);
    expect(tabs()).toEqual(now);
  }
  click(find(copy.render(), "row-SHOP-2"));
  expect(tabs()).toEqual(["SHOP-1", "(p1)", "SHOP-2"]);
  click(find(copy.render(), "project-p1"));
  expect(tabs()).toEqual(["SHOP-1", "p1", "SHOP-2"]);
});

test("the row the keys reach is scrolled to; a redraw alone scrolls nothing", async () => {
  const copy = await tree();
  key(copy.render(), "down");
  key(copy.render(), "down");
  copy.render();
  expect(env.scrolls.at(-1)).toBe(1);
  const before = env.scrolls.length;
  copy.render();
  expect(env.scrolls.length).toBe(before);
});

test("Enter and cmd-Enter open the row again, also over Herdr's tabs", async () => {
  const copy = await tree();
  key(copy.render(), "down");
  for (const k of ["enter", "cmd-enter"]) {
    env.calls.length = 0;
    key(copy.render(), k);
    expect(shown()).toEqual(["detail-project"]);
  }
});

test("/ goes to the search; it counts what matches and folds nothing; Esc clears it", async () => {
  const copy = await tree();
  key(copy.render(), "/");
  expect(copy.inner.search.focused).toBe(true);
  copy.inner.search.handlers.focus({}, cx());
  copy.inner.search.type("card");
  expect(rows(copy)).toEqual(["p1"]);
  expect(texts(find(copy.render(), "project-p1"))).toEqual(["shop", "1"]);
  expect(texts(find(copy.render(), "tree-count"))).toEqual(["1 ticket"]);
  key(copy.render(), "n"); // a letter in the field is no key
  expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  key(copy.render(), "escape");
  expect(copy.inner.search.value()).toBe("");
  expect(rows(copy)).toEqual(["p2", "p1"]);
  expect(find(copy.render(), "tree-count")).toBeUndefined();
  expect(env.shared["bakers.unfolded"]).toBeUndefined();
});

test("Up, Down and Enter in the search open the row and leave the field the keyboard", async () => {
  const copy = await tree();
  copy.inner.search.handlers.focus({}, cx());
  copy.inner.search.type("a");
  for (const k of ["down", "enter"]) {
    copy.inner.search.focused = false; // Herdr's hidden terminal has it
    copy.inner.handle.focused = false;
    setSystemTime(new Date(Date.now() + 1000));
    showTerminals();
    key(copy.render(), k);
    await flush();
    expect(copy.inner.search.focused).toBe(true);
    expect(copy.inner.handle.focused).toBe(false);
  }
  expect(shown()).toContain("detail-project");
  // a press elsewhere in the tree ends the search's hold
  copy.inner.search.handlers.blur({}, cx());
  setSystemTime(new Date(Date.now() + 1000));
  showDetail("project");
  await flush();
  expect(copy.inner.handle.focused).toBe(true);
});

/** Left or Right with the keyboard in the search: Herdr's field takes both for its caret, unless a
 *  binding of the mod holds around it. Returns whether one did. */
function fieldKey(copy: any, k: string): boolean {
  const box = find(copy.render(), "tree-search");
  const around = box.calls.key_context?.[0];
  const bound = env.calls
    .filter((c) => c.fn === "bind_keys")
    .flatMap((c) => c.args[0] as any[])
    .find((b) => b.keystroke === k && around && b.context === `${around} > Input`);
  if (!bound) return false;
  box.all.on_action.find(([name]: any) => name === bound.action)[1]({ action: bound.action }, cx());
  return true;
}

test("after an arrow in the search Right and Left fold; while typing they move the caret", async () => {
  const copy = await tree();
  copy.inner.search.handlers.focus({}, cx());
  copy.inner.search.type("card");
  expect(fieldKey(copy, "right")).toBe(false);
  key(copy.render(), "down");
  expect(fieldKey(copy, "right")).toBe(true);
  expect(rows(copy)).toEqual(["p1", "SHOP-1"]);
  expect(fieldKey(copy, "left")).toBe(true);
  expect(rows(copy)).toEqual(["p1"]);
  fieldKey(copy, "right");
  copy.inner.search.type("car");
  expect(fieldKey(copy, "left")).toBe(false);
  key(copy.render(), "escape");
  expect(rows(copy)).toEqual(["p2", "p1", "SHOP-1", "SHOP-2"]);
});

test("Enter in the search leaves Left and Right to the field", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  copy.inner.search.handlers.focus({}, cx());
  copy.inner.search.type("card");
  key(copy.render(), "down");
  key(copy.render(), "enter");
  expect(env.shared["bakers.project"]).toBe("p1");
  expect(fieldKey(copy, "left")).toBe(false);
});

test("Enter keeps the open ticket also with a blank search, and with the keys on a hidden Other", async () => {
  const front = () => openTabs().find((o: any) => o.front);
  served({
    tickets: [
      ...TICKETS,
      { id: "u9", identifier: "GONE-1", title: "Lost", state: "plan", project: "p9" },
    ],
  });
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await mountTree();
  const order = rows(copy);
  const press = (k: string, n = 1) => {
    for (let i = 0; i < n; i++) key(copy.render(), k);
  };
  press("down", order.indexOf("SHOP-2") + 1);
  click(find(copy.render(), "fold-p1"));
  copy.inner.search.type(" ");
  press("enter");
  expect(front()).toMatchObject({ id: "SHOP-2", preview: false });
  copy.inner.search.type("");
  click(find(copy.render(), "fold-p1"));
  press("up"); // SHOP-1, the preview
  press("down", rows(copy).length); // to the last row, Other, which opens nothing
  const was = front();
  expect(rows(copy).at(-1)).not.toBe(was.id);
  share("bakers.filter", { ...DEFAULT, type: "bug" });
  await flush();
  press("enter");
  expect(front()).toMatchObject({ id: was.id, preview: false });
  expect(openTabs()).toHaveLength(2);
});

test("a press in the search field, or /, gives it Left and Right back", async () => {
  const copy = await tree();
  copy.inner.search.type("card");
  const search = () => {
    key(copy.render(), "/");
    copy.inner.search.handlers.focus({}, cx());
  };
  key(copy.render(), "down"); // with the keyboard on the rows
  search();
  expect(fieldKey(copy, "left")).toBe(false);
  key(copy.render(), "down");
  expect(fieldKey(copy, "left")).toBe(true);
  find(copy.render(), "tree-search").calls["on_mouse_down:left"][1]({}, cx());
  expect(fieldKey(copy, "left")).toBe(false);
});

test("a project without open tickets is found by the search", async () => {
  const copy = await tree();
  copy.inner.search.type("nil");
  expect(rows(copy)).toEqual(["p3"]);
  copy.inner.search.type("zzz");
  expect(findText(copy.render(), 'Nothing else matches "zzz".')).toBeDefined();
});

test("the arrow folds during a search and a filter, and that stays afterwards", async () => {
  const copy = await tree();
  copy.inner.search.type("card");
  click(find(copy.render(), "fold-p1"));
  expect(rows(copy)).toEqual(["p1", "SHOP-1"]);
  copy.inner.search.type("");
  expect(rows(copy)).toEqual(["p2", "p1", "SHOP-1", "SHOP-2"]);
  share("bakers.filter", { ...DEFAULT, type: "bug" });
  await flush();
  expect(rows(copy)).toEqual(["p1", "SHOP-1"]);
  click(find(copy.render(), "fold-p1"));
  expect(rows(copy)).toEqual(["p1"]);
  share("bakers.filter", DEFAULT);
  await flush();
  expect(rows(copy)).toEqual(["p2", "p1"]);
  expect(env.shared["bakers.unfolded"]).toEqual([]);
});

test("Right and Left fold under a filter as without one", async () => {
  env.shared["bakers.filter"] = { ...DEFAULT, type: "bug" };
  const copy = await tree();
  key(copy.render(), "down");
  key(copy.render(), "right");
  expect(rows(copy)).toEqual(["p1", "SHOP-1"]);
  expect(env.shared["bakers.unfolded"]).toEqual(["p1"]);
  key(copy.render(), "left");
  expect(rows(copy)).toEqual(["p1"]);
});

test("Enter in the search opens the ticket found, or the project found by its name", async () => {
  const copy = await tree();
  copy.inner.search.handlers.focus({}, cx());
  copy.inner.search.type("card");
  key(copy.render(), "enter");
  expect(env.shared["bakers.selected"]).toBe("SHOP-1"); // though its project is folded
  expect(rows(copy)).toEqual(["p1"]);
  expect(env.shared["bakers.unfolded"]).toBeUndefined();
  copy.inner.search.type("nil");
  key(copy.render(), "enter");
  expect(env.shared["bakers.project"]).toBe("p3");
});

test("with the open ticket's project folded the keys go on from the project", async () => {
  const at = async (k: string) => {
    env.shared["bakers.unfolded"] = [];
    env.shared["bakers.selected"] = "SHOP-1";
    showDetail("ticket");
    const copy = await tree();
    key(copy.render(), k);
    return copy;
  };
  const order = rows(await tree());
  await at("up");
  expect(env.shared["bakers.project"]).toBe(order[order.indexOf("p1") - 1]);
  await at("right");
  expect(env.shared["bakers.unfolded"]).toEqual(["p1"]);
});

test("Enter keeps the open ticket's tab while a fold or a filter hides its row", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  const hide = {
    fold: () => click(find(copy.render(), "fold-p1")),
    filter: () => share("bakers.filter", { ...DEFAULT, type: "bug" }),
  };
  for (const [how, go] of Object.entries(hide)) {
    env.shared["bakers.unfolded"] = ["p1"];
    click(find(copy.render(), "project-p1"));
    key(copy.render(), "down");
    key(copy.render(), "down");
    expect(openTabs().find((o: any) => o.front)).toMatchObject({ id: "SHOP-2", preview: true });
    go();
    await flush();
    expect(rows(copy)).not.toContain("SHOP-2");
    key(copy.render(), "enter");
    expect(openTabs().find((o: any) => o.front)).toMatchObject({ id: "SHOP-2", preview: false });
    expect([how, openTabs().length]).toEqual([how, 2]);
    click(find(copy.render(), "project-p1"));
    closeObject("ticket", "SHOP-2");
  }
});

test("Enter in the search stays on the folded project the arrows went to", async () => {
  const copy = await tree();
  copy.inner.search.handlers.focus({}, cx());
  copy.inner.search.type("-"); // in every identifier
  key(copy.render(), "down");
  key(copy.render(), "down");
  expect(env.shared["bakers.project"]).toBe("p1");
  key(copy.render(), "enter");
  expect(env.shared["bakers.selected"]).toBeUndefined();
  copy.inner.search.type("card"); // another search starts anew
  key(copy.render(), "enter");
  expect(env.shared["bakers.selected"]).toBe("SHOP-1");
});

test("N and + open New ticket; R and ... Refresh read again", async () => {
  const copy = await tree();
  key(copy.render(), "n");
  click(find(copy.render(), "tree-new"));
  const forms = env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);
  expect(forms).toEqual([
    { view: "dialog", form: "create" },
    { view: "dialog", form: "create" },
  ]);
  env.calls.length = 0;
  key(copy.render(), "r");
  await flush();
  expect(fetched().some((u) => u.includes("/bb_ticket/bb_ticket?"))).toBe(true);
  expect(fetched().some((u) => u.includes("/bb_project/bb_project?"))).toBe(true);
  click(find(copy.render(), "tree-menu"));
  expect(menu()).toEqual([{ label: "Refresh", action: ["ticket.refresh"] }]);
});

test("My runs is a button with its number", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  expect(texts(find(copy.render(), "tree-my-runs"))).toEqual(["My runs", "1"]);
  click(find(copy.render(), "tree-my-runs"));
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, myRuns: true });
  expect(rows(copy)).toEqual(["p1", "SHOP-2"]);
  click(find(copy.render(), "tree-my-runs"));
  await flush();
  expect(env.shared["bakers.filter"]).toEqual(DEFAULT);
});

test("Filter opens its dropdown", async () => {
  const copy = await tree();
  click(find(copy.render(), "tree-filter"));
  expect(env.calls.filter((c) => c.fn === "openOverlay").at(-1)?.args[0]).toMatchObject({
    kind: "popup",
    props: { view: "ticket.filter" },
  });
});

test("F opens the filter's dropdown; in the search it is a letter", async () => {
  const copy = await tree();
  const opened = () => env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0]);
  key(copy.render(), "f");
  expect(opened()).toMatchObject([{ kind: "popup", props: { view: "ticket.filter" } }]);
  key(copy.render(), "/");
  expect(copy.inner.searching).toBe(true);
  key(copy.render(), "f");
  expect(opened()).toHaveLength(1);
});

test("the filter's dropdown stands below its button, wherever the pointer is", async () => {
  const copy = await tree();
  const move = (y: number) =>
    find(copy.render(), "tree-filter").calls.on_window_mouse_move[0]({
      position: { x: 700, y: 500 },
      bounds: { x: 90, y, width: 70, height: 24 },
    });
  const at = () => (env.calls.filter((c) => c.fn === "openOverlay").at(-1) as any).args[0].at;
  move(80);
  key(copy.render(), "f");
  expect(at()).toEqual({ x: 90, y: 108 });
  click(find(copy.render(), "tree-filter"));
  expect(at()).toEqual({ x: 90, y: 108 });
  const writes = () => env.calls.filter((c) => c.fn === "setShared").length;
  const before = writes();
  move(80); // a shared write redraws every copy
  expect(writes()).toBe(before);
  move(90);
  key(copy.render(), "f");
  expect(at()).toEqual({ x: 90, y: 118 });
});

test("each active filter is a chip below the head, and × removes that one only", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  expect(find(copy.render(), "tree-chips")).toBeUndefined();
  const all = {
    myRuns: true,
    mine: true,
    state: "plan",
    label: "ui",
    type: "bug",
    project: "p1",
  };
  const chips = {
    state: ["State: Plan", { state: "open" }],
    label: ["Label: ui", { label: null }],
    type: ["Type: bug", { type: null }],
    mine: ["Mine", { mine: false }],
    project: ["Project: shop", { project: null }],
  } as Record<string, [string, any]>;
  for (const [kind, [text, without]] of Object.entries(chips)) {
    share("bakers.filter", all);
    await flush();
    const root = copy.render();
    // My runs has its button
    expect(texts(find(root, "tree-chips"))).toEqual(
      Object.values(chips).flatMap(([label]) => [label, "×"]),
    );
    expect(texts(find(root, `chip-${kind}`))).toEqual([text, "×"]);
    click(find(root, `chip-${kind}-remove`));
    await flush();
    expect(env.shared["bakers.filter"]).toEqual({ ...all, ...without });
  }
  share("bakers.filter", { ...DEFAULT, type: "bug" });
  await flush();
  expect(rows(copy)).toEqual(["p1", "SHOP-1"]);
  click(find(copy.render(), "chip-type-remove"));
  await flush();
  expect(rows(copy)).toEqual(["p2", "p1", "SHOP-1", "SHOP-2"]);
  expect(find(copy.render(), "tree-chips")).toBeUndefined();
  share("bakers.filter", { ...DEFAULT, state: "closed" });
  await flush();
  expect(texts(find(copy.render(), "chip-state"))).toEqual(["State: Recently closed", "×"]);
});

test("the detail stays when its ticket is filtered out; Down then starts at the first row", async () => {
  env.shared["bakers.unfolded"] = ["p1", "p2"];
  const copy = await tree();
  click(find(copy.render(), "row-API-1"));
  env.calls.length = 0;
  share("bakers.filter", { ...DEFAULT, type: "bug" });
  await flush();
  expect(rows(copy)).toEqual(["p1", "SHOP-1"]);
  expect(env.shared["bakers.selected"]).toBe("API-1");
  expect(runs()).toEqual([]);
  key(copy.render(), "down");
  expect(env.shared["bakers.project"]).toBe("p1");
});

test("a ticket whose agent waits says why, without a request", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  expect(find(copy.render(), "needs-SHOP-2")).toBeUndefined();
  env.calls.length = 0;
  env.terminals = [live("t7", "SHOP-2", { status: "blocked", report: { kind: "question" } })];
  expect(texts(find(copy.render(), "needs-SHOP-2"))).toEqual(["Asked a question"]);
  expect(fetched()).toEqual([]);
});

test("with two workspaces a project names its own, with one it does not", async () => {
  expect(texts(find((await tree()).render(), "project-p1"))).toEqual(["shop", "2"]);
  resetMod();
  const two = PROJECTS.map((p) =>
    p.id === "p2" ? { ...p, workspace: { id: "w2", name: "zeta" } } : p,
  );
  const copy = await tree({ projects: two });
  expect(texts(find(copy.render(), "project-p1"))).toEqual(["shop", "acme", "2"]);
});

const closedOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `x${i}`,
    identifier: `SHOP-${900 - i}`,
    title: `Old ${i}`,
    state: "done",
    closed: true,
    closed_date: new Date(NOW - i * 60_000).toISOString(),
    project: "p1",
  }));

test("Recently closed lists the server's closed tickets under their projects, 50 at a time", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  env.shared["bakers.filter"] = { ...DEFAULT, state: "closed" };
  const copy = await tree({ tickets: [...TICKETS, ...closedOf(60)] });
  expect(rows(copy).slice(0, 3)).toEqual(["p1", "SHOP-900", "SHOP-899"]);
  expect(rows(copy)).toHaveLength(51);
  expect(texts(find(copy.render(), "show-more"))).toEqual(["Show 50 more"]);
  click(find(copy.render(), "show-more"));
  await flush();
  expect(rows(copy)).toHaveLength(61);
  expect(find(copy.render(), "show-more")).toBeUndefined();
});

test("Recently closed of one project is asked of the server, and anew for another", async () => {
  env.shared["bakers.unfolded"] = ["p1", "p2"];
  env.shared["bakers.filter"] = { ...DEFAULT, state: "closed", project: "p2" };
  const old = { ...closedOf(61)[60], id: "y1", identifier: "API-9", project: "p2" };
  const copy = await tree({ tickets: [...TICKETS, ...closedOf(60), old] });
  expect(rows(copy)).toEqual(["p2", "API-9"]);
  expect(find(copy.render(), "show-more")).toBeUndefined();
  share("bakers.filter", { ...DEFAULT, state: "closed", project: "p1" });
  await flush();
  expect(rows(copy)).toHaveLength(51);
});

test("Recently closed says it loads while another project's tickets are asked for", async () => {
  env.shared["bakers.filter"] = { ...DEFAULT, state: "closed", project: "p1" };
  const copy = await tree({ tickets: [...TICKETS, ...closedOf(3)] });
  env.fetch = () => new Promise(() => {});
  key(copy.render(), "r"); // the same project: what was read stays
  await flush();
  expect(rows(copy)).toEqual(["p1"]);
  share("bakers.filter", { ...DEFAULT, state: "closed", project: "p2" });
  await flush();
  expect(rows(copy)).toEqual([]);
  expect(findText(copy.render(), "Loading tickets…")).toBeDefined();
});

const down = async () => new Response("down", { status: 500 }) as any;

test("a failed refresh keeps rows and folds and stands above them with Retry", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  const before = rows(copy);
  const good = env.fetch;
  env.fetch = down;
  key(copy.render(), "r");
  await flush();
  const ids: string[] = [];
  walk(copy.render(), (n: any) => void ids.push(String(n?.calls?.id?.[0] ?? "")));
  expect(ids.indexOf("retry")).toBeGreaterThan(-1);
  expect(ids.indexOf("retry")).toBeLessThan(ids.indexOf("project-p2"));
  expect(rows(copy)).toEqual(before);
  expect(env.shared["bakers.unfolded"]).toEqual(["p1"]);
  env.fetch = good;
  click(find(copy.render(), "retry"));
  await flush();
  expect(find(copy.render(), "retry")).toBeUndefined();
});

test("while the tickets load it says so; one that never answers has failed after 30 s", async () => {
  served();
  env.fetch = () => new Promise(() => {});
  const copy = await mountTree();
  expect(findText(copy.render(), "Loading tickets…")).toBeDefined();
  expect(find(copy.render(), "retry")).toBeUndefined();
  setSystemTime(new Date(NOW + 31_000));
  fireTimers();
  await flush();
  expect(find(copy.render(), "retry")).toBeDefined();
  expect(findText(copy.render(), "Loading tickets…")).toBeUndefined();
});

test("projects that fail say so with Retry; their tickets stand under Other meanwhile", async () => {
  served();
  const good = env.fetch;
  env.fetch = (u: string, o?: any) => (u.includes("/bb_project/bb_project?") ? down() : good(u, o));
  const copy = await mountTree();
  expect(find(copy.render(), "retry")).toBeDefined();
  expect(rows(copy)).toEqual(["other"]);
  env.fetch = good;
  click(find(copy.render(), "retry"));
  await flush();
  expect(rows(copy)).toEqual(["p2", "p1"]);
});

test("a closed page that fails, or hangs for 30 s, offers Retry", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  env.shared["bakers.filter"] = { ...DEFAULT, state: "closed" };
  const copy = await tree({ tickets: [...TICKETS, ...closedOf(1)] });
  const good = env.fetch;
  for (const broken of [down, () => new Promise(() => {})] as any[]) {
    env.fetch = broken;
    void store.getStore().refresh();
    await flush();
    fireTimers(30_000);
    await flush();
    expect(find(copy.render(), "retry")).toBeDefined();
    expect(rows(copy)).toEqual(["p1", "SHOP-900"]); // what was read stays
    env.fetch = good;
    click(find(copy.render(), "retry"));
    await flush();
    expect(rows(copy)).toEqual(["p1", "SHOP-900"]);
  }
});

test("no open ticket at all says so", async () => {
  const copy = await tree({ tickets: [] });
  expect(rows(copy)).toEqual([]);
  expect(findText(copy.render(), "No other open tickets.")).toBeDefined();
});

test("narrower than 120 px it is one button that widens the sidebar", async () => {
  const copy = await tree();
  findNode(env.layout, "sidebar").size = { px: 44 };
  const root = copy.render();
  expect(rows(copy)).toEqual([]);
  expect(find(root, "tree-search")).toBeUndefined();
  expect(find(root, "tree-foot")).toBeUndefined();
  env.calls.length = 0;
  click(find(root, "tree-widen"));
  expect(runs()).toEqual([["layout.resize", { id: "sidebar", px: 280 }]]);
});

/** The row below the tree. */
const foot = (copy: any) => texts(find(copy.render(), "tree-foot"));
/** The full reads: the list without a time to start from. */
const fullReads = () =>
  fetched().filter((u) => u.includes("/bb_run/ticket") && !u.includes("page[limit]=1&")).length;

test("the row below stands outside the scrolling rows, without an age before a full read", async () => {
  const copy = await tree();
  expect(foot(copy)).toEqual(["Refresh"]);
  const root = copy.render();
  expect(find(find(root, "tree-rows"), "tree-foot")).toBeUndefined();
  stale.fullDone(NOW - 5 * 60_000);
  expect(foot(copy)).toEqual(["Refresh", "updated 5m ago"]);
  expect(texts(find(copy.render(), "tree-updated"))).toEqual(["updated 5m ago"]);
});

test("a click asks for one full read, a second one while it is open for none", async () => {
  const copy = await tree();
  stale.fullDone(NOW - 5 * 60_000);
  env.calls.length = 0;
  const serve = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  env.fetch = async (url: string, o?: any) => {
    await gate;
    return serve(url, o);
  };
  const button = find(copy.render(), "tree-refresh");
  click(button);
  await flush();
  expect(foot(copy)).toEqual(["Refreshing…", "updated 5m ago"]);
  expect(find(copy.render(), "tree-refresh").calls.disabled).toEqual([true]);
  click(button);
  key(copy.render(), "r");
  await flush();
  expect(fullReads()).toBe(1);
  release();
  await flush(20);
  expect(foot(copy)).toEqual(["Refresh", "updated 1m ago"]);
  expect(fullReads()).toBe(1);
});

test("a refresh that fails keeps the age and offers the button again", async () => {
  const copy = await tree();
  stale.fullDone(NOW - 5 * 60_000);
  env.fetch = async () => new Response("down", { status: 500 }) as any;
  click(find(copy.render(), "tree-refresh"));
  await flush(20);
  expect(foot(copy)).toEqual(["Refresh", "updated 5m ago"]);
  expect(find(copy.render(), "retry")).toBeDefined();
});

test("a round after a signal leaves the age and the button", async () => {
  const copy = await tree();
  stale.fullDone(NOW - 5 * 60_000);
  const serve = env.fetch;
  env.fetch = () => new Promise(() => {});
  stale.written();
  void stale.serve(Date.now() + 1000);
  await flush();
  expect(foot(copy)).toEqual(["Refresh", "updated 5m ago"]);
  env.fetch = serve;
});

test("it takes the keyboard when a detail comes to the front, not after Show agent", async () => {
  const copy = await tree();
  copy.inner.handle.focused = false;
  env.shared["bakers.selected"] = "SHOP-2";
  showDetail("ticket");
  expect(keyboardAsked().by).toBe("tree");
  await flush();
  expect(copy.inner.handle.focused).toBe(true);
  copy.inner.handle.focused = false;
  env.terminals = [live("t7", "SHOP-2")];
  terminal.showAgent("SHOP-2");
  await flush();
  copy.render();
  expect(copy.inner.handle.focused).toBe(false);
});

test("a wish for the keyboard from before a restart is not served", async () => {
  env.shared["bakers.keyboard"] = { by: "tree", at: Date.now() - 6000 };
  expect((await tree()).inner.handle.focused).toBe(false);
  env.shared["bakers.keyboard"] = { by: "tree", at: Date.now() - 500 };
  expect((await tree()).inner.handle.focused).toBe(true);
});

test("a press in the search field leaves it the keyboard; one elsewhere in the tree takes it", async () => {
  const copy = await tree();
  copy.inner.handle.focused = false;
  const stopped = { n: 0 };
  find(copy.render(), "tree-search").calls["on_mouse_down:left"][1](
    {},
    { stop_propagation: () => stopped.n++, notify() {} },
  );
  expect(stopped.n).toBe(1);
  copy.render().calls["on_mouse_down:left"][1]({}, cx());
  expect(copy.inner.handle.focused).toBe(true);
});
