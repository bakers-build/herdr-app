// The tree in the sidebar: mouse, keys, filter menu, Recently closed, failures, the narrow form.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, live, NOW, resetMod } from "../../fixtures/shop";
import {
  click,
  counted,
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
const registry: any = await import("../../../mods/bakers/core/registry.js");
const { viewOf }: any = await import("../../../mods/bakers/core/router.js");
const store: any = await import("../../../mods/bakers/ticket/store.js");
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
    created: new Date(NOW).toISOString(),
  },
  {
    id: "u2",
    identifier: "SHOP-2",
    title: "Basket",
    state: "working",
    project: "p1",
    runs: mine,
    created: new Date(NOW - 60_000).toISOString(),
  },
  { id: "u3", identifier: "API-1", title: "Rate limit", state: "review", project: "p2" },
];
const DEFAULT = {
  myRuns: false,
  mine: false,
  states: [] as string[],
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
/** The props of the dialogs opened. */
const forms = () =>
  env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);

test("projects with their number of open tickets, folded at first", async () => {
  const copy = await tree();
  expect(rows(copy)).toEqual(["p2", "p1"]);
  expect(texts(find(copy.render(), "project-p1"))).toEqual(["SH", "shop", "2", "1"]);
  expect(texts(find(copy.render(), "project-p2"))).toEqual(["AP", "api", "1"]);
});

test("a folded project tells its open tickets and running agents, and unfolding asks for nothing", async () => {
  const on = (n: number, run: any) => ({
    id: `x${n}`,
    identifier: `SHOP-${n}`,
    title: `Title ${n}`,
    state: "working",
    labels: [],
    closed: false,
    project: "p1",
    runs: [{ id: `r${n}`, agent: "claude", closed: false, runner: "c1", ...run }],
  });
  const copy = await tree({ tickets: [on(1, { state: "running" }), on(2, { state: "expired" })] });
  expect(texts(find(copy.render(), "project-p1"))).toEqual(["SH", "shop", "2", "1"]);
  env.calls.length = 0;
  click(find(copy.render(), "fold-p1"));
  await flush();
  expect(rows(copy)).toEqual(["p1", "SHOP-2", "SHOP-1"]);
  const dot = (id: string) => find(find(copy.render(), `row-${id}`), "run-dot-unknown");
  expect(dot("SHOP-1")).toBeDefined();
  expect(dot("SHOP-2")).toBeUndefined();
  expect(env.calls.filter((c) => c.fn === "fetch")).toEqual([]);
});

test("the arrow only folds; the row opens the project", async () => {
  const copy = await tree();
  click(find(copy.render(), "fold-p1"));
  expect(rows(copy)).toEqual(["p2", "p1", "SHOP-1", "SHOP-2"]);
  expect(texts(find(copy.render(), "row-SHOP-1"))).toEqual(["SHOP-1", "Pay by card"]);
  expect(shown()).toEqual([]);
  click(find(copy.render(), "project-p1"));
  expect(shown()).toEqual(["detail-project"]);
  expect(env.shared["bakers.project"]).toBe("p1");
  expect(selected(copy, "project-p1")).toBe(true);
  click(find(copy.render(), "fold-p1"));
  expect(rows(copy)).toEqual(["p2", "p1"]);
});

