# Ticket inspector: no Reviews, one property per line — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Ticket panel's inspector loses its Reviews group and shows each property on its own full-width line.

**Architecture:** `ticket/placement.js` stays the one declaration of what the panel shows. It loses `Reviews` and the two regions that only served the old layout (`reviews`, `property-rows`); `view/inspector.js` draws Properties from the flat `properties` region. The differences from the web page become named deviations in the README, which `placement.test.ts` enforces.

**Tech Stack:** JavaScript with JSDoc types, gpui-kit elements, Bun 1.4.4 tests, Biome, TypeScript check.

**Spec:** the *Design* section below; ticket HERDRAPP-65, qualification handoff version 1 (AC1 to AC6).

## Design

**Why:** the sidebar should show only what its reader uses, and each value should be easy to read and pick. Two fields sharing a 320-pixel column cut both short.

- **Reviews (AC1, AC5):** the group goes, also when there are review comments. The Review document tab, the review entries in Comments and the Reviewers field stay.
- **Properties (AC2, AC3):** nine fields in today's order: Assignee, Reviewers, Type, Priority, Labels, Runner, Recipe, Estimate, Spent. Each keeps its label above its value and takes the full width, 10 px apart as the lines are today. Pickers, inline edit, notes and closed-ticket reasons do not change.
- **Every width (AC4):** the column beside the canvas and the stack below it use the same renderers, so there is one layout and no width condition.
- **Docs (AC6):** the README describes the new inspector and names six new deviations.

Decisions:

- `property-rows` is removed from the panel's placement, not rewritten to one field per row: that would repeat `properties` and need thirteen README lines instead of four.
- `tests/fixtures/web-placement.ts` does not change: it is a copy of the web page.
- The presenter's `reviews` value is removed with the group; nothing else reads it.
- The label stays above the value: the criteria ask for a full-width line, and this keeps every field's drawing as it is.

Non-goals: the web page, the Edit... dialog, the New ticket form, the pickers, the other inspector groups, removing the Runner field (HERDRAPP-64).

## Global Constraints

- No new dependency; Bun `1.4.4`.
- Element ids `group-properties`, `properties`, `prop-<field>`, `value-<field>` and `note-<field>` keep their names.
- `INSPECTOR_WIDTH` 320 and `INSPECTOR_BESIDE_MIN` 760 do not change.
- `bun run check` exits 0.

## Review Focus

- A ticket with several review comments: no Reviews group, but the Review tab shows the newest (Task 1).
- The panel resized across 760 pixels: one field per line on both sides (Task 2).
- An inline Estimate edit or a field's note: stays under its own field at full width (Task 2; existing edit tests).
- A closed ticket: read-only rows stay full width and keep their reason (existing test "a done ticket: ...").
- Relations share `field()` with Properties: opened, they still show one field per line (existing Relations tests).

---

### Task 1: Remove the Reviews group

**Files:**
- Modify: `mods/bakers/ticket/placement.js` (`inspector`, `reviews`)
- Modify: `mods/bakers/ticket/view/inspector.js` (`reviews()`, `INSPECTOR.Reviews`, the `entry` import, header comment)
- Modify: `mods/bakers/ticket/presenter/context.js` (`reviews`, header comment)
- Modify: `README.md` (*Terminal deviations*)
- Test: `tests/ticket/view/context.test.ts`, `tests/ticket/view/panel.test.ts`, `tests/ticket/presenter.test.ts`, `tests/__snapshots__/golden.test.ts.snap`

**Interfaces:**
- Produces: `PANEL_PLACEMENT.inspector = ["Properties", "Relations", "Code", "Links", "Status", "Agent and runner"]`; no `PANEL_PLACEMENT.reviews`; no `reviews` in the result of `context()`.

- [ ] **Step 1: Write the failing tests.** In `context.test.ts`, replace the test "Reviews list the review comments folded; ..." with the two below; the second keeps the old test's Code, Links and Status assertions unchanged.

```ts
test("the inspector has no Reviews group; the Review tab and Reviewers stay", async () => {
  const check = async (reviewTab: boolean) => {
    const copy = await panel();
    for (const width of [INSPECTOR_BESIDE_MIN, INSPECTOR_BESIDE_MIN - 1]) {
      const root = sized(copy, width);
      expect(find(root, "group-reviews")).toBeUndefined();
      expect(texts(root)).not.toContain("REVIEWS");
      expect(find(root, "prop-reviewers")).toBeDefined();
      expect(Boolean(find(root, "doc-tab-review"))).toBe(reviewTab);
    }
    return copy;
  };
  await check(false);
  await withDocuments(async () => {
    const copy = await check(true);
    click(find(copy.render(), "doc-tab-review"));
    expect(activeTab(copy.render())).toBe("review");
    expect(markdownOf(find(copy.render(), "doc-body"))).toContain("Details.");
  });
});

test("Code shows branch and base; every link opens; Status says Frozen", ...);
```

In `panel.test.ts`, remove `"group-reviews"` from `want`. In `presenter.test.ts`, delete the test "context: reviews are the review comments, newest last, folded".

