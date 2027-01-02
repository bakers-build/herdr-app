# Views Without Markup: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Views, presenters, `register.js` and `main.js` hold no markup; all drawing is in `ui/components/` and a new `<module>/components/`, and nothing looks or behaves differently.

**Architecture:** Golden element trees of every route are pinned first. Then the modules are rebuilt one by one, one commit each: markup moves into components that take ready data and callbacks, state stays in the view. At the end the architecture test forbids markup outside components.

**Tech Stack:** Plain ES-module JavaScript with JSDoc types, Herdr's mod API, Bun tests, Biome, knip. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-02-views-without-markup-design.md`; criteria AC1 to AC11 in the ticket's qualification.

## Global Constraints

- Paths are under `mods/bakers/` unless they start with `tests/`, `docs/` or `README.md`.
- `tests/__snapshots__/golden.test.ts.snap` and, after Task 1, `golden-views.test.ts.snap` never change. Never run with `--update-snapshots`.
- No expectation of an existing test changes. Only the two that read source text (`tests/ui/boards.test.ts`, `PATCHES` in the layout window test) follow a moved file, in path, text and variable names; they prove the same.
- A view chains nothing on a component's result; what varies is a named option. No free `style` option, no component that only renames `div` or `h_flex`.
- A module's component imports gpui, `ui/` and its own folder only; no `herdr`, no `core/`, no presenter. Framework files name no module, not even in comments.
- Every component made is used in the same commit (knip), and an element keeps its id, its children's order and its calls.
- Each task ends with `bun run check` green and one commit.

## Review Focus

- A handler lost in the move, such as `cx.stop_propagation()` on a fold arrow or a tab's ×: the row below would open too (Tasks 2, 6).
- A callback that holds data of an earlier render: a click must act on what the view has now, as the palette's `choose` and the runner's old answer do (Tasks 4, 8).
- An empty or missing value (no dot, no title, no runner, no count): no empty element and no word "null" (Tasks 2 to 8).
- The narrow sidebar: the tree is one button, the active runs are an empty block (Task 6).
- The window buttons on Windows, macOS and without a window: the right icon or sign, or none (Task 2).

---

### Task 1: Pin every route

AC5, AC6. No file of the mod changes.

**Files:**
- Create: `tests/golden-views.test.ts` and its snapshot, with the fixtures the routes' own tests use; `tests/e2e/patches.ts` (`PATCHES`, moved out of `layout.e2e.test.ts`, which imports it); `tests/e2e-patches.test.ts`
- Modify: `tests/golden.ts` (new `serialiseAll(root)`; `serialise` stays), `tests/harness.ts` (`env.window`, default as now, may be null; `reset` restores it)

`serialiseAll` is `serialise`, but `hover`'s function runs on a fresh element and is written as the calls it made.

- [ ] **Step 1: Write one golden per state**, `expect(serialiseAll(view.render(cx()))).toMatchSnapshot()`, with `Date.now` held as in `tests/golden.test.ts`:

| Route | States |
|---|---|
| `project.context` | full with epics (with and without dot and progress) and figures; failed read; none selected |
| `project.properties` | environments with and without address; none; failed |
| `runner.spaces` | with controls: online, offline, unfolded, stop asked, failed; without controls; empty |
| `shell.head`, `shell.left`, `shell.side`, `shell.side-body` | project, ticket with state, facts and links; Herdr's tabs in front |
| `shell.tabs` | objects with preview; window buttons for `windows` (also maximized) and `linux`; no window |
| `thread.main`, `thread.list`, `thread.bar` | each state `render` tells apart |
| `ticket.tree` | narrow; search focused; filter on; failure; empty; more pages; cursor on a project and on a ticket |
| `ticket.active-runs` | rows with `needs`, with `reason`, selected; none; failure; narrow |
| `ticket.context` | each tab of `TEXT`; comment without its text; failure |
| `ticket.runs`, `ticket.comments`, `ticket.properties`, `ticket.comment`, `ticket.run`, `ticket.run-bar`, `ticket.project-runs`, `ticket.status` | filled, empty, unfolded or with a note |
| `ticket.actions` | each of the five pages; a row off, current, with keys, hot |
| `ticket.filter`, `ticket.field-picker` | both steps; with search; with a note |
| unknown route | `main.js` without a view |

- [ ] **Step 2: Run twice** `bun test tests/golden-views.test.ts`. Expected: written, then PASS with nothing written.
- [ ] **Step 3: Prove it bites.** In `shell/view/tabs.js` remove `.tooltip(o.label)`, run: FAIL; change a hover's `t.hover` to `t.selected`, run: FAIL. Restore both: PASS.
- [ ] **Step 4: Guard the patches.** `tests/e2e-patches.test.ts`: each text of `PATCHES` occurs exactly once in its file. So `bun run check` shows a broken patch in the task that broke it. Run: PASS.
- [ ] **Step 5: Commit** `test(ui): pin the element tree of every route`.