test("a click on a project's arrow or its + does not reach the row below", async () => {
  const copy = await tree();
  for (const id of ["fold-p1", "new-p1"]) expect(click(find(copy.render(), id)).stopped).toBe(true);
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

test("/ goes to the search; it folds nothing, and Esc clears it", async () => {
  const copy = await tree();
  key(copy.render(), "/");
  expect(copy.inner.search.focused).toBe(true);
  copy.inner.search.handlers.focus({}, cx());
  copy.inner.search.type("card");
  expect(rows(copy)).toEqual(["p1"]);
  expect(texts(find(copy.render(), "project-p1"))).toEqual(["SH", "shop", "1"]);
  key(copy.render(), "n"); // a letter in the field is no key
  expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  key(copy.render(), "escape");
  expect(copy.inner.search.value()).toBe("");
  expect(rows(copy)).toEqual(["p2", "p1"]);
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

test("the head holds the mark, the search and Filter, which stays neutral; the row below tells how many kinds are on", async () => {
  const copy = await tree();
  const head = () => find(copy.render(), "tree-head");
  const button = () => find(copy.render(), "tree-filter");
  expect(texts(head())).toEqual(["Filter"]);
  const active = () => find(copy.render(), "tree-active");
  expect(active()).toBeUndefined();
  share("bakers.filter", { ...DEFAULT, myRuns: true, states: ["closed"], project: "p1" });
  await flush();
  expect(texts(head())).toEqual(["Filter"]);
  expect(button().calls.bg).toEqual(["surface"]);
  expect(button().calls.border_color).toEqual(["border"]);
  expect(texts(active())).toEqual(["3 filters"]);
  share("bakers.filter", { ...DEFAULT, states: ["plan", "working"] });
  await flush();
  expect(texts(active())).toEqual(["1 filter"]);
  share("bakers.filter", DEFAULT);
  await flush();
  expect(active()).toBeUndefined();
});

test("a project's name is semibold", async () => {
  const copy = await tree();
  expect(findText(find(copy.render(), "project-p1"), "shop").calls.font_weight).toEqual([600]);
});

test("+ stands at an unfolded project, at another under the pointer and on the keyboard's row", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  const plus = () => ["p1", "p2"].filter((p) => find(copy.render(), `new-${p}`));
  expect(plus()).toEqual(["p1"]);
  const over = (on: boolean) => find(copy.render(), "project-p2").calls.on_hover[0](on, cx());
  over(true);
  expect(plus()).toEqual(["p1", "p2"]);
  over(false);
  expect(plus()).toEqual(["p1"]);
  key(copy.render(), "down"); // p2
  expect(plus()).toEqual(["p1", "p2"]);
});

test("the pointer that came to another row first keeps that row's + when the old one is left", async () => {
  const copy = await tree();
  const over = (p: string, on: boolean) =>
    find(copy.render(), `project-${p}`).calls.on_hover[0](on, cx());
  over("p2", true);
  over("p1", true);
  over("p2", false);
  expect(find(copy.render(), "new-p1")).toBeDefined();
});

test("+ and N open New ticket with the project they stand at, and open nothing else", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  key(copy.render(), "n"); // no row yet: the form finds the project itself
  click(find(copy.render(), "new-p1"));
  expect(shown()).toEqual([]);
  key(copy.render(), "down"); // p2
  key(copy.render(), "n");
  key(copy.render(), "down");
  key(copy.render(), "down"); // SHOP-1
  key(copy.render(), "n");
  const form = { view: "dialog", form: "create" };
  expect(forms()).toEqual([
    form,
    { ...form, project: "p1" },
    { ...form, project: "p2" },
    { ...form, project: "p1" },
  ]);
});

test("tickets without a known project stand under Other, which offers no new ticket", async () => {
  env.shared["bakers.unfolded"] = ["other"];
  const lost = { id: "u9", identifier: "GONE-1", title: "Lost", state: "plan", project: "p9" };
  const copy = await tree({ tickets: [lost] });
  expect(rows(copy)).toEqual(["other", "GONE-1"]);
  expect(find(copy.render(), "new-other")).toBeUndefined();
  key(copy.render(), "down");
  key(copy.render(), "n");
  expect(forms()).toEqual([{ view: "dialog", form: "create" }]);
});

test("R reads tickets and projects again", async () => {
  const copy = await tree();
  env.calls.length = 0;
  key(copy.render(), "r");
  await flush();
  expect(fetched().some((u) => u.includes("/bb_ticket/bb_ticket?"))).toBe(true);
  expect(fetched().some((u) => u.includes("/bb_project/bb_project?"))).toBe(true);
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

test("a ticket's dot follows its agent in both directions after one look, without a request", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const working = [live("t7", "SHOP-2", { status: "working" })];
  env.terminals = working;
  served();
  const { c, redraws } = counted();
  const View = viewOf("ticket.tree");
  const copy = new View({});
  copy.init({}, c);
  await flush();
  const look = registry.get("window.task", "run.watch").run;
  /** How often the tree redraws itself after one look. */
  const looked = async () => {
    await flush();
    const before = redraws();
    look();
    await flush();
    return redraws() - before;
  };
  await looked();
  const dot = (id: string, state: string) =>
    find(find(copy.render(), `row-${id}`), `run-dot-${state}`);
  for (const state of ["working", "unknown", "blocked"])
    expect(dot("SHOP-1", state)).toBeUndefined();
  expect(dot("SHOP-2", "working")).toBeDefined();
  env.calls.length = 0;
  env.terminals = [live("t7", "SHOP-2", { status: "blocked", report: { kind: "question" } })];
  expect(await looked()).toBe(1);
  expect(dot("SHOP-2", "working")).toBeUndefined();
  expect(dot("SHOP-2", "blocked").calls.tooltip).toEqual(["Blocked · Asked a question · 1m"]);
  expect(await looked()).toBe(0);
  env.terminals = working;
  expect(await looked()).toBe(1);
  expect(dot("SHOP-2", "working")).toBeDefined();
  expect(fetched()).toEqual([]);
});

test("under the pointer a project says its name, with two workspaces also its own", async () => {
  const says = async (extra?: any) =>
    find((await tree(extra)).render(), "project-p1").calls.tooltip;
  expect(await says()).toEqual(["shop"]);
  resetMod();
  const two = PROJECTS.map((p) =>
    p.id === "p2" ? { ...p, workspace: { id: "w2", name: "zeta" } } : p,
  );
  expect(await says({ projects: two })).toEqual(["shop · acme"]);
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
  env.shared["bakers.filter"] = { ...DEFAULT, states: ["closed"] };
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
  env.shared["bakers.filter"] = { ...DEFAULT, states: ["closed"], project: "p2" };
  const old = { ...closedOf(61)[60], id: "y1", identifier: "API-9", project: "p2" };
  const copy = await tree({ tickets: [...TICKETS, ...closedOf(60), old] });
  expect(rows(copy)).toEqual(["p2", "API-9"]);
  expect(find(copy.render(), "show-more")).toBeUndefined();
  share("bakers.filter", { ...DEFAULT, states: ["closed"], project: "p1" });
  await flush();
  expect(rows(copy)).toHaveLength(51);
});

test("Recently closed says it loads while another project's tickets are asked for", async () => {
  env.shared["bakers.filter"] = { ...DEFAULT, states: ["closed"], project: "p1" };
  const copy = await tree({ tickets: [...TICKETS, ...closedOf(3)] });
  env.fetch = () => new Promise(() => {});
  key(copy.render(), "r"); // the same project: what was read stays
  await flush();
  expect(rows(copy)).toEqual(["p1"]);
  share("bakers.filter", { ...DEFAULT, states: ["closed"], project: "p2" });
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
  env.shared["bakers.filter"] = { ...DEFAULT, states: ["closed"] };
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
  env.calls.length = 0;
  click(find(root, "tree-widen"));
  expect(runs()).toEqual([["layout.resize", { id: "sidebar", px: 280 }]]);
});

/** The full reads: the list without a time to start from. */
const fullReads = () =>
  fetched().filter((u) => u.includes("/bb_run/ticket") && !u.includes("page[limit]=1&")).length;

test("R asks for one full read, a second one while it is open for none", async () => {
  const copy = await tree();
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
  key(copy.render(), "r");
  await flush();
  key(copy.render(), "r");
  await flush();
  expect(fullReads()).toBe(1);
  release();
  await flush(20);
  expect(fullReads()).toBe(1);
});

test("a refresh that fails keeps the rows and offers Retry", async () => {
  const copy = await tree();
  const before = rows(copy);
  env.fetch = async () => new Response("down", { status: 500 }) as any;
  key(copy.render(), "r");
  await flush(20);
  expect(rows(copy)).toEqual(before);
  expect(find(copy.render(), "retry")).toBeDefined();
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

const NO_PINS = "No pinned projects. Pin one with Pin project in its Actions.";
const title = (copy: any) => texts(find(copy.render(), "tree-projects"));

test("the row above the tree names the projects, counts them and switches to the pinned ones", async () => {
  env.shared["bakers.pins"] = ["p1"];
  const copy = await tree();
  const pin = () => find(copy.render(), "tree-pinned");
  expect(title(copy)).toEqual(["Projects", "2"]);
  expect(pin().calls.tooltip).toEqual(["Show only pinned projects"]);
  click(pin());
  expect(rows(copy)).toEqual(["p1"]);
  expect(title(copy)).toEqual(["Pinned projects", "1"]);
  expect(pin().calls.tooltip).toEqual(["Show all projects"]);
  expect(pin().calls.bg).toEqual(["selected"]);
  click(pin());
  expect(rows(copy)).toEqual(["p2", "p1"]);
  expect(shown()).toEqual([]);
});

test("a search with the switch on says Projects, and the pin stays on", async () => {
  env.shared["bakers.pins"] = ["p1"];
  env.shared["bakers.pinnedOnly"] = true;
  const copy = await tree();
  copy.inner.search.type("rate");
  expect(rows(copy)).toEqual(["p2"]);
  expect(title(copy)).toEqual(["Projects", "1"]);
  expect(find(copy.render(), "tree-pinned").calls.bg).toEqual(["selected"]);
});

test("the switch without a readable pin says so and how to pin, and can be turned off", async () => {
  env.shared["bakers.pins"] = ["gone"];
  env.shared["bakers.pinnedOnly"] = true;
  const copy = await tree();
  expect(rows(copy)).toEqual([]);
  expect(findText(copy.render(), NO_PINS)).toBeDefined();
  click(find(copy.render(), "tree-pinned"));
  expect(rows(copy)).toEqual(["p2", "p1"]);
  expect(findText(copy.render(), NO_PINS)).toBeUndefined();
});

test("a filter that leaves no pinned project does not say that none is pinned", async () => {
  env.shared["bakers.pins"] = ["p2"];
  env.shared["bakers.pinnedOnly"] = true;
  env.shared["bakers.filter"] = { ...DEFAULT, type: "bug" };
  const copy = await tree();
  expect(rows(copy)).toEqual([]);
  expect(findText(copy.render(), NO_PINS)).toBeUndefined();
});

test("a pinned project has a small pin after its name", async () => {
  env.shared["bakers.pins"] = ["p1"];
  const copy = await tree();
  expect(find(copy.render(), "pin-p1").calls.tooltip).toEqual(["Pinned"]);
  expect(find(copy.render(), "pin-p2")).toBeUndefined();
});

test("the command switches to the pinned projects and back", async () => {
  const copy = await tree();
  const { label, run } = registry.get("command", "pinned");
  expect(label).toBe("Pinned projects only, on or off");
  run();
  expect(title(copy)[0]).toBe("Pinned projects");
  run();
  expect(title(copy)[0]).toBe("Projects");
});

test("the filters that are on open below their button, by mouse, shift-F and the command", async () => {
  env.shared["bakers.filter"] = { ...DEFAULT, type: "bug" };
  const copy = await tree();
  const opened = () =>
    env.calls
      .filter((c) => c.fn === "openOverlay")
      .map((c: any) => [c.args[0].props, c.args[0].at]);
  find(copy.render(), "tree-active").calls.on_window_mouse_move[0]({
    position: { x: 700, y: 500 },
    bounds: { x: 160, y: 108, width: 80, height: 24 },
  });
  click(find(copy.render(), "tree-active"));
  key(copy.render(), "shift-f");
  const { label, run } = registry.get("command", "active-filters");
  expect(label).toBe("Active filters...");
  run();
  const one = [{ view: "ticket.active-filters" }, { x: 144, y: 136 }];
  expect(opened()).toEqual([one, one, one]);
  share("bakers.filter", DEFAULT);
  await flush();
  key(copy.render(), "shift-f");
  run();
  expect(opened()).toHaveLength(3);
});

const ALL = ["p2", "p1", "SHOP-1", "SHOP-2"];
const MINE = ["p2", "p1", "SHOP-2"];
const dotOf = (copy: any, p = "p1") => find(copy.render(), `mine-${p}`);

test("a click on the green dot unfolds the project and shows only my tickets; a second one all", async () => {
  const copy = await tree();
  expect(dotOf(copy, "p2")).toBeUndefined(); // no run of mine, no dot
  expect(dotOf(copy).calls.tooltip).toEqual(["Show only the ticket with your active run"]);
  expect(dotOf(copy).calls.accessibility_label).toEqual(dotOf(copy).calls.tooltip);
  expect(dotOf(copy).calls.bg).toBeUndefined();
  expect(click(dotOf(copy)).stopped).toBe(true);
  expect(rows(copy)).toEqual(MINE);
  expect(shown()).toEqual([]);
  expect(texts(find(copy.render(), "project-p1"))).toEqual(["SH", "shop", "2", "1"]);
  expect(dotOf(copy).calls.bg).toEqual(["selected"]);
  expect(dotOf(copy).calls.tooltip).toEqual(["Show all tickets"]);
  click(dotOf(copy));
  expect(rows(copy)).toEqual(ALL);
  expect(dotOf(copy).calls.bg).toBeUndefined();
});

test("M switches the dot of the project the keys are on, also from one of its tickets", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  const press = (k: string) => key(copy.render(), k);
  press("m"); // no row yet
  press("down"); // p2, which has no dot
  press("m");
  expect(rows(copy)).toEqual(ALL);
  press("down"); // p1
  press("m");
  expect(rows(copy)).toEqual(MINE);
  press("down"); // only through the rows shown
  expect(env.shared["bakers.selected"]).toBe("SHOP-2");
  press("m");
  expect(rows(copy)).toEqual(ALL);
});

test("the open ticket stays open while the dot hides it, and the keys go on from its project", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  click(find(copy.render(), "row-SHOP-1"));
  env.calls.length = 0;
  key(copy.render(), "m");
  expect(rows(copy)).toEqual(MINE);
  expect(env.shared["bakers.selected"]).toBe("SHOP-1");
  expect(runs()).toEqual([]);
  key(copy.render(), "down");
  expect(env.shared["bakers.selected"]).toBe("SHOP-2");
});

test("folded, the project keeps its dot on; Clear all leaves it alone; nothing of it asks the server", async () => {
  const copy = await tree();
  env.calls.length = 0;
  click(dotOf(copy));
  click(find(copy.render(), "fold-p1"));
  click(find(copy.render(), "fold-p1"));
  share("bakers.filter", DEFAULT);
  await flush();
  expect(rows(copy)).toEqual(MINE);
  expect(find(copy.render(), "tree-active")).toBeUndefined(); // it is no filter of the list
  expect(fetched()).toEqual([]);
});

test("when my last run in the project ends, all its tickets show again and nothing is on", async () => {
  const copy = await tree();
  click(dotOf(copy));
  expect(rows(copy)).toEqual(MINE);
  served({ tickets: TICKETS.map((t) => ({ ...t, runs: [] })) });
  await store.getStore().refresh();
  await flush();
  expect(rows(copy)).toEqual(ALL);
  expect(dotOf(copy)).toBeUndefined();
});

test("a new ticket stands on top after a signal, without a full read", async () => {
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = await tree();
  const fresh = {
    id: "u8",
    identifier: "SHOP-8",
    title: "New",
    state: "qualification",
    project: "p1",
    created: new Date(NOW + 60_000).toISOString(),
  };
  served({ tickets: [...TICKETS, fresh] });
  env.calls.length = 0;
  await store.getStore().readChanges({ tickets: ["u8"] });
  await flush();
  expect(rows(copy)).toEqual(["p2", "p1", "SHOP-8", "SHOP-1", "SHOP-2"]);
});

test("the row's title, which a narrow column cuts, is whole in a tooltip; the rest of the row keeps its size", async () => {
  env.shared["bakers.pins"] = ["p1"];
  env.shared["bakers.pinnedOnly"] = true;
  env.shared["bakers.filter"] = { ...DEFAULT, type: "bug" };
  const copy = await tree();
  const named = () => find(copy.render(), "tree-projects-title");
  expect(named().calls.tooltip).toEqual(["Pinned projects"]);
  expect(named().nodes[0].calls.truncate).toBeDefined();
  expect(texts(named())).toEqual(["Pinned projects", "1"]);
  for (const id of ["tree-active", "tree-pinned"])
    expect(find(copy.render(), id).calls.flex_none).toBeDefined();
  click(find(copy.render(), "tree-pinned"));
  expect(named().calls.tooltip).toEqual(["Projects"]);
});

test("M under Other hides a ticket without a run of mine and brings it back", async () => {
  env.shared["bakers.unfolded"] = ["other"];
  const at = (n: number) => new Date(NOW - n).toISOString();
  const copy = await tree({
    tickets: [
      { ...TICKETS[0], project: "gone", created: at(0) },
      { ...TICKETS[1], project: "gone", created: at(1000) },
    ],
  });
  expect(rows(copy)).toEqual(["other", "SHOP-1", "SHOP-2"]);
  click(find(copy.render(), "row-SHOP-1"));
  key(copy.render(), "m");
  expect(rows(copy)).toEqual(["other", "SHOP-2"]);
  key(copy.render(), "m");
  expect(rows(copy)).toEqual(["other", "SHOP-1", "SHOP-2"]);
});
