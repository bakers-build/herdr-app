# Architecture of the bakers mod

`mods/bakers` is one Herdr mod. Herdr places it in several blocks, tabs and overlays, and
gives each copy a **route name** in `props().view`. The router (`main.js`) runs that route's
**view**. Views belong to **modules** (ticket, runner, machine, project, thread, shell). The modules build
on a small **framework**: logic (core, form, list) and drawing (ui). The structure follows Drupal: a
module brings its entity's model, its lists (Views), its view modes, its forms, its
operations, its views and its routes, and registers them in the framework's registry.

## The rule

**Bottom-up: the generic part never knows a domain module.** The generic part is `core/`,
`form/`, `list/`, `ui/` and the `shell` frame with its regions. The domain modules are
`ticket/`, `runner/`, `machine/`, `project/`, `thread/` and any later one. Dependencies point only from a domain module to the
generic part. The generic part offers extension points, and the modules register into them, as
Drupal modules fill plugin types, hooks and theme regions.

`tests/architecture.test.ts` keeps the rule: the framework names no module (not even in
strings or comments), and the shell imports none.

```
mods/bakers/
  main.js                       router: props().view → route (registry) → view;
                                registerAll() calls every register()

  core/      framework logic    technique, knows no module
    cli.js                        the bakers CLI: tools (writes), auth token, dropsh, version
    api.js                        reading JSON:API with the CLI's short-lived token (fetch);
                                  bakers dropsh for an older CLI; a new token after a 401;
                                  names the CLI's version in X-Bakers-Client when readable
    jsonapi.js                    a JSON:API document as plain entities (includes resolved)
    errors.js                     every failure in one kind: offline, api, invalid, denied,
                                  conflict, failed
    router.js                     viewOf(route) and openRoute(route, params, extra): the view
                                  a route names, and a route opened as an overlay;
                                  openTerminal(route, params, terminal): a live terminal in a
                                  modal, under a bar drawn by the route
    registry.js                   the one registry: define(type, id, def), get, all (by order)
    tabs.js                       keyed tabs of registered kinds: by name, preview and pin
    herdr.js                      a terminal's machine, the layout tree (find a node, put a node)
    signal.js                     how a view learns that something it draws changed (see Who loads,
                                  and when)
    actions.js, format.js
  form/      framework logic    form handling, once for every form: state, submit (validate,
                                  conflict warning, steps with partial failures), keys
  list/      framework logic    list engine (like Views): run (filters, derived filters, exposed
                                  filter, sort, group, pager), query (a server list's query),
                                  lookup (findList: a list by key, "id:arg" passes args)
  ui/        framework drawing  generic drawing, knows no entity
    components/                   button, card, chip, dot, pill, text, status-line, pager,
                                  entry, markdown, menu, state
    form/                         drawing forms: inputs, the inline form, the dialog frame,
                                  field (an object's fields edited in place, one at a time)
    register.js                   the routes menu and dialog, the action form.open
    keyboard.js                   the late keyboard claim of popups, dialogs and the palette
    theme.js                      the wireframe's grays mapped onto Herdr's theme tokens, fonts
    icons/                        the mod's SVGs

  ticket/    module
    register.js                   what the module puts in the registry (see below), among it
                                  the routes ticket.list, ticket.context,
                                  ticket.run, ticket.rail, ticket.status,
                                  ticket.actions, ticket.field-picker
    model.js                      the Ticket, Run, Comment shapes (JSDoc) and the mapping from
                                  JSON:API entities
    rules.js                      what a ticket means: closed, its active run, since when,
                                  whose runners its active runs are on, whether it waits for its
                                  runner
    repository.js                 reads (JSON:API): open tickets, their runs, one ticket, activity,
                                  search, runners, a list's server query
    commands.js                   writes (bakers tools): comment, edit, transition,
                                  freeze, cancel run, runner, create, classify, labels
    store.js                      the open tickets of every readable project in memory,
                                  refresh, the read of one ticket, derived facts, the workspace
                                  catalogs
    filter.js                     the Tickets tab's filter (My runs, Mine, State, Label,
                                  Type; shared as bakers.filter) AND the chosen projects
                                  (bakers.projects), applied to the records
    tabs.js                       the selection (bakers.selected): select a ticket into the
                                  panel, the ticket in front, the Tickets tab, leftover tabs
    terminal.js                   a ticket's live run terminal and the run area in the panel
    exec.js                       Execute: a shell beside the run (`hc run --bg`), found again
                                  by its labels, ordered by opened
    needs.js                      whether a ticket needs you, and why: its run terminal says so
    watch.js                      the window task that has a ticket read when a terminal of its
                                  run starts, ends or stops working
    window.js                     the window task that loads the tickets once, keeps the My runs
                                  count and closes leftover ticket tabs; your offline runners with
                                  waiting tickets
    presenter/                    view modes, one ticket → props: full, card, context,
                                  search, counts; field/agent-line; project (a
                                  project's counts and open tickets, for the project module)
    list/                         list definitions: my-runs, open, closed;
                                  index (lookup, empty text)
    form/                         form definitions: comment, edit, confirm (state, freeze,
                                  unfreeze, move, cancel), create, section (a panel section
                                  edited in a popup)
    operations/                   what one can do with a ticket: its actions (one list for the
                                  "..." menu, the keys G and R and the actions palette), the
                                  state menu, the "..." menu; project (Show tickets: the
                                  Tickets tab on one project)
    view/                         list, context (the panel: the selected ticket's work area),
                                  document (its document part and keys), run (the run
                                  area's header), rail, status,
                                  actions (the cmd-K palette, also cmd-shift-O and Move to),
                                  field-picker;
                                  commands (key commands)
  runner/    module             a runner (the server's bb_conductor)
    model.js, repository.js       its shape; runners and their active runs
    commands.js                   the bakers call that starts or stops it, here or on its machine;
                                  autostart (bakers tool), assignment (dropsh update)
    store.js                      runners in memory; the queue of starts and stops, run by the
                                  window task and confirmed by the state read back
    checkout.js                   a project's checkouts Herdr reaches (the folders of your own
                                  runners), the one to use, and why there is none
    operations/space              Open as space: shows the checkout's Herdr space or makes it
    presenter/, view/detail       its status, stop text, cmd-K rows; its detail in the overlay
  machine/   module             a bakers machine
    model.js, repository.js       its shape, who may change it; every machine the user sees
    state.js                      the one answer to "how does Herdr reach it" (connectionOf);
                                  the machines last read
    address.js                    its SSH address as an ssh host, and the host's name
    ssh.js                        the mod's file ~/.ssh/bakers-machines and the one line in the
                                  user's ~/.ssh/config that includes it
    store.js                      which machines Herdr does not have (offer), adding one by a click
    commands.js                   its fields (dropsh update)
    form/include                  asks before the line goes into the ssh config
    presenter/, view/detail       the add button's words; its detail in the overlay
  project/   module             a project
    register.js                   the Projects tab, its rail button, the panel's child, the
                                  Projects popup, the action project.open
    model.js, repository.js       its shape, its detail and its environments (never env_vars);
                                  its web page's address
    state.js                      the readable projects by workspace, the chosen ones
                                  (bakers.projects), the selected one (bakers.project);
                                  openProject shows it in the panel
    detail.js                     the open project's reads, each part with its own failure
    presenter/                    filter, list (rows, search, counts), detail (what an empty
                                  field says)
    view/                         list (the Projects tab), context (the panel), rail, filter
                                  (the Projects popup)
  thread/    module             a thread: an agent conversation in a project, without a ticket
    register.js                   the section Threads of the open project, the modal's bar, the
                                  two forms, the actions, the window task thread.refresh
    model.js, repository.js       its shape, its newest run; a project's threads and the labels a
                                  new one may carry
    commands.js                   create, start, end (bakers tools); why a thread failed
    store.js                      the open project's threads, read while the panel shows it
    rules.js                      the runners one may start a thread on, why one cannot be opened
    terminal.js                   its live terminal, found by the label bakers.thread
    presenter/list                a row: runner, state, buttons, reasons
    form/                         create (New thread), end (asked first)
    operations/thread             opening its terminal in the modal, starting it
    view/bar                      the bar above the terminal: title, runner, Close
  shell/     module             the bakers part of Herdr's frame: register.js (routes
                                  shell.rail, shell.tabs, shell.status, shell.gear,
                                  shell.manage), view/ (the three regions, contributions.js,
                                  which draws what modules contribute, the gear and the
                                  overlay Manage bakers); knows no other module
```