### Task 2: The shell

AC1, AC10, AC11.

**Files:**
- Create: `ui/components/panel.js`, `shell/components/{tabs,head,status}.js`. Test: `tests/shell/tab-components.test.ts`
- Modify: `shell/view/{tabs,head,side,left,status}.js`, `ui/components/tab-strip.js`, `tests/ui/fixed-values.test.ts` (its option rule also covers `components/`), `tests/architecture.test.ts` (*module logic draws nothing*: a file in `components/` may draw, and only `view/` and `components/` may import one), `tests/e2e/patches.ts`

**Interfaces (produces):**
- `blank()`: an empty surface. Further parts of `panel.js` come with their first user (Tasks 3, 5, 6).
- `tabStrip(id, part, tabs, { focus?, onKey? })`.
- `shell/components/tabs.js`: `objectTab(o)`, `terminalTab(o)`, `panelButton(o)`, `barButton(id, label, onClick)`, `windowButtons({ platform, maximized, run })`, `tabBar({ lights, scroll, tabs, buttons, onResize, onRelease, onWheel })`.
- `shell/components/head.js`: `headBar(head, { actions, onParent, onState, links })`; `links` are `{ label, open }[]`, which the view filtered with `canOpen`; `head` null gives the empty bar. `shell/components/status.js`: `statusBar({ items, onResize })`.

- [ ] **Step 1: Write the failing tests:** `windowButtons` shows `win-restore` when maximized, `win-max` when not, the signs `−` and `□` on Linux; `terminalTab` shows the decorator's dot and then not the status dot, the spinner only while `working`; a press on an `objectTab`'s × stops propagation and calls `onClose`, not `onOpen`.
- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Build the components and the shell views on them.** `syncPanel`, the drag (`pressed`), scrolling and `decorations` stay in the view.
- [ ] **Step 4: Run** `bun test tests/golden.test.ts tests/golden-views.test.ts tests/shell tests/ui`, then `bun run check`. Expected: PASS, no snapshot written.
- [ ] **Step 5: Commit** `refactor(shell): the frame's views draw with components`.

### Task 3: Project, and the shared row

AC4, AC7.

**Files:**
- Create: `ui/components/entry-row.js`, `project/components/{figures,epics,environments,description}.js`. Test: `tests/ui/entry-row.test.ts`, `tests/ui/panel.test.ts`
- Modify: `project/view/*.js`, `ui/components/{panel,text,state}.js`, `tests/e2e/patches.ts`

**Interfaces (produces):**
- `panel(id, { focus?, onKey?, ground?: "surface" | "chrome", framed?, inset?, children })`: the full-size block, body style. `focus`: a handle it tracks and focuses on a left press. `framed`: round as its overlay. `inset`: the narrow tree's padding. Without `focus` it has no handler.
- `entryRow(id, { form: "indented" | "wide" | "single", name, title, dot?, on?, press, tooltip?, notes?: { text, tone }[], after?: any[] })`, as the spec's table. Only `wide` is built here; Task 6 adds the other two.
- `scrolled(id, items, form?: "text" | "list" | "sections")` in `panel.js`, ids `<id>-scroll` and `<id>-content`. Padding and gap: text `stack`/`stack`, list `inline`/`inline_xs`, sections `py(group)`/`part`.
- `text.js`: `title(text)`, `muted(text)` (muted color only, the style around it stays), `fact(text)` (muted, in the label style, on one line). `description({ text, none })`. `state.js`: `failureView(failure, onRetry, { id?, inset? })`.
- `figures({ period, onPeriod, tiles, failure })`, `epics({ rows, failure })` with rows of `{ id, title, dot, part, progress, open }`, `environments({ rows, none, failure })` with rows of `{ uuid, line, url, open }`, `open` null when the address cannot open. `failure` is an element the view made with `failureView`, or null.

- [ ] **Step 1: Write the failing tests:** `panel` with `focus` focuses on a press and hands `onKey` the event, without it records neither `track_focus` nor `on_key_down`; the `wide` row has identifier, dot, title in this order and `after` last; without `dot` there is no dot; a click calls `press` once.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Build.** `projectFailure` and `retry` stay in `project/view/fact.js`.
- [ ] **Step 4: Run** the goldens, `tests/project`, `tests/ui`, then `bun run check`. Expected: PASS, no snapshot written.
- [ ] **Step 5: Commit** `refactor(project): the project's views draw with components`.

