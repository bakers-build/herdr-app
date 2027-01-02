# Pinned Projects, Active Filters, Framed Fields: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the six parts of HERDRAPP-81 as the boards `1798835991-0017` and the ticket describe them.

**Architecture:** Pins and the filter stay in Herdr's shared state, the dot's switch in module state. The tree's presenter decides which rows there are; views pass them to components. Relations come with the read of an open ticket; a round has it read again when a related ticket moved.

**Tech Stack:** ES-module JavaScript with JSDoc types, Herdr's mod API, Bun tests, Biome, knip. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-02-pinned-projects-filters-fields-design.md`; criteria: ticket comment c615abdf.

## Global Constraints

- Paths are under `mods/bakers/` unless they start with `tests/`, `docs/`, `design/` or `README.md`.
- Sizes come from the board's HTML (`design/redesign/html/`). Padding, gap, radius and text style are names of `ui/theme.js`, never numbers. 11.5 px on a board is `type.label_strong`.
- No markup in a view or presenter; a module's component imports only gpui, `ui/` and its own folder.
- No ticket content in shared state. No request is added for the tree.
- UI words are English, exactly as in the spec.
- Golden snapshots change only where the task names the view; read each diff before `--update-snapshots`.
- New files are listed in `docs/architecture.md` in the same commit. Each task ends with `bun run check` green and one commit.

## Review Focus

- A filter saved by the version before (`{state: "plan"}`) after an update: still filters by Plan (Task 2).
- Esc in Estimate, then the blur that follows: nothing is saved (Task 5).
- Another ticket selected while Estimate is typed in: the text is saved to the ticket it was typed for (Task 5).
- A closed blocker that the list never held, in every round of the 60 s overlap: one read, not one per round (Task 6).
- A search or filter that leaves none of my runs while the dot is on: the dot can still be switched off (Task 3).

---

### Task 1: Pins

AC2, AC3, AC13, AC14, AC15.

**Files:** Create `project/pins.js`, `ticket/components/projects-row.js`, `ui/icons/pin.svg`, `ui/icons/pin-filled.svg`, `tests/project/pins.test.ts`. Modify `ui/theme.js` (`icons.pin`, `icons.pinned`), `project/register.js`, `ticket/presenter/tree.js`, `ticket/view/tree.js`, `ticket/components/project-row.js`, `ticket/view/commands.js`, `ticket/register.js`. Test `tests/ticket/tree-rows.test.ts`, `tests/ticket/view/tree.test.ts`, `tests/project/head.test.ts`.

**Produces:**
- `pins(): string[]`, `isPinned(uuid): boolean`, `setPinned(uuid, on: boolean): void`, `pinnedOnly(): boolean`, `setPinnedOnly(on: boolean): void`
- `treeRows({ ..., pins: string[], pinnedOnly: boolean })` → `{ rows, first, projects: number }`; `ProjectRow.pinned: boolean`
- `projectsRow({ title, count, filters, pinned, onPinned })`; `filters: { text: string, open: boolean, press, at } | null` is filled in Task 2