## Registry and extension points

`core/registry.js` is the one place where features register what they contribute, by type and
id:

```js
define(type, id, def)   // adds or replaces; def.order (a number, default 0) sorts all()
get(type, id)           // the definition, or null
all(type)               // [{ ...def, id }] sorted by order, then by first definition
```

A type is any string. The registry knows none of them. The types the mod uses:

| type | id | definition | registered by |
|---|---|---|---|
| `route` | route name (`ticket.list`, `menu`, …) | `{ view, open? }`: the view class and the route's fixed overlay fields | every module, `ui` (`menu`, `dialog`) |
| `list` | list id (`my-runs`, `open`, `closed`) | the list definition | `ticket` |
| `form` | form kind (`create`, `state`, `thread-create`, `machine-include`, …) | `{ build(props) }` | `ticket`, `thread`, `machine` |
| `action` | action name (`ticket.refresh`, `form.open`, …) | `{ run(...args) }` | `ticket`, `runner`, `thread`, `machine`, `ui` |
| `tab` | kind (`ticket`, `project`) | `{ route?, props?(key), match?, home? }`: a keyed tab of the kind, or only a home tab (`project`); `match` reads the key (group 1) and the rest of the name (group 2), must accept `<key> <word>` (the key alone is tried as `<key> x`), and the kinds must not overlap; `home` is `{ name, route, index }`, and open home tabs stand first, in the order of `index` | `ticket`, `project` |
| `rail.item` | e.g. `ticket` | `{ order, route, bottom? }`; `bottom` puts it at the rail's foot | `ticket`, `project`, `shell` (the gear) |
| `manage.section` | list id (`runners`, `machines`) | `{ order, label, route, rows() → { id, label, note }[], state() → { loaded, error }, request?() }`: a list of the overlay; `route` is its detail view, which has `show(id)`, `typing()`, `escape()` and `render()` | `runner`, `machine` |
| `manage.related` | e.g. `machine-runners`, `project-tickets`, `project-threads`, `project-runners`, `project-machines` | `{ of, label, list?, rows(id), order?, optional?, state?(id) → { loaded, error }, open?(id), retry?, tool?(id) → { label, action, reason } }`: a list another module adds to the details of the list `of` (`machines`, `runners`, or `projects` for the open project); an `optional` one is not drawn without rows; a row opens with the action `open(id)`, else in the overlay's list `list`; with `state` it says Loading…, None or the failure, whose Retry performs the action `retry`; `tool` is the button in the section's head, and a row may carry `tools` (buttons) and a `reason`; a button with a `reason` is off and says it | `runner`, `ticket`, `thread` |
| `project.action` | e.g. `space` | `{ order, label, of(uuid) → { action, reason } }`: a button in the open project's header, after Show tickets and Open on the web, which performs `action`; with a `reason` (else null) it is off and the reason stands below the buttons | `runner` |
| `project.count` | e.g. `open-tickets`, `active-runs` | `{ order, state() → { loaded, error }, of(uuid), text(n), retry? }`: a number of a project in the Projects tab, in words; `n` is `…` before the first read and `–` when it failed | `ticket` |
| `palette.rows` | e.g. `runner.start`, `machine.include` | `{ rows(query) → { key, label, reason, action }[] }`: rows of the actions palette under Bakers | `runner`, `machine` |
| `header.tool` | none today | `{ order, route }`: a button in the Tickets list header | none |
| `status.item` | e.g. `ticket` | `{ order, route }` | `ticket` |
| `window.task` | `ticket.refresh`, `ticket.requested`, `ticket.run`, `ticket.watch`, `ticket.waiting`, `runner.load`, `runner.requested`, `runner.jobs`, `machine.follow`, `machine.adds`, `thread.refresh` | `{ every?, run(cx) }`: run when the status block starts and then every `every` ms; without `every` only once (`ticket.refresh`, `ticket.requested`) | `ticket`, `runner`, `machine`, `thread` |
| `command` | a key command's name (`goto`, `new`, `tickets`, `panel`, `open`, `actions`, `manage`) | `{ label?, run(arg, ctx) }`: `arg` is the text after the name, `ctx = { width, left }` (the status bar width, the x of its left edge); a command with a `label` is listed in the actions palette, in registry order | `ticket`, `shell` (`manage`) |
| `tabs.decorate` | e.g. `ticket` | `{ decorate(tab, info) → { label?, dot? } \| null }`: `info = { kind, key, rest, home }` (`kind`, `key` and `rest` are null on a plain tab); `dot` is a theme token | `ticket` |
| `tabs.panel` | panel child id (`files`, `changes`, `ticket`, `project`) | `{ order, label, bordered, enabled?() }` | `shell` (Files, Changes), `ticket` (Ticket), `project` (Project, once one is selected) |

