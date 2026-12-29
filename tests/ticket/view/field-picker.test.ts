// ticket/view/field-picker as the Labels picker (HERDRAPP-21, 23, 29, 50): focus, catalog, order.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, list as tickets, resetMod } from "../../fixtures/shop";
import {
  cx,
  env,
  fetched,
  find,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  tools,
} from "../../harness";

const writes = () => tools().filter(([t]) => !/_(read|list|search)$/.test(t));
const writeTools = {
  bakers_comment_publish: { id: "c9" },
  bakers_ticket_transition: {},
  bakers_ticket_update: {},
  bakers_run_cancel: {},
  bakers_ticket_create: { identifier: "SHOP-70", state: "qualification" },
};

/** The Labels picker of SHOP-41, which carries Question and checkout. */
const LABELS = {
  view: "ticket.field-picker",
  ticket: "SHOP-41",
  field: "labels",
  base: ["Question", "checkout"],
};

beforeEach(() => {
  reset();
  resetMod();
});

async function open(props: any, extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ ...writeTools, ...extra });
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { overlay: "overlay-7", ...props });
  await flush();
  env.calls.length = 0;
  return copy;
}

test("the label picker focuses its filter on its first layout; Esc closes and adds nothing", async () => {
  const copy = await open(LABELS);
  copy.inner.input.focused = false;
  copy.inner.handle.focused = false;
  find(copy.render(), "picker").calls.on_size_change[0]({ width: 220, height: 80 }, cx());
  expect(copy.inner.input.focused).toBe(true);
  expect(copy.inner.typing).toBe(true);
  copy.inner.input.type("ui");
  key(copy.render(), "escape");
  await flush();
  expect(env.calls.some((c) => c.fn === "closeOverlay")).toBe(true);
  expect(writes()).toEqual([]);
});

// HERDRAPP-29: the first popup after a start or after R: init's and the first layout's claims both
// miss; the late claim gives the filter the keyboard.
test("the label picker's late claim gives the filter the keyboard; Esc closes and adds nothing", async () => {
  const copy = await open(LABELS);
  copy.inner.input.focused = false;
  find(copy.render(), "picker").calls.on_size_change[0]({ width: 220, height: 80 }, cx());
  copy.inner.input.focused = false;
  fireTimers();
  expect(copy.inner.input.focused).toBe(true);
  key(copy.render(), "escape");
  await flush();
  expect(env.calls.some((c) => c.fn === "closeOverlay")).toBe(true);
  expect(writes()).toEqual([]);
});

// HERDRAPP-23: the picker offers the workspace's labels by typed text; HERDRAPP-50: the ticket's
// own are marked and toggle off, and no typed label is made.
const labelsOf = (copy: any) => copy.inner.items().map((i: any) => i.label);