- [ ] **Step 1: Failing tests.** `pins.test.ts`: `setPinned("p1", true)` twice gives `["p1"]`; unpin gives `[]`; a stored value that is no array reads as `[]`. `tree-rows`: with `pins: ["p1", "gone"], pinnedOnly: true` the rows are only p1 and `projects` is 1; a query ignores `pinnedOnly`; a filter without a match in p1 leaves no row; a pinned project without open tickets is listed with the switch on and not with it off; "Other" is not listed with the switch on and never counted; order stays by name. `tree.test`: title "Projects" / "Pinned projects"; a click on `tree-pinned` switches; tooltips "Show only pinned projects" / "Show all projects"; the note of the spec without a pin. `head.test`: labels are `New ticket, New thread, Pin project, Open on the web` with the separator before the third.
- [ ] **Step 2:** `bun test tests/project tests/ticket/tree-rows.test.ts tests/ticket/view/tree.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `project.action` `pin`: order 2, `separator: true`; `web` gets order 3 and loses its separator. `label` of a `project.action` may now be a function of the uuid; `project/presenter/head.js` and the architecture's table follow. Action `project.pin` `(uuid)` toggles. Command `pinned`, label "Pinned projects only, on or off". SVG paths are those of the board (12 px at a name, 15 px in the 26 px button).
- [ ] **Step 4:** the same tests → PASS; `bun run check`.
- [ ] **Step 5:** commit `feat(tree): pinned projects, and a switch that shows only them`.

### Task 2: Filters that are on

AC4, AC5, AC16.

**Files:** Create `ticket/view/active-filters.js`, `tests/ticket/view/active-filters.test.ts`. Modify `ticket/filter.js`, `ticket/presenter/filter.js`, `ticket/view/filter.js`, `ticket/view/commands.js`, `ticket/view/tree.js`, `ticket/presenter/tree.js`, `ticket/components/tree-head.js`, `ticket/register.js`, `ui/components/menu.js`. Test `tests/ticket/filter.test.ts`, `tests/ticket/view/filter-menu.test.ts`, `tests/e2e/filter.e2e.test.ts`, `tests/e2e/layout.e2e.test.ts` (lines 541 and 707).

**Produces:**
- `Filter.states: string[]` in place of `state`; `toggleState(f, s: string): string[]` (`"open"` → `[]`)
- `activeFilters(f, user, projects): { kind: Kind, label: string, value: string, patch: Partial<Filter> }[]` by label; `patch` removes it
- route `ticket.active-filters` (popup, 260 px); `ticket.filter` takes `props.kind`; `activeFiltersAt(bounds)` shares `bakers.activeFiltersAt`
- a `PopupList` item may have `remove: { label: string, run(cx) }`: an `×` of 24 px at its end, pressed without choosing the row

- [ ] **Step 1: Failing tests.** `filter.test`: shared `{ state: "plan" }` reads as `states: ["plan"]`, `{ state: "open" }` as `[]`; after `setFilter({ mine: true })` the shared value has no `state`; `["working", "review"]` with label `checkout` lets through both states and only that label; `toggleState` of `["closed"]` with `plan` is `["plan"]`, of `["plan"]` with `closed` is `["closed"]`; `counts` of a state is that state's alone, with the other kinds. `active-filters.test`: Label `checkout` and State `working, in review` stand in this order; the tree's button reads "2 filters", with one "1 filter", with none it is not there; `×` of Label leaves State and the popup open; Delete on the last line closes it; "Clear all" gives `DEFAULT_FILTER`; Enter on a line opens `ticket.filter` with that `kind`. `filter-menu`: no Clear row; State stays open after a choice; the button "Filter" has no count and its border is `border`.
- [ ] **Step 2:** `bun test tests/ticket/filter.test.ts tests/ticket/view` → FAIL.
- [ ] **Step 3: Implement.** `listForFilter` and `treeRows` test `states.includes("closed")`. The popup opens 16 px left of and 4 px below its button. Tree key `shift-f`; command `active-filters`, label "Active filters...", which does nothing without a filter.
- [ ] **Step 4:** tests → PASS. Rewrite the two window tests: clear through the new button; the width of "Filter" stays the same. `bun run check`.
- [ ] **Step 5:** commit `feat(tree): the filters that are on stand above the projects, and State takes several`.

### Task 3: Newest first, and the green dot as a filter

A1 to A9.

**Files:** Create `ticket/my-dot.js`, `tests/ticket/my-dot.test.ts`. Modify `ticket/repository.js` (`LIST_FIELDS`), `ticket/model.js`, `ticket/store.js` (`row`), `ticket/presenter/tree.js`, `ticket/view/tree.js`, `ticket/components/project-row.js`. Test `tests/ticket/repository.test.ts:64`, `tests/ticket/tree-rows.test.ts`, `tests/ticket/view/tree.test.ts`.

**Produces:** `onlyMine(): string[]`, `setOnlyMine(project, on: boolean): void` (signals on a difference), `dropEnded(records, user): void`; `treeRows({ ..., onlyMine: string[] })`; `ProjectRow.running: number | null` (null: no dot) and `ProjectRow.mine: boolean`; `projectRow({ ..., onMine: Press })`.

- [ ] **Step 1: Failing tests.** `tree-rows`: states mixed, order by `created` newest first; equal times by number descending; the same in "Other"; a changed `changed` or a run leaves the order; the closed list keeps its order; a ticket with another person's run counts in no `running`; with `onlyMine: ["p1"]` as many tickets as `running`, `open` unchanged, p2 untouched; a query that leaves none of mine gives `running: 0, mine: true`; `first` is never a ticket the dot hides. `my-dot`: `dropEnded` removes a project whose last run of mine ended, and keeps one whose run only a filter hides. `tree.test`: a click on `mine-p1` unfolds, lists mine, opens nothing in the middle; the second lists all; `m` does the same on the cursor's project; Down goes only through the rows shown; the words of the spec as tooltip and accessibility label; the open ticket stays selected while hidden. `repository`: `created` is in the list's one request.
- [ ] **Step 2:** `bun test tests/ticket` → FAIL.
- [ ] **Step 3: Implement.** `Tree.check` calls `dropEnded` once the store has answered. On: `t.selected` behind dot and number.
- [ ] **Step 4:** tests → PASS; `bun run check`.
- [ ] **Step 5:** commit `feat(tree): newest tickets first, and the green dot shows only my active runs`.

### Task 4: Frames in Properties, labels in the header

AC7, AC8, AC9, AC17; AC6 but for Estimate.

**Files:** Modify `ui/components/property.js`, `ticket/presenter/properties.js`, `ticket/view/inspector.js`, `ticket/view/properties.js`, `ticket/fields.js`, `project/view/properties.js`, `ticket/presenter/head.js`, `shell/components/head.js`, `core/side.js` (JSDoc of a fact). Test `tests/ticket/presenter.test.ts`, `tests/ticket/view/properties.test.ts`, `tests/ticket/view/inspector.test.ts`, `tests/ticket/view/field-picker.test.ts`, `tests/ticket/head.test.ts`, `tests/shell/head.test.ts`, `tests/project/overview.test.ts`.

**Produces:**
- `Row.look: "select" | "typed" | "chips" | "plain"` in place of `pick`; empty words "Select", "Set estimate", "None"
- `property(id, label, value, { look, muted, tooltip, onClick, onAdd, addLabel, on, below })`
- `propertyLines(parts): { key: string, press: () => void }[]` in `ticket/view/inspector.js`, what the keyboard goes through
- a head fact may be `{ label, value, cut: true }`

- [ ] **Step 1: Failing tests.** Presenter: the table of the spec, field by field; Runner and Recipe are `plain`; on a closed ticket every look is `plain` with `CLOSED_FIELD_REASON`, but Estimate of a done one. View: a framed row opens `ticket.field-picker` with its `base`; the chips' `+` ("Add label") does for labels; Down, Down, Enter opens Reviewers; the mark goes with another ticket. Picker: `parent_id` with an empty query offers the open epics of the ticket's project and sends no request, with text it searches. Header: `Labels` / `checkout, ready-to-test` after Recipe; no fact without labels; tooltip with all; max width 320.
- [ ] **Step 2:** `bun test tests/ticket tests/shell/head.test.ts tests/project` → FAIL.
- [ ] **Step 3: Implement.** Frame: `row.control` high, `radius.sm`, arrow 13 px at the right, one line, cut, the full text as tooltip. `+`: 22 px, icon 12 px. Chips wrap; one chip is at most as wide as the column and cut with a tooltip.
- [ ] **Step 4:** tests → PASS; `bun run check`.
- [ ] **Step 5:** commit `feat(ticket): a frame marks what can be changed, and the header names the labels`.

### Task 5: Estimate, typed in place

AC6.

**Files:** Create `ticket/estimate.js`, `ticket/view/estimate-field.js`, `tests/ticket/view/estimate-field.test.ts`. Modify `ticket/form/edit.js`, `ticket/presenter/properties.js`, `ticket/fields.js` (`WRITES.time_estimate`), `ticket/view/properties.js`, `ui/components/property.js`. Test `tests/ticket/view/inspector.test.ts:360`.

**Produces:** `parseEstimate(text): number | null`, `estimateText(seconds): string`, `ESTIMATE_HELP: string`; `class EstimateField { input; editing: boolean; follow(ticket: string, seconds: number | null): void; focus(): void; commit(cx, { leaving: boolean }): void; drop(): void }`.

- [ ] **Step 1: Failing tests.** "6h 30m" and Enter calls `bakers_ticket_update` with `time_estimate: 23400`; blur does; Enter then blur sends one call; an unchanged text sends none; an empty text sends 0; "soon" sends none, shows `ESTIMATE_HELP`, and stays after Enter but not after blur; Esc then blur sends none and shows the old value; a refused save shows the server's words and the old value; a server value changed meanwhile shows `CONFLICT`; a signal while typing keeps the text; another ticket selected while typing saves to the first; the letter `x` typed opens no form.
- [ ] **Step 2:** `bun test tests/ticket/view/estimate-field.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `drop` and `commit` set `editing = false` before they give the keyboard back to the view's handle. The save runs in `finishing`.
- [ ] **Step 4:** tests → PASS; `bun run check`.
- [ ] **Step 5:** commit `feat(ticket): the estimate is typed in Properties`.