**Who reads what.**
- The router (`main.js`) reads `route` through `viewOf`. `core/actions.js` (`perform`) reads `action`;
  `copy` alone is built in, because it needs the chooser's context. `list/lookup.js`
  (`findList`) reads `list`. `ui/form/dialog.js` reads `form`. `core/tabs.js` reads `tab`.
- The shell reads the rest. `shell.rail` and `shell.status` draw `rail.item` and
  `status.item`, in order. Each contribution names a route. `shell/view/contributions.js` finds the view with `viewOf`,
  makes it once from that route, starts it with `init`, draws it with `render` (an element or
  an array of them) and stops it with `close`. A click on the status block runs the first item
  whose view has `click()`.
- `ticket/view/list.js` draws the `header.tool` contributions the same way.
- `project/view/list.js` draws every `project.count` in each row, and `project/view/context.js`
  every `project.action` and every `manage.related` of `projects` (`ui/components/related.js`). So the project module names
  neither tickets nor runners.
- **A later module joins a project** through these: `manage.related` (a list in the open project),
  `project.action` (a button in its header), `project.count` (a number in the Projects tab) and `tabs.panel` (a child of its own in the panel).
- `shell.status` also starts every `window.task` (now, and every `every` ms if it has one) and runs
  the key commands through `command`. One command is its own, `bakers.work`: it takes the work an
  overlay left (see Who loads, and when).
- `shell.tabs` asks every `tabs.decorate` about every tab. The merged result takes the first
  label and the first dot, in registry order. Its panel buttons are the `tabs.panel`
  definitions that are enabled, in order. `syncPanel` gets the ids stored in
  `workspace.panels`, followed by the other enabled panels.

**`register.js`.** Each module, and `ui` for its generic parts, has a `register.js` that
exports `register()`. It defines the module's contributions, among them its routes, one per
line, each with a comment saying where Herdr shows it:

```js
define("route", "ticket.list", { view: List }); // tab "Tickets"
define("route", "ticket.field-picker", { view: FieldPicker, open: { kind: "popup", width: 280 } }); // popup, props.ticket, props.field
```

`view` is the view class (gpui-kit's `View` contract: `init`, `render`, `close`). `open` is
optional and holds the overlay fields the route always has when it is opened as one: `kind`,
`width`, `height`, `modal`, `frame`, `key`, `keep`. There is no `routes.js`.

Nothing registers as a side effect of an import. `main.js` exports
`registerAll()`, which calls `ui`, `project`, `machine`, `runner`, `thread`, `ticket` and `shell` in this order, and calls it
once when it loads, so every copy of the mod has a full registry. The tests call it after a
registry reset.

## Links

`core/router.js` is the one place that opens a bakers overlay:

```js
viewOf(route)                      // the view class, or null for an unknown route
openRoute(route, params = {}, extra = {})
  // → openOverlay({ mod: "bakers", props: { view: route, ...params }, ...def.open, ...extra })
  // returns the overlay id, or null for an unknown route
```

`openTerminal(route, params, terminal)` is the second way: a dialog with a layout of its own, the
route's view as a 40 px bar and the live terminal below it. Its Esc goes to the terminal and a
press beside it does not close it, so the bar must offer Close. Closing it never ends the terminal.

A link is data: `{ route, params }`. `params` join the view's props. `open` (in the route's
definition) holds the fixed fields of the route; `extra` holds the fields computed per call,
such as `at`, and wins over `open`. Herdr's own `menu` mod (the tab context menu) and the
`new-menu` mod keep their own `openOverlay` call.