test("the label picker offers the catalog's labels, the ticket's own marked, filtered by the text", async () => {
  const copy = await open(LABELS, {
    jsonapi: { catalog: { labels: ["auto", "idea", "runtime:system"] } },
  });
  // SHOP-41 carries Question and checkout
  expect(labelsOf(copy)).toEqual([
    "No labels",
    "auto",
    "checkout",
    "idea",
    "Question",
    "runtime:system",
  ]);
  copy.inner.input.type("I");
  expect(labelsOf(copy)).toEqual(["idea", "Question", "runtime:system"]);
  copy.inner.items()[0].choose(cx());
  await flush();
  expect(writes()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", labels_add: ["idea"] }]]);
});

test("a label added in the picker re-reads its ticket, so the list and the panel follow", async () => {
  const copy = await open(LABELS, { jsonapi: { catalog: { labels: ["auto"] } } });
  const store: any = await import("../../../mods/bakers/ticket/store.js");
  const before = store.getStore().rev("SHOP-41");
  env.calls.length = 0;
  copy.inner.items()[1].choose(cx());
  await flush();
  expect(writes()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", labels_add: ["auto"] }]]);
  env.calls.length = 0;
  await store.serveRequested(); // as the window task does
  const reads = fetched().filter((u) => u.includes("/bb_ticket/bb_ticket"));
  expect(reads).toHaveLength(1);
  expect(reads[0]).toContain("/bb_ticket/bb_ticket/u41?");
  // the panel reloads when the ticket's content changed (ticket/view/context.js check)
  expect(store.getStore().rev("SHOP-41")).toBeGreaterThan(before);
});

test("without other labels in the workspace the picker offers the ticket's own, to take away", async () => {
  const copy = await open(LABELS);
  expect(labelsOf(copy)).toEqual(["No labels", "checkout", "Question"]);
});

// Review R3: a failed catalog read still lists the ticket's labels, and says why the rest is missing.
test("without a catalog the picker lists the ticket's labels and why the catalog is missing", async () => {
  const copy = await open(LABELS, {
    jsonapi: { projects: [{ id: "p1", name: "acme-shop", key: "ACMESHOP" }] },
  });
  expect(labelsOf(copy)).toEqual([
    "No labels",
    "checkout",
    "Question",
    "Labels could not be loaded: The project's workspace could not be read.",
  ]);
});

// Review R4: the labels sort without regard to case, and a long catalog scrolls.
test("the picker sorts labels without regard to case", async () => {
  const copy = await open(
    { ...LABELS, base: [] },
    { jsonapi: { catalog: { labels: ["idea", "Zeta", "auto", "Beta"] } } },
  );
  expect(labelsOf(copy)).toEqual([
    "No labels",
    "auto",
    "Beta",
    "checkout",
    "idea",
    "Question",
    "Zeta",
  ]);
});

// Developer live check: in Herdr's QuickJS, localeCompare ignores its options (code-point order).
test("the picker sorts without regard to case also where localeCompare ignores its options", async () => {
  const copy = await open(
    { ...LABELS, base: [] },
    { jsonapi: { catalog: { labels: ["idea", "Zeta", "auto", "Beta"] } } },
  );
  const original = String.prototype.localeCompare;
  String.prototype.localeCompare = function (this: string, other: string) {
    return this < other ? -1 : this > other ? 1 : 0;
  };
  try {
    expect(labelsOf(copy)).toEqual([
      "No labels",
      "auto",
      "Beta",
      "checkout",
      "idea",
      "Question",
      "Zeta",
    ]);
  } finally {
    String.prototype.localeCompare = original;
  }
});

test("the picker's rows scroll inside a bounded height", async () => {
  const copy = await open(LABELS, { jsonapi: { catalog: { labels: ["auto"] } } });
  const rows = find(copy.render(), "rows");
  expect(rows.calls.max_h).toBeDefined();
  expect(rows.calls.overflow_y_scroll).toBeDefined();
  // with max_h Herdr's overflow_y_scrollbar wrapper never scrolls (tests/e2e/popup-scroll)
  expect(rows.calls.overflow_y_scrollbar).toBeUndefined();
});

test("without a catalog and without labels on the ticket, the picker shows only why", async () => {
  const bare = tickets.map((t) => ({ ...t, labels: [] }));
  const copy = await open(
    { ...LABELS, base: [] },
    { jsonapi: { tickets: bare, projects: [{ id: "p1", name: "acme-shop", key: "ACMESHOP" }] } },
  );
  expect(labelsOf(copy)).toEqual([
    "No labels",
    "Labels could not be loaded: The project's workspace could not be read.",
  ]);
});

// HERDRAPP-51 review: a ticket outside the chosen projects (goto, the selected one) still gets
// its own workspace's labels; the menus narrow to the chosen projects, the reads do not.
const OUTSIDE = {
  projects: [
    { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
    { id: "p2", name: "api", key: "API", workspace: { id: "w2", name: "beta" } },
  ],
  tickets: [
    ...tickets,
    { id: "u80", identifier: "API-1", title: "Rate", state: "plan", labels: [], project: "p2" },
    { id: "u81", identifier: "API-2", title: "Limit", state: "plan", labels: [], project: "p2" },
  ],
  catalog: { labels: ["acme-only"] },
  foreign: { labels: ["elsewhere"] },
  runners: [
    { id: "c1", label: "studio-mac runner", project: "p1" },
    { id: "c2", label: "api runner", project: "p2" },
  ],
};

/** A picker of API-1 (project p2), with only p1 chosen in the Projects filter. */
const outside = (field: string, base: any = null) => {
  env.shared["bakers.projects"] = ["p1"];
  return open(
    { view: "ticket.field-picker", ticket: "API-1", field, base },
    {
      jsonapi: OUTSIDE,
      bakers_project_read: { uuid: "p2", teams: ["tm2"] },
      bakers_team_members: {
        members: [{ uuid: "usr-b", name: "bo", full_name: "Bo" }],
        next_offset: null,
      },
    },
  );
};

test("a ticket in a workspace outside the chosen projects offers its own workspace's labels", async () => {
  expect(labelsOf(await outside("labels", []))).toEqual(["No labels", "elsewhere"]);
});

// HERDRAPP-51 review F1: Runner, people and Parent ask for the ticket's own project.
test("a ticket outside the chosen projects offers its own project's runners, people and tickets", async () => {
  expect(labelsOf(await outside("conductor_id"))).toEqual(["api runner"]);
  for (const field of ["assignee_user_id", "reviewers"]) {
    const copy = await outside(field, field === "reviewers" ? [] : null);
    expect(labelsOf(copy)).toContain("Bo");
    // read again: open() cleared the first read's calls
    copy.inner.load(cx());
    await flush();
    expect(tools()).toContainEqual(["bakers_project_read", { project: "p2" }]);
  }
  expect(labelsOf(await outside("parent_id"))).toEqual(["No parent", "API-2 · Limit"]);
});

// HERDRAPP-56: after wheeling away, the search brings the selected row back into view.
test("typing in the search and submitting it each scroll to the selected row", async () => {
  const copy = await open(LABELS, { jsonapi: { catalog: { labels: ["auto", "idea"] } } });
  const shown: number[] = [];
  copy.inner.scroll.scroll_to_item = (i: number) => shown.push(i);
  copy.inner.at = 2;
  copy.inner.input.type("i");
  expect(shown).toEqual([0]);
  copy.inner.at = 1;
  copy.inner.input.submit();
  expect(shown).toEqual([0, 1]);
});