- [ ] **Step 2: Run** `bun test tests/ticket/view/context.test.ts`. Expected: FAIL, `group-reviews` is defined.
- [ ] **Step 3: Implement.** Remove `Reviews` from `inspector` and the whole `reviews` region from the placement, the renderer and its import from the view, and `reviews` from the presenter. Keep `comments` imported there: `documents()` uses it. Drop Reviews from both header comments.
- [ ] **Step 4: Update the README.** Remove "Reviews, " from the inspector's description. In the list, put the first line before `inspector:ticket-overview-sidebar` and the second after `reviews:write`:

```markdown
- `inspector:reviews` — the inspector has no Reviews group: a review is read in its document tab and under Comments
- `reviews:list` — the panel lists no reviews of their own; see `inspector:reviews`
```

- [ ] **Step 5: Regenerate the snapshot** with `bun test tests/golden.test.ts --update-snapshots` and read its diff: only the `group-reviews` element may go.
- [ ] **Step 6: Run** `bun test tests/ticket tests/golden.test.ts`. Expected: PASS, `placement.test.ts` included.
- [ ] **Step 7: Commit** `feat(ticket): drop the Reviews group from the inspector`

### Task 2: One property per line

**Files:**
- Modify: `mods/bakers/ticket/view/inspector.js` (`field()`, `properties()`, `lines()`, header comment)
- Modify: `mods/bakers/ticket/placement.js` (`property-rows`, header comment)
- Modify: `README.md` (*Terminal deviations*)
- Test: `tests/ticket/view/inspector.test.ts`, `tests/ticket/view/context.test.ts`, `tests/__snapshots__/golden.test.ts.snap`

**Interfaces:**
- Consumes: `PANEL_PLACEMENT.properties: string[]` (unchanged, nine fields).
- Produces: `#properties` holds the heading, then one `prop-<field>` per field as direct children; no `prop-row-*`, `prop-line-*`, `lines()` or `PANEL_PLACEMENT["property-rows"]`.

- [ ] **Step 1: Write the failing test.** In `inspector.test.ts`, replace the tests "the property rows are drawn from the placement's rows, ..." and "a multi-value property takes a line of its own, ..." with this one. Import `INSPECTOR_BESIDE_MIN` from `view/context.js`, as `context.test.ts` does.

```ts
test("every property takes a line of its own, full width, in the placement's order, at every panel width", async () => {
  const copy = await panel();
  for (const width of [INSPECTOR_BESIDE_MIN, INSPECTOR_BESIDE_MIN - 1]) {
    find(copy.render(), "ticket-panel").calls.on_size_change[0]({ width, height: 800 }, cx());
    const root = copy.render();
    expect(Boolean(find(root, "panel-columns"))).toBe(width === INSPECTOR_BESIDE_MIN);
    const [heading, ...rows] = find(root, "properties").nodes;
    expect(texts(heading)).toEqual(["PROPERTIES"]);
    expect(rows.map((n: any) => n.calls.id?.[0])).toEqual([
      "prop-assignee_user_id",
      "prop-reviewers",
      "prop-ticket_type",
      "prop-priority",
      "prop-labels",
      "prop-conductor_id",
      "prop-recipe",
      "prop-time_estimate",
      "prop-time_logged",
    ]);
    for (const row of rows) {
      expect(row.calls.w_full).toBeTruthy();
      expect(row.calls.flex_1).toBeUndefined();
    }
  }
});
```

In `context.test.ts`, rename "Properties as drawn, in the web's rows; ..." to "Properties as drawn, one per line; ..."; its assertions stay.

- [ ] **Step 2: Run** `bun test tests/ticket/view/inspector.test.ts`. Expected: FAIL, the children are `prop-row-0` to `prop-row-3`.
- [ ] **Step 3: Implement.** `field()` always calls `.w_full()` and no longer `.flex_1()`, which would share the column's height between stacked fields. `properties()` maps `PANEL_PLACEMENT.properties` straight to `drawField`, keeping `gap(10)`. Delete `lines()` and `property-rows`; correct both header comments.
- [ ] **Step 4: Update the README.** "Properties in the web's four rows" becomes "Properties with one field per line". After the `inspector:*` lines add:

```markdown
- `property-rows:assignee-user-id-reviewers` — one property per line: Assignee and Reviewers do not share a row
- `property-rows:ticket-type-priority-labels` — one property per line: Type, Priority and Labels do not share a row
- `property-rows:conductor-id-recipe` — one property per line: Runner and Recipe do not share a row
- `property-rows:time-estimate-time-logged` — one property per line: Estimate and Spent do not share a row
```

- [ ] **Step 5: Regenerate the snapshot** with `bun test tests/golden.test.ts --update-snapshots` and read its diff: only the row and line wrappers go and the fields' width calls change; no text changes.
- [ ] **Step 6: Search for leftovers:** `git grep -nE "prop-(row|line)|property-rows|group-reviews|four rows" -- mods tests README.md docs ':!docs/superpowers'`. Expected: the web fixture's `property-rows`, the README's four deviation lines and the `group-reviews` absence test.
- [ ] **Step 7: Run** `bun run check` (after `bun install --frozen-lockfile`). Expected: exit 0, coverage above the floor.
- [ ] **Step 8: Commit** `feat(ticket): show one property per line in the inspector`