## The routes

| Route (`props.view`) | View | Herdr shows it as |
|---|---|---|
| `ticket.list` | `ticket/view/list.js` | the tab "Tickets" |
| `ticket.context` | `ticket/view/context.js` | the right panel's child `ticket`: the selected ticket, whole |
| `ticket.run` | `ticket/view/run.js` | the header block `run-header` of the run area `run` in the panel, below `panel-body` (installed hidden; `ticket/terminal.js` adds the terminal) |
| `ticket.actions` | `ticket/view/actions.js` | a window Herdr centres (Esc reaches the mod): takes the keyboard on its first layout, after 600 ms (`ui/keyboard.js`) and on a press inside; a press outside closes it. cmd-K, cmd-shift-O (`page: "tickets"`), Move to (`page: "move"`) |
| `ticket.rail`, `ticket.status` | `ticket/view/…` | what the ticket module contributes to the shell's rail and status |
| `ticket.field-picker` | `ticket/view/field-picker.js` | a popup: the choices of one inspector field, asked of the ticket's own project |
| `project.list` | `project/view/list.js` | the tab "Projects", right after "Tickets" |
| `project.context` | `project/view/context.js` | the right panel's child `project`: the selected project, read only |
| `project.rail` | `project/view/rail.js` | the rail's button Projects (`rail.item`) |
| `project.filter` | `project/view/filter.js` | a popup from the Projects control of the Tickets list's filter bar: every readable project under its workspace (a muted heading); a click or Enter chooses or unchooses a project and keeps it open, All projects clears and closes |
| `thread.bar` | `thread/view/bar.js` | the bar of the modal `openTerminal` opens on a thread's terminal; props `thread` |
| `shell.rail`, `shell.tabs`, `shell.status` | `shell/view/…` | layout blocks (`scripts/layout.js`) |
| `shell.gear` | `shell/view/gear.js` | the rail's button at the foot (`rail.item`) |
| `shell.manage` | `shell/view/manage.js` | the overlay Manage bakers: a window (key `bakers.manage`, 80 %) that a press outside does not close and whose Esc first ends an edit or a pending stop; props `list?`, `id?` |
| `runner.detail`, `machine.detail` | `<module>/view/detail.js` | the right half of `shell.manage` |
| `menu`, `dialog` | `ui/components/menu.js`, `ui/form/dialog.js` | popup menus, form dialogs; each popup and dialog takes the keyboard again on its first layout and once more after 600 ms (`ui/keyboard.js`, unless it closed or was pressed), so Herdr's and the mod's Esc reach it also as the first one after a start or after R; a popup's rows scroll by wheel and follow the keyboard, and a bar shows when some are hidden |

Herdr stores route names in its open tabs and layouts, so a route is never renamed. A route
that goes (the old detail tab's) is removed, never reused: the window task closes the tabs left
with it.

## The panel and the run

The right panel (`panel`, a column) holds the stack `panel-body` (Herdr's Files and Changes and
the children `ticket` and `project`) and below it the run area `run` (a column: `run-header` and the stack
`run-stack`, whose children are the run's terminal `run-terminal` and one `run-x-<address>`
per shell, the address with `/` as `-`), 1:1, so Herdr's divider between them is the drag handle.

- **The selection** (`bakers.selected`) is the one source. `ticket/tabs.js` `selectTicket`
  sets it and shows the panel on `ticket`; the list's Enter, cmd-Enter and double click, Go to
  ticket, a new ticket and the key command `bakers.open:<id>` use it. Arrows only move the selection.
- **The project** (`bakers.project`) is a selection of its own: `project/state.js` `openProject`
  sets it, stamps `bakers.projectAt` (the panel reads it anew) and shows the panel on `project`.
  Opening a ticket from there leaves it alone, and the link `‹ <project>` above the ticket leads
  back. The panel reads only while it is shown. A layout installed before this child existed gets a
  toast to run the installer again.
- **The child asked for last wins.** `showPanel` keeps it in `bakers.panelShown` (`{ child, at }`),
  so a tree written meanwhile, a copy from before, does not bring the other child back.
- **The run follows the selection.** The window task `ticket.run` (every second,
  `ticket/terminal.js` `syncRun`) shows the selected ticket's live run (local `t7` or remote
  `vps/t7`) while the panel is on `ticket`, else hides the run area. It writes the layout tree only
  when the terminal, the shells or the column's place change, otherwise `layout.show`
  or `layout.hide`, and never focuses, ends or relabels a run.
- **Writing the tree.** `core/herdr.js` `setLayout` runs `herdr-app do layout.set <json>` (from
  the `PATH`, else `~/.local/bin`), never `run("layout.set")`: Herdr refuses a host argument
  nested deeper than 16 levels, which its own 0.1.21 layout with a run in the panel is, and tells
  the mod nothing about other refusals. The test harness enforces that limit on every host call.
  One write runs at a time; its answer syncs again, so the last selection wins. An answer that
  never comes (its popup closed) is given up after 3.5 s.
- **The panel opened or hidden during a write.** The written tree is a copy from before the
  command ran. So no tree is written while the panel is hidden, and the run follows once it is
  shown. A panel hidden during a write is hidden again after the answer. For that every place in
  the mod shows and hides the panel with `showPanel` and `hidePanel` (`core/herdr.js`), which
  keep the time of the last hide in `shared("bakers.panelHiddenAt")`.
- **A failed write** shows one toast, *Run area not updated*, with the reason, drops the focus
  request, and hides the area unless it holds the ticket's own agent. It is tried again when
  something else is wanted or on Show agent, never on a timer.