### Task 6: Relations

AC10, AC18.

**Files:** Modify `ticket/repository.js`, `ticket/model.js` (`blockedBy[].state`), `ticket/store.js`, `ticket/changes.js`, `ticket/placement.js`, `ticket/presenter/properties.js`, `ticket/view/inspector.js`, `ticket/fields.js`, `ui/components/property.js`, `tests/contract/shop.php` (SHOP-41 blocked by SHOP-56 and a done one, blocks SHOP-59), `tests/fixtures/shop.ts`, `README.md` (Terminal deviations). Test `tests/ticket/repository.test.ts`, `tests/ticket/store.test.ts`, `tests/ticket/changes.test.ts`, `tests/ticket/placement.test.ts`, `tests/ticket/view/properties.test.ts`, `tests/contract/api.contract.test.ts`.

**Produces:**
- `Related = { uuid: string, identifier: string | null, title: string | null, state: string | null }`; detail fields `blockedBy: Related[]`, `blocks: Related[]`, `blocksError: string | null`
- `readBlocks(uuid: string): Promise<Related[]>`
- `relationMoved(ticket: TicketDetail, row: Ticket): boolean` in `ticket/changes.js`
- `PANEL_PLACEMENT.relations = ["blocked_by", "blocks"]`

- [ ] **Step 1: Failing tests.** Repository: one search with `blocked_by.id = <uuid>`. Store: `ticket()` calls `readBlocks`, `peek`, `refresh` and `readChanges` do not; its failure leaves the ticket read, `failureOf` null and `blocksError` set. `relationMoved`: true for another state or title, for a row that now names the ticket or no longer does; false for the same row, also a closed one. Store: a round with a blocker that became done reads the open ticket once, the same round again not; a deleted related ticket reads it too. View: lines with identifier, title and state in both directions; a click performs `ticket.open`; done and cancelled are muted; "A ticket you may not see" without a click; "None"; `+` only at Blocked by and only on an open ticket; `blocksError` shown at Blocks. Contract: both directions against the real server.
- [ ] **Step 2:** `bun test tests/ticket` → FAIL.
- [ ] **Step 3: Implement.** With a known uuid `readBlocks` runs beside the ticket's read, else after it. A long title is cut, identifier and state are not. `saveField` keeps its message for `blocked_by` only while `tabShows("ticket", "properties")` is false.
- [ ] **Step 4:** tests → PASS; `bun run check`; `bun run test:contract` where Docker runs.
- [ ] **Step 5:** commit `feat(ticket): what blocks a ticket and what it blocks stand in Properties`.