### Task 4: Runner

**Files:** Create `runner/components/{runner,spaces}.js`. Modify `runner/view/{project,spaces}.js`, `ui/components/text.js`, `tests/ui/boards.test.ts` (path), `tests/e2e/patches.ts`.

**Interfaces (produces):**
- `text.js`: `note(text, tone = "muted", { id? })`, the small line in a theme tone.
- `runnerCard({ uuid, label, online, status, open, onFold, onButton, lines, question, settings })`; `question` is null or `{ text, ready, onStop, onKeep }`; `settings` are elements of `Fields.draw`.
- `spaceRow({ runner, label, head, owner, machine, folder, there, reason, onShow })`, `runnerName({ label, online })`, `spacesDialog({ title, focus, onKey, onClose, body })`, `spacesBody({ failed, rows })`; without rows the view gives `muted(text)` as the body. `label` names the row in the window test's patch.

- [ ] **Step 1: Build.** `ProjectRunners` keeps `open`, `ask`, `fields`, `settle`, `askStop`, `confirm`. Every callback reads `this.ask` when it is called.
- [ ] **Step 2: Run** the goldens, `tests/runner`, `tests/ui`, then `bun run check`. Expected: PASS, no snapshot written.
- [ ] **Step 3: Commit** `refactor(runner): the modal Spaces draws with components`.

### Task 5: Thread, and `main.js`

**Files:** Modify `thread/view/{main,threads}.js`, `main.js`, `ui/components/{panel,related,state}.js`.

**Interfaces (produces):** `centered(id, children)` in `panel.js`; `relatedPage(list, { scrolls?, focus?, onKey? })`; `unknownView()` in `state.js`, which draws `bakers: unknown view`. Plain muted lines are `muted` from Task 3. `main.js` keeps only `View` from `gpui-kit`.

- [ ] **Step 1: Build, then run** the goldens, `tests/thread`, `tests/main.test.ts`, `tests/ui/related.test.ts`, then `bun run check`. Expected: PASS, no snapshot written.
- [ ] **Step 2: Commit** `refactor(thread): the conversation's views draw with components`.

### Task 6: The sidebar

AC4, AC10.

**Files:**
- Create: `ticket/components/{project-row,tree-head}.js`. Delete: `ticket/view/tree-rows.js`
- Modify: `ticket/view/{tree,active-runs,filter,field-picker}.js`, `ui/components/{entry-row,panel,menu,text}.js`, `tests/ui/entry-row.test.ts`, `tests/ui/boards.test.ts`, `tests/e2e/patches.ts`

**Interfaces (produces):**
- `entryRow` forms `indented` and `single`; `pressRow(id, { on, press })`, the base it shares with `projectRow`.
- `projectRow({ uuid, name, tooltip, initials, badge, unfolded, first, on, press, onFold, onHover, onCreate })`; `onCreate` null: no +. The view calls `presenter/tile.js`.
- `treeHead({ input, searching, keys, onPress, filters, onFilter, onFilterAt })`; `keys` is `{ context: string | null, actions: [string, handler][] }`, so `FOLDING`, `FOLD`, `UNFOLD` and `bind_keys` stay in the view. `widenButton(onClick)`.
- `scrollList(id, scroll, children)` in `panel.js`; `emptyNote(text, { tall? })` and `countedTitle(id, text, n)` in `text.js`.
- `menu.js`: `searchBox(input)`, `menuBack(label, onBack, below)`; `PopupList.top()` and `bottom()` take no argument.

- [ ] **Step 1: Add to `tests/ui/entry-row.test.ts`:** `indented` puts the dot after the identifier, `single` before it; `notes` stand below in their tone; `on` marks it selected. Run. Expected: FAIL.
- [ ] **Step 2: Build.** `ticketDot(r)` is called by the view. A press on the arrow or the + stops propagation inside the component.
- [ ] **Step 3: Run** the goldens, `tests/ticket`, `tests/ui`, then `bun run check`. Expected: PASS, no snapshot written.
- [ ] **Step 4: Commit** `refactor(ticket): the sidebar draws with components`.

### Task 7: The open ticket

**Files:** Create `ticket/components/{text,testing,runs,run-header,comment}.js`. Modify `ticket/view/{canvas,comment,comments,context,follower,inspector,run,runs,status,testing}.js`, `ui/components/{text,property}.js`, `tests/ui/boards.test.ts`, `tests/e2e/patches.ts`.