- **Tabs.** `run-header` is a tab bar: the agent's `Run <n>` first (no close), `Shell 1...`
  with a close control, Execute (only with a live run with a known cwd) and Hide. It shows the
  shown terminal's address and machine. `run-stack`'s `active` is the shown tab.
  `shared("bakers.runTab")` is `{[identifier]: tab key}`, the shell's `bakers.opened` label,
  else its address; absent means the agent's tab. The stack's child ids are `run-x-<address>`
  (the address with `/` as `-`), while `bakers.runTab` and the header's element ids
  (`run-tab-<key>`, `run-close-<key>`) use the tab key. `syncRun` writes the tree only when
  the children (or the column's place) change, `layout.show`/`layout.hide` for
  visibility, and `layout.select` when only the active tab changes; a hidden column gets only
  `layout.show`, its `layout.select` follows on a later tick once `layout()` shows it. A column
  without the stack (an older install) is rebuilt once.
- **Execute** (`ticket/exec.js`) starts the machine's own shell with
  `hc run --json --bg --no-parent --cwd <run cwd> [--on <machine>]`, labelled `bakers.exec=<id>` and
  `bakers.opened=<ms>`, and changes no focus; a failure toasts. Shells are found by label,
  ordered by opened. They belong to their ticket, survive ticket switches and leave when they
  end. When the run ends they keep running unseen and come back with the next run; Close or
  their own exit ends them.
- **Width.** The panel keeps its size (70 % of the work area as installed, or the user's drag);
  the run takes the lower half of the panel.
- **Show agent** (G, the buttons) selects the ticket, shows the panel and the run, even after
  Hide, switches the run area back to the agent's tab and focuses the run's terminal once
  `layout()` shows it, or drops the request after 5 s. Hide goes through the same write memo, so a
  Show agent right after it is never taken for a repeat.

## How a screen comes about

The Tickets list, from Herdr to the pixels:

1. **Herdr** shows the tab with `props.view = "ticket.list"`.
2. **`main.js`** looks the route's view up with `viewOf` (the `route` type of the registry) and
   runs `ticket/view/list.js`.
3. **The view** reads the filter (`ticket/filter.js`, shared as `bakers.filter`) and looks up
   the list it needs (My runs, open or closed) with `findList` (`list/lookup.js`), which reads
   the `list` type of the registry.
4. **The data:**
   - A local list takes the store's open tickets (`ticket/store.js`, loaded by
     `ticket/repository.js` through `core/api.js`).
   - A server list (State: Closed) loads its pages through `repository.query`, built from
     its definition by `list/query.js`.
5. **`ticket/filter.js`** narrows the records by the filter bar (My runs, Mine, State, Label,
   Type; My runs: an active run on a runner of the signed-in user, `onMyRunner` in
   `ticket/rules.js`), then **`list/run.js`** applies the definition's filters, derived filters, the exposed
   filter (the filter field), sort, group and pager.
6. **`ticket/presenter/card.js`** turns each record into card props.
7. **`ui/components/card.js`** and `ui/components/pager.js` draw them.
8. **The view** wires Up and Down, Enter, cmd-Enter, N, R and the menus. These go to the
   selection (`ticket/tabs.js`, the panel follows), to forms (`ui/form/dialog.js` with
   `ticket/form/create.js`) and to registered actions.

The panel goes the same way:
- `ticket/view/context.js` follows `bakers.selected` and makes one `TicketDocument`
  (`ticket/view/document.js`) per ticket, which takes what the store has of it. The panel has the
  store read it when needed (`store.ensure` → `repository.readTicket`, one request with
  `include`) and adds its activity.
- It maps the ticket with the view modes `presenter/full.js` (the document) and
  `presenter/context.js` (agent, properties, the sections Description, Acceptance and Summary,
  activity, runs) and draws them. Each section's Edit... opens `form/section.js` in a popup.
- The document holds one inline form, `form/edit.js`. Comments are not written from the panel;
  a question is answered in the run (Show agent, G).
- Its menus and its keys G and R come from `operations/`.

## A list definition

```js
// ticket/list/closed.js
defineList({
  id: "closed",
  label: "Recently closed",
  query: { filters: [{ field: "project_id.id", op: "IN",   // the chosen projects; a value
                       value: (ctx) => ctx.projects?.length ? ctx.projects : undefined },
                     { field: "closed", op: "=", value: true }],  // undefined skips the condition
           sort: "-closed_date" },        // a server list: the server filters, sorts, pages
  load: query,                            // ticket/repository.js
  exposed: { fields: ["id", "title"] },   // the filter field of the screen
  pager: { type: "more", limit: 50 },     // "Show 50 more"
  empty: "No other closed tickets.",
  count: false,
});
```

The other parts a definition may have:
- `filters`: local conditions;
- `derived`: conditions on derived facts, such as whether a ticket is closed;
- `sort` and `group`;
- `args`: through the key (`id:arg`), handed to the definition (label, query, filters); the
  engine supports them, though no current list takes any;
- `exposed`, `empty`, `count`: the filter field, the empty text and whether the list counts.

The open lists filter the store's open tickets locally, because the filter bar, the rail and the
status need their counts anyway. Only closed tickets are loaded page by page from the server.

## A form

A form has three parts, each existing once:

| Part | Where | What |
|---|---|---|
| Definition | `ticket/form/*.js` | fields, texts, buttons; steps, each one command with its `done`/`failed` words |
| Handling | `form/` | values, validation, a conflict warning given once, steps in order, partial failures ("Comment posted; unfreezing failed: …"), keys |
| Drawing | `ui/form/` | fields, the inline form, the dialog frame (a definition with `keys: "inline"` saves on cmd-Enter, Esc cancels, Enter types) |

## Reading and writing

**Reads use JSON:API; writes use `bakers tools`.** The reason for the split: one tool call
does several things atomically, such as creating a label and linking it, where JSON:API needs
several requests that are not committed together. From bakers 1.0 beta on, server entity and
field names are not renamed, so the JSON:API coupling is a stable contract.

**Reads** happen only in `repository.js`. They go to the server's JSON:API with the
developer's own sign-in:
- `bakers auth token` (CLI ≥ 0.10.1-next.11, BAKERS-264) hands out a short-lived token;
- the mod keeps it in memory only;
- with an older CLI the same queries run through `bakers dropsh`.

**Writes** happen only in `commands.js`, through `bakers tools`. Changing state, freezing,
moving or cancelling a run and classifying are operations with workflow rules, not field
updates.

There is one deviation: no bakers tool writes a machine's fields or a runner's assignment, so
their `commands.js` use `bakers dropsh update`. Only the owner may change a
field, and only one the server tells (`whyLocked` in `machine/model.js`). The E2E run writes each
of them on a real server (`tests/e2e/writes.e2e.test.ts`).

A second one: `thread/commands.js` also calls the read `bakers_thread_read`, because only that tool
says why a thread failed; the run's log is closed to other readers.

**Starting and stopping a runner** is a `bakers runner` command in the runner's folder, run on its
machine through Herdr (`exec` with `on`) and the user's login shell. It is offered only when the
machine's `machine_id` was read there, so never on a machine that only has the same name, and the
id is read again right before the command. The exit
code is not trusted: a start succeeded once the runner is online, a stop once the server says
offline.

**Herdr's machines** change only on a click, in `machine/store.js` with `hc machine add <host>`;
nothing is ever removed. The hosts are in the mod's own file `~/.ssh/bakers-machines`
(`machine/ssh.js`), rewritten after a load when its content changed; a failed or empty load leaves it
alone. The address comes from the server and reaches the file only through `parseAddress`. The user's
`~/.ssh/config` gets one line, `Include bakers-machines`, on top (below a `Host` it would belong to that
one), and only from the dialog that shows it; `writeTextFile` refuses when the file changed since it was
read, and a link is not touched. A missing file is made with `umask 077`, since ssh refuses a config
others may write. `offer(uuid)` is the one answer to "is there a button": the ticket and the project's
list *Machines not in Herdr* draw it.

## The rules

`tests/architecture.test.ts` checks, one test each:

1. **The mod is `main.js`, the framework and the modules.** The top level is `core`, `form`,
   `list`, `machine`, `main.js`, `mod.json`, `project`, `runner`, `shell`, `thread`, `ticket`, `ui`.
2. **The framework never imports a module, and its layers point down.** core ← form, list ←
   ui. The logic (core, form, list) never imports ui.
3. **Module logic draws nothing: no gpui, no ui, no views.** Model, rules, repository,
   commands, store, state, presenter, list, form and operations import no gpui, nothing from
   `ui/` and no views. Only `view/` and `register.js` draw or assemble views.
4. **A module uses another module only through its public parts, never its views.** The
   public parts are `model.js`, `state.js`, `store.js`, `presenter/` and `list/`. A view
   reaches another module's view only through route names.
5. **Reads only in `repository.js` (JSON:API), writes only in `commands.js` (bakers tools).**
6. **Every route is named after its module and reaches the router.** Each module's
   `register.js` defines routes with its own prefix (`ticket.`, `runner.`, `machine.`, `project.`, `thread.`, `shell.`), and
   `viewOf` finds a view class for each.
7. **Every route is `menu`, `dialog` or named after a domain module.**
8. **Only `core/router.js` opens a bakers overlay.** No other file calls `openOverlay` with
   `mod: "bakers"`; they call `openRoute`.
9. **No `routes.js` exists.** Routes are defined in `register.js`.
10. **The framework names no module,** not even in strings or comments.
11. **The shell imports no other module.** It draws what they contribute through the registry.
12. **One registry.** No file other than `core/registry.js` exports `define…` or `register…`,
    except each `register.js` (`register`) and `main.js` (`registerAll`). `define(` is called
    only in `register.js`. `list/registry.js` and `form/registry.js` are gone.
13. **There is one mod.**
14. **The mod says runner.** The word "conductor" appears only in names the server owns.
15. **`project/` imports neither `ticket/` nor `runner/`.** What they add to a project comes
    through the registry.

## Errors

`core/errors.js` sorts every failure into one kind, and every layer reacts the same way:

| kind | what the user sees |
|---|---|
| `offline` | "bakers offline" in the status item, the message inline with Retry |
| `api` | the API chip in place of a section the CLI cannot serve |
| `invalid` | the error at the field; the form stays open |
| `denied` | the server's words in the form |
| `conflict` | a warning once; sending again goes ahead |
| `failed` | the CLI's or the server's words, with Retry where it makes sense |

## Where state lives

- **Per window, in memory:** the readable projects (`project/state.js`), the open tickets of
  every readable project, the workspace catalogs and the signed-in user (`ticket/store.js`), the runners and their starts and
  stops (`runner/store.js`), the machines (`machine/state.js`), the open project's detail
  (`project/detail.js`, held by its panel), its threads (`thread/store.js`)
  and the token and the CLI's version (`core/api.js`). All are created on first use, never at module top level
  (Herdr's `AGENTS.md`).
- **Shared between copies (`setShared`):** identifiers, counts, times and flags, and one message
  (`bakers.projects` (the chosen projects' uuids, none = every project; Clear keeps it),
  `bakers.project` and `bakers.projectAt` (the project the Projects tab and the panel are on, and when
  it was last opened), `bakers.panelShown` (the panel's child asked for last, and when),
  `bakers.searchCleared` (when Show tickets last emptied the Tickets search),
  `bakers.projectCounts` (each project's count for the Projects popup), `bakers.filter`,
  `bakers.selected`, `bakers.myRuns` (count and identifiers of My runs, and `updated`,
  the time of the last full read), `bakers.fieldNote` (a saved field's outcome: ticket, field, the message
  shown there and when), `bakers.catalog` (the workspace whose catalog landed last, and when; it redraws the copies),
  `bakers.runHidden`, `bakers.runFocus`,
  `bakers.panelAt`, `bakers.panelHiddenAt`, `bakers.panelTicket` (the
  identifier and state of the ticket the panel shows; the E2E test reads it), `bakers.manageList` (the overlay's last
  list), `bakers.machineIds` (the `machine_id` by Herdr machine name), `bakers.sshNames` (the `bb-` name by
  machine uuid, as in `~/.ssh/bakers-machines`), `bakers.waitingOffline`
  (uuid and label of your offline runners with waiting tickets), `bakers.machineAdds` and
  `bakers.runnersAt` (counters that redraw the copies), and core's `bakers.preview` for keyed tabs). No other ticket content.
- **Per copy:** a view's own state, such as the selection, the page, a form's values and
  the open comment folds.
- **Who loads:** module state is shared by every copy, but a copy's tasks end with it.
  Herdr ends a closed overlay's tasks, so a load started there may never answer. After a choice or a
  change an overlay therefore asks, and a copy that stays reads (Who loads, and when). What an
  overlay itself shows it reads itself (a picker's choices, `store.peek`). The palette and the field
  picker also call `ready()`, which starts the first load of the tickets when no copy has begun it;
  one stranded that way ends at the 30 s deadline.
- **Dialogs never wait for the tickets load:** a dialog is a copy of its own, and a load it
  would share may belong to a copy that is already gone. A form takes what it needs from its
  props, the store's cache, the project list (which the list, the palette and the window task
  load early; New ticket's project choice comes from it) or a read of its one ticket
  (`ticket/form/confirm.js`). Every build is bounded by `FORM_TIMEOUT_MS`
  (`ui/form/dialog.js`): then a form that registers `now(p)` draws itself from what it has, and
  any other shows an error the person can read. Esc closes either.
- **A dialog draws its form in its first frame:** the palette and menus close themselves and
  open a dialog in one call. Live, the one frame Herdr surely draws for such a dialog is the
  first, after `init`; a redraw asked for later from a task or timer (`cx.notify`) did not reach
  it, and the dialog stayed on "..." (HERDRAPP-32). So `init` sets the form: a synchronous build
  at once, an asynchronous one from its `now(p)`, which the build's answer then only refines
  (texts, never fields or inputs). Only a build with no `now(p)` result waits, bounded as above.
- **Who owns retained text state:** an `InputState` or `TextareaState` belongs to the copy
  whose call creates it and is released when that copy closes. A dialog creates its own in its
  `init` (Herdr runs it as the view being set up) or in a timer of its own
  (`ui/form/dialog.js`), never in a continuation that the opener's call may run, so an opener
  that closes (the palette, a menu) cannot release it.
- **Who owns tasks and timers:** a `cx.spawn` or `cx.timer` without `owner` belongs to the view
  whose call is running when it is made (in `init`, the view being set up), and Herdr ends it
  with that view. The test harness follows that rule (`tests/harness.ts`).

## Who loads, and when

The tickets are read because something changed or because the developer pressed Refresh, never on
an interval. The runners, the projects and the threads keep timers of their own (`runner.load`, the
Projects tab, `thread.refresh`).

| Cause | Reads |
|---|---|
| the window starts (`ticket.refresh`, once) | the open tickets, their runs, the workspace catalogs, the signed-in user, the selected ticket |
| Refresh, R, the "..." entry, Retry in the list; R in the Projects tab and in the project panel, Retry in the Projects tab | the same, the user only while unknown; Recently closed starts over |
| a change made in the mod | that ticket (`requestTicket`) |
| a ticket created in the mod | that ticket; everything, as a refresh does, when the answer does not name it |
| a terminal of a ticket's run starts, ends or stops working (`ticket.watch`) | that ticket |
| a ticket selected and not read since the last refresh; Retry in the panel | that ticket |

- **The panel's activity** is kept per ticket with the content it was read for (`store.rev`). It is read
  when none is known, or when a read brought other content since; a known ticket selected again shows
  what is known. A failed activity read is tried again when the ticket is selected again.
- **Reads that are not kept.** `store.peek(id)` reads one ticket and stores nothing: the check for a
  conflict before a field is saved, the forms that edit, and the palette for a ticket it does not
  know. So one save changes the store once, and an overlay that closes strands no read.
- **What the developer opens or types** is read then: a picker's choices, the palette's search, the
  next page of Recently closed.
- **A failure waits.** It shows with Retry, above the rows and in the panel when it is the shown
  ticket's. No timer tries a failed load or Refresh again. The one exception is the read of a ticket
  whose run started or ended: `ticket.watch` reads it again 3 s and 10 s after that event, then never.
  A failed ticket is also read when something else asks for it, such as a change or a new event.
- **Changes made on the web or by others** show when their ticket is read for another reason, otherwise
  after a Refresh.

**The store** (`ticket/store.js`). Every list and ticket read takes a number when it begins, and for
each ticket the one that began last wins. A ticket has one read under way at a time: a change
reported meanwhile causes one more read after it. A read still open after `LOAD_TIMEOUT_MS` (30 s)
ends as an offline failure (`loadExpired`, a clock check on the tick of `ticket.watch`), which
releases who waits for it; its late answer still counts for a ticket no later read has answered. A
refresh that answers after a newer one began is dropped.

**The runs' terminals** (`ticket/watch.js`). Once a second `ticket.watch` compares `terminals()` with
what it last saw. That is local data; a request follows only when a run's terminal started, ended or
went from working to anything else. Once a minute the same tick signals, so that the ages on screen
move; that is a redraw and sends nothing.
- The server may open or close the run a moment later. When its answer contradicts a start (no active
  run) or an end (a run still active), or the read failed, the ticket is read again 3 s and 10 s after
  the event, then never. A stop gets the one read, and an end contradicts nothing while another
  terminal of the ticket is live.
- The first five looks at a machine that is ready for the first time only remember its terminals: then
  Herdr calls a machine ready a moment before it lists the terminals that live there. A run that really
  starts in those seconds is not read. While Herdr does not report a machine as
  `ready`, what was seen of it stays as it is; once it is back, only the differences count. A machine
  that drops within five looks of its terminals going counts as a disconnect: they count as live
  again.

### How a view learns of a change

`core/signal.js` holds one number and one promise, which every copy shares.
- `signal()` raises the number and settles the promise. The store calls it when its data, loading or
  failures change. `share(key, value)` sets a shared value the views act on (the selection, the
  filter, the chosen projects, a field's note) and signals only when the value differs.
- `follow(cx, fn)` is a copy's loop: after each change it runs `fn`, which does what the change asks of
  this copy, and redraws. The list, the panel, the status block and the project views follow. What
  `fn` throws is told once in a toast and does not end the loop.
- **Asking.** `requestRefresh()` and `requestTicket(id)` only note the wish and signal. The window task
  `ticket.requested`, the list or the panel, whichever wakes first, has it read (`serve`).
- **What an overlay's signal wakes.** A copy wakes inside the call of the copy that signalled, and
  Herdr ends a request or timer started there with that copy; for an overlay that is a moment later.
  So a follower starts requests and timers through `lasting(cx, fn)`. When an overlay's call is
  running, it leaves `fn` to the status block, the copy that is always there, and wakes it with the
  command `bakers.work`. The block runs what was left (`takeWork`) on that command and also on each
  tick of its window tasks, since a hidden block gets no command.
- **A write from an overlay** (a field picker, a dialog) goes through `finishing(cx, fn)`: the check, the
  write and what follows it run in the status block too, so closing the overlay meanwhile leaves no old
  value standing. The overlay still gets the outcome while it is open. In a layout without the status
  block the overlay runs it itself. A dialog that was closed cannot show why its write was refused; a
  picker's outcome shows at the field (`bakers.fieldNote`).
- **Known gap.** `lasting` looks for overlays only. A tab that signals and closes at once can still
  strand the read it woke; that read ends at the 30 s deadline and shows as a failure with Retry.

One-time timers do the rest: a page of Recently closed fails 30 s after it was asked for, and a
field's note goes after 10 s.

### Where "needs you" comes from

A ticket needs you while a live terminal labelled with it reports `blocked`. herdr-core is the only
source; no ticket state, label or comment counts. `needsYou` (`ticket/needs.js`) reads it from
`terminals()` when a view draws, so it comes and goes with the agent's own report, without a request.
- The card's reason follows the report's `kind`: *Asks for permission*, *Asked a question*, *Needs you
  to sign in*, else *Waits for you*. The panel's header names the run's agent: "Claude Code needs you",
  "Codex needs you" ("The agent needs you" while the server shows no run), with the time since when Herdr knows it
  (`agents()`).
- With several live terminals of one ticket, `runTerminal` (`ticket/terminal.js`) prefers the one
  that reports `blocked`, so the header, Show agent (G) and the run area are about the same agent.
- The mod posts no toast for it: Herdr posts its own.

## Tests

The tests mirror the structure:

| folder | what it proves |
|---|---|
| `tests/core/` | the CLI call, the JSON:API transport (token, 401, dropsh fallback), the normalizer against a real `bb_ticket` read, error kinds, the registry, the tab model |
| `tests/form/` | the form handling |
| `tests/list/` | the list engine: filters, derived filters, exposed filter, sort, group, pager, server query |
| `tests/ui/` | generic drawing |
| `tests/ticket/` | store, presenters (pure), list definitions, form definitions; `view/` drives each route over stubbed Herdr and a JSON:API test server (`tests/fixtures/jsonapi-server.ts`), pins the frames' copy and px, and ties clicks and keys to Herdr commands and bakers calls |
| `tests/runner/`, `tests/machine/`, `tests/project/`, `tests/thread/`, `tests/shell/` | the same for those modules |
| `tests/architecture.test.ts`, `main.test.ts`, `install.test.ts` | the rules, the router, the layout transform and installer |

## Outside the mod

`scripts/install.ts` syncs the mod into the Herdr home (it removes files the repo dropped and keeps
Herdr's generated `gpui-kit.d.ts` and `jsconfig.json`), writes `layouts/bakers.json` with
the pure transform `scripts/layout.js` (the blocks carry the shell routes), and merges the
keys. If `herdr-app status` answers, it quits Herdr first and starts it again last: a running
window saves its in-memory layout over the file, and every copied file would hot-reload the mod.