### Task 7: Docs, window tests, shots

AC1, AC8, AC12, A10.

**Files:** Modify `README.md` (The tree, Keys, Terminal deviations), `docs/architecture.md` (files, shared keys, routes, the tree's rows), `docs/conventions.md` (the field rule of `Tokens`: frame, arrow, none), `design/redesign/README.md` (built), `tests/shots/scenes.ts`, `tests/shots/boards.ts`, `tests/e2e/layout.e2e.test.ts`.

- [ ] **Step 1: Window tests.** By mouse: pin in Actions, switch on, restart the window, both are still there. By keyboard: `shift-f`, Delete. Properties: Down to Estimate, Enter, type, Enter, the server has it. "nothing in the tree's head ... is cut off" also covers `tree-pinned` and the filters' button at 1100 px.
- [ ] **Step 2:** run them selected: `bun run test:e2e layout -t "<name>"`, or in the container of `WORKFLOW.md` → PASS.
- [ ] **Step 3: Scenes.** Pin acme-shop and customer-portal first. `project-runs` with the switch on; `ticket-review` with Label `checkout` and State `working, review` and the popup open; `ticket-testing` with both on, closed; then clear. New without a board: `tree-pinned-none`, `tree-my-runs` (the dot on), `ticket-relations`, `ticket-labels-many` (long names, narrow column). Scenes that count rows with Down, or press a place in the tree, follow the new order and the row above it. `Tokens` is no screen: compare its part "Eingabe und Auswahl" by eye with `ticket-properties`, and say so.
- [ ] **Step 4:** commit, `npm run shots`, open every picture, correct, repeat; then `npm run shots:serve`, `ports_up`. List every difference from a board with its reason.
- [ ] **Step 5:** `bun run check`; commit `docs: pins, active filters, fields and relations, with their shots`; push; CI job `e2e` green.