**Interfaces (produces):**
- `ui/components/text.js`: `hint(text)` (a padded muted line, also for `related.js`), `oneLine(text)`; `plainMono(text, { muted? })`.
- `ticket/components/text.js`: `zone(id, children, { title?, loose? })`, `byline(texts)`, `unread(onRead)`. `testing.js`: `testingZone({ steps, instruction, empty, links })`, links as `{ title, open }`.
- `runs.js`: `runEntry({ key, meta, title, facts, open, onToggle })`, `runList(rows)`. `run-header.js`: `runHeader({ tabs, address, machine, onExecute, onLarge })`, tabs as `{ id, label, on, choose, close? }`, a null callback without its button. `comment.js`: `commentDialog({ meta, onClose, body })`, with a frame of its own (`.bg(t.surface)`, then `.rounded(radius.sm)`), which `boards.test.ts` reads.
- `Follower.frame(id, children)` returns the finished `panel`; `context.js` and `Follower.tab` pass children instead of chaining `.child`. `scrolled` moves out of `follower.js`.

- [ ] **Step 1: Build, then run** the goldens, `tests/ticket`, `tests/ui`, then `bun run check`. Expected: PASS, no snapshot written.
- [ ] **Step 2: Commit** `refactor(ticket): the open ticket draws with components`.

### Task 8: The palette

**Files:** Create `ticket/components/palette.js`; test `tests/ticket/palette-components.test.ts`. Modify `ticket/view/actions.js`.

**Interfaces (produces):** `paletteRow({ key, label, hot, usable, ticket, reason, note, current, keys, onChoose })`, `paletteTarget({ back, id, page, title, state })`, `palette({ focus, keys, target, input, sections, notes, onLayout, onPress, onPressOut, onKey })` with sections of `{ title, rows }`.

- [ ] **Step 1: Write the failing test:** a row that is not `usable` has no click and shows its reason; a current one says `current`; a ticket row shows identifier, title and state, and no keys. Run. Expected: FAIL.
- [ ] **Step 2: Build.** `onFrame`, `pressedPast`, the stack and `choose` stay in the view.
- [ ] **Step 3: Run** the goldens, `tests/ticket`, then `bun run check`. Expected: PASS, no snapshot written.
- [ ] **Step 4: Commit** `refactor(ticket): the palette draws with components`.

### Task 9: The rule, the docs, the proof

AC1 to AC3, AC5, AC8, AC9.

**Files:** Create `tests/markup.ts`. Modify `tests/architecture.test.ts`, `docs/architecture.md`, `docs/design-tokens.md` (*Names in the views*), `README.md` (only where it describes this).

**Interfaces (produces):** `markupIn(src: string): string[]`, `componentBreaks(file: string, src: string): string[]`, `looksIn(src: string): string[]` (for presenters), as the spec's *The rule as a test*.

- [ ] **Step 1: Write the tests.** One sample per rule must be found: `import { div } from "gpui-kit"`, `import { Input } from "gpui-base"`, an import of `../../ui/theme.js`, `loading("x").px(4)`, `button("a", "b", f).child(x)`, `panel("a", {}).track_focus(h)`; for a component `../store.js`, `../repository.js`, `../commands.js`, `../view/tree.js`, `../presenter/dot.js`, `"herdr"`; for a presenter `"#ff0000"`, `"rgb(1, 2, 3)"`, `"x.svg"`, `{ icon: "x" }`, `{ size: 12 }`. Not found: `InputState` and `ScrollHandle`, `rows.map(f)`, `this.input.focus()`, `this.open(r)`, `this.top()`, markup in a comment, a JSDoc type of `../store.js`. Then the whole tree: `[]` each.
- [ ] **Step 2: Run** `bun test tests/architecture.test.ts`. Expected: PASS. A finding is repaired in the view, not excepted.
- [ ] **Step 3: Docs.** In `docs/architecture.md` the folder list, *How a screen comes about*, *The rules* (new: a view holds no markup; what a component may import; a presenter names no look) and *Tests*, and a section *Adding a component*: where it goes (names an entity: the module; else `ui/components/`; needed by two modules: `ui/components/` without the entity), ready data and callbacks, named options, a test where it decides something.
- [ ] **Step 4: Commit** `test(architecture): views and presenters hold no markup`.
- [ ] **Step 5: Merge the target** with `forge_update_branch`; HERDRAPP-85 may have changed the tab Run. Build what it brings in on components, then `bun run check`.
- [ ] **Step 6: Window tests**, selected: `layout`, `filter`, `popup-scroll`, `thread-modal` as in `WORKFLOW.md`. Expected: PASS.
- [ ] **Step 7: Shots.** `npm run shots`, open every picture, list each difference with its reason. Expected: none but ages, the text cursor and the pulse. Then `npm run shots:serve` and `ports_up` with `shots`.
- [ ] **Step 8: Push**, PR into `next`; `e2e` and the other checks green on the commit handed over.
