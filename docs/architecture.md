# Architecture of the bakers mod

`mods/bakers` is one Herdr mod. Herdr places it in several blocks, tabs and overlays, and
gives each copy a **route name** in `props().view`. The router (`main.js`) runs that route's
**view**. Views belong to **modules** (ticket, project, shell, and for the Bakery layout also
ask, chat, resources, phone). The modules build on a small **framework**: logic (core, form,
list) and drawing (ui). The structure follows Drupal: a module brings its entity's model, its
lists (Views), its view modes, its forms, its operations, its views and its routes, and
registers them in the framework's registry.

## The rule

**Bottom-up: the generic part never knows a domain module.** The generic part is `core/`,
`form/`, `list/`, `ui/` and the `shell` frame with its regions. The domain modules are
`ticket/`, `project/`, `ask/`, `chat/`, `resources/`, `phone/` and any later one. Dependencies
point only from a domain module to the generic part. The generic part offers extension points,
and the modules register into them, as Drupal modules fill plugin types, hooks and theme regions.

`tests/architecture.test.ts` keeps the rule: the framework names no module (not even in
strings or comments), and the shell imports none.

```
mods/bakers/
  main.js                       router: props().view → route (registry) → view;
                                registerAll() calls every register()

  core/      framework logic    technique, knows no module
    cli.js                        the bakers CLI: tools (writes), auth token, dropsh
    api.js                        reading JSON:API with the CLI's short-lived token (fetch);
                                  bakers dropsh for an older CLI; a new token after a 401
    jsonapi.js                    a JSON:API document as plain entities (includes resolved)
    errors.js                     every failure in one kind: offline, api, invalid, denied,
                                  conflict, failed
    router.js                     viewOf(route), openRoute(route, params, extra) and
                                  openLayout(layout, extra): the view a route names, a route
                                  opened as an overlay, a layout overlay of route blocks
    registry.js                   the one registry: define(type, id, def), get, all (by order)
    tabs.js                       keyed tabs of registered kinds: by name, preview and pin
    herdr.js                      a terminal's machine, the layout tree (find a node, put a node)
    helper.js                     the pinned helper flockbook-modfeed: one command per exec,
                                  JSON Lines back
    terminal.js                   reading and answering an agent's terminal, also a run in the
                                  herdr CLI
    timing.js                     render and poll timing for performance checks, off unless a
                                  test home asks for it
    markdown/                     Markdown parsed (blocks.js) and measured (measure.js), pure;
                                  ui/markdown/ draws it
    actions.js, format.js, fuzzy.js
  form/      framework logic    form handling, once for every form: state, submit (validate,
                                  conflict warning, steps with partial failures), keys
  list/      framework logic    list engine (like Views): run (filters, derived filters, exposed
                                  filter, sort, group, pager), query (a server list's query),
                                  lookup (findList: a list by key, "id:arg" passes args)
  ui/        framework drawing  generic drawing, knows no entity
    components/                   button, card, chip, dot, pill, text, status-line, pager,
                                  callout, entry, markdown, menu, state, icon, square, marks,
                                  settings (generic settings rows, a switch), side-row
    markdown/                     view.js: draws what core/markdown/ parsed and measured
    motion.js                     the spinner speed, the fade and the spring every view shares
    form/                         drawing forms: inputs, the inline form, the dialog frame
    register.js                   the routes menu and dialog, the action form.open
    keyboard.js                   the late keyboard claim of popups, dialogs and the palette
    theme.js                      the wireframe's grays mapped onto Herdr's theme tokens, fonts
    icons/                        the mod's SVGs; flockbook/ the Bakery's

  ticket/    module
    register.js                   what the module puts in the registry (see below), among it
                                  the routes ticket.list, ticket.context,
                                  ticket.run, ticket.rail, ticket.status,
                                  ticket.actions, ticket.label-picker
    model.js                      the Ticket, Run, Comment shapes (JSDoc) and the mapping from
                                  JSON:API entities
    rules.js                      what a ticket means: who needs you, since when, closed
    repository.js                 reads (JSON:API): open tickets, plans, one ticket, activity,
                                  search, conductors, a list's server query
    commands.js                   writes (bakers tools): comment, edit, transition,
                                  freeze, cancel run, conductor, create, classify, labels
    store.js                      the window's open tickets in memory, refresh, derived facts;
                                  exports bakery.js as `bakery`
    bakery.js                     the Bakery's ticket feed (scope mine or all) in memory, one
                                  load at a time for every copy
    state.js                      the Bakery's ticket navigation: the ticket page, a run's
                                  terminal, the palette and the switcher, following a ticket to
                                  its next run, the ticket page's document in memory
    filter.js                     the Tickets tab's filter (Needs me, Mine, State, Label,
                                  Type; shared as bakers.filter), applied to the records
    tabs.js                       the selection (bakers.selected): select a ticket into the
                                  panel, the ticket in front, the Tickets tab, leftover tabs
    terminal.js                   a ticket's live run terminal and the run area in the panel
    exec.js                       Execute: a shell beside the run (`hc run --bg`), found again
                                  by its labels, ordered by opened
    needs.js                      the toast for a ticket that newly asks a question
    window.js                     the window task: refresh, needs count, toasts; closes leftover
                                  ticket tabs once
    presenter/                    view modes, one ticket → props: full, card, context,
                                  search, notification, counts; field/agent-line; the Bakery's
                                  bakery (rank, light, why, runLine) and doc (the ticket page)
    list/                         list definitions: needs-me, open, closed;
                                  index (lookup, empty text)
    form/                         form definitions: comment, edit, confirm (state, freeze,
                                  unfreeze, move, cancel), create, section (a panel section
                                  edited in a popup)
    operations/                   what one can do with a ticket: its actions (one list for the
                                  "..." menu, the keys G and R and the actions palette), the
                                  state menu, the "..." menu
    view/                         list, context (the panel: the selected ticket's work area),
                                  document (its document part and keys), run (the run
                                  area's header), rail, status,
                                  actions (the cmd-K palette, also cmd-shift-O and Move to),
                                  label-picker;
                                  commands (key commands); the Bakery's overview (the Tickets
                                  screen), page and head (the ticket page), palette, switcher,
                                  switcher-button, side-item
  project/   module             register.js (routes project.picker, project.button,
                                  project.groups), model, repository, state (the window's
                                  project), presenter/picker, view/ (picker, button, groups:
                                  the Bakery sidebar's Projects)
  shell/     module             the bakers part of Herdr's frame: register.js (routes
                                  shell.rail, shell.tabs, shell.status),
                                  view/ (the three regions and contributions.js, which
                                  draws what modules contribute); knows no other module.
                                  The Bakery's frame: state.js (the runtime owner, screens,
                                  sidebar, tabs, menus), store.js (Bakery settings), drag.js,
                                  presenter/side, view/ (top, side, menu, settings; routes
                                  shell.top, shell.side, shell.menu, shell.settings)
  ask/       module             the Asks screen: register.js (routes ask.screen,
                                  ask.side-item), model (what an agent asks), engine (the
                                  agents that wait at a dialog), state, view/, icons/
  chat/      module             a run as chat: register.js (routes chat.screen, chat.termbar,
                                  chat.context, chat.summary-settings, chat.terminal-button),
                                  model, repository and commands (through the helper), state
                                  (the run log in memory, the terminal window), glance, voice,
                                  presenter/, view/
  resources/ module             the Resources window: register.js (route resources.panel),
                                  repository, state, presenter/groups, view/panel
  phone/     module             the Phone page part of the Bakery settings: register.js (route
                                  phone.section), repository, commands, state, view/section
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
| `list` | list id (`needs-me`, `open`, `closed`) | the list definition | `ticket` |
| `form` | form kind (`create`, `state`, …) | `{ build(props) }` | `ticket` |
| `action` | action name (`ticket.refresh`, `form.open`, …) | `{ run(...args) }` | `ticket`, `project`, `chat`, `shell`, `ui` |
| `tab` | kind (`ticket`) | `{ route, props(key), match, home? }`: a keyed tab of the kind; `match` reads the key (group 1) and the rest of the name (group 2), must accept `<key> <word>` (the key alone is tried as `<key> x`), and the kinds must not overlap; `home` is `{ name, route, index }` | `ticket` |
| `rail.item` | e.g. `ticket` | `{ order, route }` | `ticket` |
| `header.tool` | e.g. `project.picker` | `{ order, route }`: a button in the Tickets list header | `project` |
| `status.item` | e.g. `ticket` | `{ order, route }` | `ticket` |
| `window.task` | `ticket.refresh`, `ticket.run` | `{ every, run() }` | `ticket` |
| `command` | a key command's name (`goto`, `new`, `tickets`, `panel`, `open`, `actions`) | `{ label?, run(arg, ctx) }`: `arg` is the text after the name, `ctx = { width, left }` (the status bar width, the x of its left edge); a command with a `label` is listed in the actions palette, in registry order | `ticket` |
| `tabs.decorate` | e.g. `ticket` | `{ decorate(tab, info) → { label?, dot? } \| null }`: `info = { kind, key, rest, home }` (`kind`, `key` and `rest` are null on a plain tab); `dot` is a theme token | `ticket` |
| `tabs.panel` | panel child id (`files`, `changes`, `ticket`) | `{ order, label, bordered, enabled?() }` | `shell` (Files, Changes), `ticket` (Ticket) |
| `bakery.command` | a Bakery key command's name, the text before `:` (`actions`, `pal`, `switcher`, `sidebar`, …) | `{ run(arg), keep?, arg? }`: `keep` does not dismiss overlays first; `arg` (`true`, or `"optional"`) takes `<name>:<arg>` | `shell`, `ticket`, `ask`, `chat`, `resources` |
| `bakery.task` | `<module>.<name>` (`ticket.refresh`, `shell.screen`, …) | `{ every: number \| null, now: boolean, run(cx, owner) }`: `every: null` runs once | `shell`, `ticket`, `ask`, `chat`, `resources` |
| `tab.close` | `<module>.<name>` (`ticket.run`) | `{ run(tab) → string[] }`: before the Bakery closes a tab (`shell/state.js` `closeTab`: the x, the menu's "Close tab", `bakers.close-tab`), takes out what must outlive it and gives back those terminals (a live run, parked with `terminal.park`); once a hook kept something the tab gets no `tab.close` (it could apply before the park), each other pane closes with `pane.close` | `ticket` |
| `tab.unasked` | `<module>.<name>` (`ticket.run`) | `{ run(tab) → boolean }`: whether a new tab Herdr made active on its own is one to undo (a run that started, `terminal.keep`, which the Bakery did not ask for); `shell/state.js` `syncScreen` then selects the person's tab again on a tab's screen (chat, tab), for at most 2 s (while it waits, Herdr's late arrival at the person's tab moves no screen; the person's pick or a restart ends it); Tickets, Asks, a ticket page and a run's log ignore it and move only for the person's own tab action (a pick of a tab that was there, a new tab without a run) | `ticket` |
| `bakery.dismiss` | `<module>.<name>` (`ticket.palette`) | `{ run() }`: closes an overlay that a non-`keep` command replaces | `ticket` |
| `top.tool` | e.g. `chat.terminal-button` | `{ order, route }`: a button after "+" in the Bakery top bar's tools capsule | `chat`, `ticket` |
| `side.item` | e.g. `ask.side-item` | `{ order, route }`: a row after "New tab" in the Bakery sidebar | `ask`, `ticket` |
| `side.section` | e.g. `project.groups` | `{ order, route }`: a section after the Workspaces list | `project` |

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
- `shell.status` also starts every `window.task` (now and every `every` ms) and runs the key
  commands through `command`.
- In the Bakery, `shell/view/top.js` draws the `top.tool` contributions and `shell/view/side.js`
  the `side.item` and `side.section` ones, the same way. The route `shell.top` is the Bakery's
  runtime owner: `shell/state.js` `startBakery` starts every `bakery.task`, and `dispatch` runs a
  key command through `bakery.command`, after every `bakery.dismiss` unless the command has `keep`.
  The types are scoped by layout: the bakers layout reads `command` and `window.task`, the Bakery
  `bakery.command`, `bakery.task` and `bakery.dismiss`.
- `shell.tabs` asks every `tabs.decorate` about every tab. The merged result takes the first
  label and the first dot, in registry order. Its panel buttons are the `tabs.panel`
  definitions that are enabled, in order. `syncPanel` gets the ids stored in
  `workspace.panels`, followed by the other enabled panels.

**`register.js`.** Each module, and `ui` for its generic parts, has a `register.js` that
exports `register()`. It defines the module's contributions, among them its routes, one per
line, each with a comment saying where Herdr shows it:

```js
define("route", "ticket.list", { view: List }); // tab "Tickets"
define("route", "ticket.label-picker", { view: LabelPicker, open: { kind: "popup", width: 220 } }); // popup, props.ticket
```

`view` is the view class (gpui-kit's `View` contract: `init`, `render`, `close`). `open` is
optional and holds the overlay fields the route always has when it is opened as one: `kind`,
`width`, `height`, `modal`, `frame`, `key`, `keep`. There is no `routes.js`.

Nothing registers as a side effect of an import. `main.js` exports
`registerAll()`, which calls `ui`, `project`, `ticket`, `ask`, `chat`, `phone`, `shell` and
`resources` in this order (`resources` last, so the Bakery's owner starts its poll after the
shell's tasks), and calls it once when it loads, so every copy of the mod has a full registry.
The tests call it after a registry reset.

## Links

`core/router.js` is the one place that opens a bakers overlay:

```js
viewOf(route)                      // the view class, or null for an unknown route
openRoute(route, params = {}, extra = {})
  // → openOverlay({ mod: "bakers", props: { view: route, ...params }, ...def.open, ...extra })
  // returns the overlay id, or null for an unknown route
```

A link is data: `{ route, params }`. `params` join the view's props. `open` (in the route's
definition) holds the fixed fields of the route; `extra` holds the fields computed per call,
such as `at`, and wins over `open`. Herdr's own `menu` mod (the tab context menu) and the
`new-menu` mod keep their own `openOverlay` call.

```js
openLayout(layout, extra = {})
  // every block whose content is { route, params? } → { mod: "bakers", props: { view: route, ...params } };
  // other blocks stay as they are → openOverlay({ layout, ...extra })
```

`openLayout` is the one overlay that mixes the mod with something else: the Bakery's terminal
window (`chat/state.js` `openTerminal`) is a layout of the route `chat.termbar` above a terminal
block. It lives in the router too, so only the router opens a bakers overlay.

## The routes

| Route (`props.view`) | View | Herdr shows it as |
|---|---|---|
| `ticket.list` | `ticket/view/list.js` | the tab "Tickets" |
| `ticket.context` | `ticket/view/context.js` | the right panel's child `ticket`: the selected ticket, whole |
| `ticket.run` | `ticket/view/run.js` | the header block `run-header` of the run area `run` in the panel, below `panel-body` (installed hidden; `ticket/terminal.js` adds the terminal) |
| `ticket.actions` | `ticket/view/actions.js` | a window Herdr centres (Esc reaches the mod): takes the keyboard on its first layout, after 600 ms (`ui/keyboard.js`) and on a press inside; a press outside closes it. cmd-K, cmd-shift-O (`page: "tickets"`), Move to (`page: "move"`) |
| `ticket.rail`, `ticket.status` | `ticket/view/…` | what the ticket module contributes to the shell's rail and status |
| `ticket.label-picker` | `ticket/view/label-picker.js` | a popup |
| `project.picker` | `project/view/picker.js` | a popup from the project button |
| `project.button` | `project/view/button.js` | the project button in the Tickets list header (kind `header.tool`) |
| `shell.rail`, `shell.tabs`, `shell.status` | `shell/view/…` | layout blocks (`scripts/layout.js`) |
| `menu`, `dialog` | `ui/components/menu.js`, `ui/form/dialog.js` | popup menus, form dialogs; each popup and dialog takes the keyboard again on its first layout and once more after 600 ms (`ui/keyboard.js`, unless it closed or was pressed), so Herdr's and the mod's Esc reach it also as the first one after a start or after R |

Herdr stores route names in its open tabs and layouts, so a route is never renamed. A route
that goes (the old detail tab's) is removed, never reused: the window task closes the tabs left
with it.

### The Bakery's routes

The Bakery layout's blocks and overlays, each the route that replaced a view of the retired
Bakery mods (`BAKERY_ROUTES` in `scripts/layout.js`; the installer migrates a layout by it):

| Old view (`<mod>:<view>`) | Route | View under `mods/bakers/` | Fixed `open` |
|---|---|---|---|
| `bakery:top` | `shell.top` | `shell/view/top.js` | - (block `top`; the runtime owner) |
| `bakery:side` | `shell.side` | `shell/view/side.js` | - (block `side`; the peek at the left edge opens it as a window) |
| `bakery:menu` | `shell.menu` | `shell/view/menu.js` | `{ kind: "popup", width: 220 }` (+ `at`, `height` per call) |
| `bakery:settings` | `shell.settings` | `shell/view/settings.js` | `{ kind: "dialog", width: 760, height: 0.8 }` |
| `bakery:chat` | `chat.screen` | `chat/view/chat.js` | - |
| `bakery:termbar` | `chat.termbar` | `chat/view/termbar.js` | - (a block in `openLayout`) |
| `bakery:context` | `chat.context` | `chat/view/context.js` | `{ kind: "dialog", width: 520, height: 0.72 }` |
| `bakery:overview` | `ticket.overview` | `ticket/view/overview.js` | - |
| `bakery:ticket` | `ticket.page` | `ticket/view/page.js` | - |
| `bakery:tickethead` | `ticket.head` | `ticket/view/head.js` | - |
| `bakery:palette` | `ticket.palette` | `ticket/view/palette.js` | `{ kind: "dialog", width: 560, height: 760 }` |
| `bakers-switcher:` | `ticket.switcher` | `ticket/view/switcher.js` | `{ kind: "dialog", width: 560, height: 460 }` |
| `bakery:resources` | `resources.panel` | `resources/view/panel.js` | `{ kind: "window", frame: "none" }` (+ `at`, `width`, `height`) |
| `bakers-ask:` | `ask.screen` | `ask/view/screen.js` | - (layout props keep `page: true`) |

Contribution routes, drawn inside another view: `phone.section` and `chat.summary-settings` (parts
of `shell.settings`), `project.groups` (`side.section`), `ask.side-item` and `ticket.side-item`
(`side.item`), `chat.terminal-button` and `ticket.switcher-button` (`top.tool`).

## The panel and the run

The right panel (`panel`, a column) holds the stack `panel-body` (Herdr's Files and Changes and
the child `ticket`) and below it the run area `run` (a column: `run-header` and the stack
`run-stack`, whose children are the run's terminal `run-terminal` and one `run-x-<address>`
per shell, the address with `/` as `-`), 1:1, so Herdr's divider between them is the drag handle.

- **The selection** (`bakers.selected`) is the one source. `ticket/tabs.js` `selectTicket`
  sets it and shows the panel on `ticket`; the list's Enter, cmd-Enter and double click, Go to
  ticket, a new ticket and a toast click use it. Arrows only move the selection.
- **The run follows the selection.** The window task `ticket.run` (every second,
  `ticket/terminal.js` `syncRun`) shows the selected ticket's live run (local `t7` or remote
  `vps/t7`) while the panel is on `ticket`, else hides the run area. It calls `layout.set` only
  when the terminal, the column's place or the panel's width changes, otherwise `layout.show`
  or `layout.hide`, and never focuses, ends or relabels a run.
- **Tabs.** `run-header` is a tab bar: the agent's `Run <n>` first (no close), `Shell 1...`
  with a close control, Execute (only with a live run with a known cwd) and Hide. It shows the
  shown terminal's address and machine. `run-stack`'s `active` is the shown tab.
  `shared("bakers.runTab")` is `{[identifier]: tab key}`, the shell's `bakers.opened` label,
  else its address; absent means the agent's tab. The stack's child ids are `run-x-<address>`
  (the address with `/` as `-`), while `bakers.runTab` and the header's element ids
  (`run-tab-<key>`, `run-close-<key>`) use the tab key. `syncRun` calls `layout.set` only when
  the children (or the column's place) or the width change, `layout.show`/`layout.hide` for
  visibility, and `layout.select` when only the active tab changes; a hidden column gets only
  `layout.show`, its `layout.select` follows on a later tick once `layout()` shows it. A column
  without the stack (an older install) is rebuilt once.
- **Execute** (`ticket/exec.js`) starts the machine's own shell with
  `hc run --json --bg --no-parent --cwd <run cwd> [--on <machine>]`, labelled `bakers.exec=<id>` and
  `bakers.opened=<ms>`, and changes no focus; a failure toasts. Shells are found by label,
  ordered by opened. They belong to their ticket, survive ticket switches and leave when they
  end. When the run ends they keep running unseen and come back with the next run; Close or
  their own exit ends them.
- **Width.** The panel keeps its size (half of the work area as installed, or the user's drag);
  the run takes the lower half of the panel.
- **Show agent** (G, the buttons) selects the ticket, shows the panel and the run, even after
  Hide, switches the run area back to the agent's tab and focuses the run's terminal once it
  shows. Hide goes through the same write memo, so a
  Show agent right after it is never taken for a repeat.

## How a screen comes about

The Tickets list, from Herdr to the pixels:

1. **Herdr** shows the tab with `props.view = "ticket.list"`.
2. **`main.js`** looks the route's view up with `viewOf` (the `route` type of the registry) and
   runs `ticket/view/list.js`.
3. **The view** reads the filter (`ticket/filter.js`, shared as `bakers.filter`) and looks up
   the list it needs (Needs me, open or closed) with `findList` (`list/lookup.js`), which reads
   the `list` type of the registry.
4. **The data:**
   - A local list takes the store's open tickets (`ticket/store.js`, loaded by
     `ticket/repository.js` through `core/api.js`).
   - A server list (State: Closed) loads its pages through `repository.query`, built from
     its definition by `list/query.js`.
5. **`ticket/filter.js`** narrows the records by the filter bar (Needs me, Mine, State, Label,
   Type), then **`list/run.js`** applies the definition's filters, derived filters, the exposed
   filter (the filter field), sort, group and pager.
6. **`ticket/presenter/card.js`** turns each record into card props.
7. **`ui/components/card.js`** and `ui/components/pager.js` draw them.
8. **The view** wires Up and Down, Enter, cmd-Enter, N, R and the menus. These go to the
   selection (`ticket/tabs.js`, the panel follows), to forms (`ui/form/dialog.js` with
   `ticket/form/create.js`) and to registered actions.

The panel goes the same way:
- `ticket/view/context.js` follows `bakers.selected` and makes one `TicketDocument`
  (`ticket/view/document.js`) per ticket, which loads it (`store.ticket` →
  `repository.readTicket`, one request with `include`); the panel adds its activity.
- It maps the ticket with the view modes `presenter/full.js` (the document) and
  `presenter/context.js` (agent, properties, the sections Description, Acceptance and Summary,
  activity, runs) and draws them. Each section's Edit... opens `form/section.js` in a popup.
- The document holds one inline form, `form/edit.js`. Comments are not written from the panel;
  a question is answered in the run ("Answer in the run", A).
- Its menus and its keys G and R come from `operations/`.

## A list definition

```js
// ticket/list/closed.js
defineList({
  id: "closed",
  label: "Recently closed",
  query: { filters: [{ field: "project_id.id", op: "=", value: (ctx) => ctx.project },
                     { field: "closed", op: "=", value: true }],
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
- `derived`: conditions on derived facts, such as who needs you;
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

**The Bakery's reads and writes** go the same way. Its ticket reads are `ticket/repository.js`'s
`bakery*` functions; its writes, and the Asks screen's, are the bakers layout's functions in
`ticket/commands.js`, one function per write, never a Bakery variant. Each takes an optional last
`what` that names a failed write in its error (`core/cli.js` `call(tool, args, what)`), except
`describe`, `edit`, `setConductor`, `classify` and `labels`, which take none, and `WHAT`
in `ticket/commands.js` keeps each caller's words: the Bakery's (`approve plan`, `answer`,
`unfreeze` and its `tool_api__bakers_*` names) and the Asks screen's. What the chat, Resources
and the Phone page read and write goes through the helper (`core/helper.js`), from their own
`repository.js` and `commands.js`; an agent's terminal through `core/terminal.js`.

## The rules

`tests/architecture.test.ts` checks, one test each:

1. **The mod is `main.js`, the framework and the modules.** The top level is
   `LICENSE-flockbook`, `ask`, `chat`, `core`, `form`, `list`, `main.js`, `mod.json`, `phone`,
   `project`, `resources`, `shell`, `ticket`, `ui`. The modules are every other top-level folder
   than the framework's (`MODULES`, read from the directories), so a new module falls under the
   rules below without a change to the test.
2. **The framework never imports a module, and its layers point down.** core ← form, list ←
   ui. The logic (core, form, list) never imports ui. That is why Markdown lives in two places:
   `core/markdown/` parses and measures (module logic such as `chat/presenter/estimate.js`
   measures through it), `ui/markdown/` draws.
3. **Module logic draws nothing: no gpui, no ui, no views.** Model, rules, repository,
   commands, store, state, presenter, list, form and operations import no gpui, nothing from
   `ui/` and no views. Only `view/` and `register.js` draw or assemble views.
4. **A module uses another module only through its public parts, never its views.** The
   public parts are `model.js`, `state.js`, `store.js`, `presenter/` and `list/`. A view
   reaches another module's view only through route names.
5. **Reads only in `repository.js` (JSON:API), writes only in `commands.js` (bakers tools).**
   A write is an import of `core/cli.js` or a bakers tool name: `"bakers_<entity>_<verb>"`,
   with or without the CLI's `tool_api__` prefix, also built in parts (`"bakers_ticket_" +
   verb`); a setting such as `"bakers_scope"` is not one. `core/` itself is exempt.
6. **Every route is named after its module and reaches the router.** Each module's
   `register.js` defines routes with its own prefix (`ticket.`, `project.`, `shell.`, `ask.`,
   `chat.`, `resources.`, `phone.`), and `viewOf` finds a view class for each.
7. **Every route is `menu`, `dialog` or named after a domain module.**
8. **Only `core/router.js` opens a bakers overlay.** No other file calls `openOverlay` with
   `mod: "bakers"`; they call `openRoute`.
9. **No `routes.js` exists.** Routes are defined in `register.js`.
10. **The framework names no module,** not even in strings or comments.
11. **The shell imports no other module.** It draws what they contribute through the registry.
12. **One registry.** No file other than `core/registry.js` exports `define…` or `register…`,
    except each `register.js` (`register`) and `main.js` (`registerAll`). `define(` is called
    only in `register.js`. `list/registry.js` and `form/registry.js` are gone.
13. **There is one mod:** `mods/` holds only `bakers`.

## Experiments: Asks and the chat view

Two Bakery settings (`shell/store.js`, the settings dialog's Experimental section, drawn with the generic
switch of `ui/components/settings.js`) are off by default, because they read the agents' screens and
transcripts with the mod's own parsing: `experimental_asks` and `experimental_chat`. Each module gates its own
contributions by reading the setting at the moment it acts, so a switch takes effect at once; the shell reads
only its own store and names neither module.

| setting | off (the default) |
|---|---|
| `experimental_asks` | `ask/state.js` `asksOn()`: the `side.item` `ask.side-item` draws nothing, the `bakery.command`s `asks` and `needs` do nothing, the Asks screen's timers neither run the engine nor load (no agent screen is read); the ticket head (`ticket/view/head.js`) has no Ask tab, the palette no Asks and Answer entries, the ticket page's next step answers an agent's dialog on the Run tab and has no button for what the ticket waits for, and `openDetail(r, "ask")` opens the Ticket tab. The `bakery.task` `ask.gate` (300 ms) leaves the Asks screen for the Tickets screen once Asks are off. Needs you (the bakers API) stays. |
| `experimental_chat` | `shell/store.js` `chatOn()`, the one reader of the key. `shell/state.js`: `screenFor` gives `"tab"`, `canSwitchView` is false (so the palette has no "Show run as chat/terminal"), `showAgent` and `showSpace` show `"tab"`, and `syncScreen` moves a shown chat to the tab's terminal, or a shown run log to the Tickets screen (a flip on any other screen moves nothing, and a chat screen that asks before a helper goes stays), and `startBakery` selects the terminal at once; the tab menu has no Show chat/panes, but keeps Remove helper, whose card the chat screen then draws alone. An Asks card's Open terminal shows the terminal. `chat/register.js`: ctrl-` (`terminal`) does nothing. The chat view's timers read no feed, poll no cards (so no B1 widen) and no herdr CLI ask. `ticket/state.js` `openDetail(r, "run")` without a live terminal shows the Ticket tab with a note instead of the run's log; the switcher lands on the terminal. Resources follows it: `resources/state.js` `pollResources` reads nothing (so the `resources.poll` task and the window's timer make no helper call), the `resources` command (cmd-shift-R) does nothing, and an open window closes on its next tick (the module contributes no top.tool button). |

The test world (`tests/harness.ts`, which the Bakery fixture resets through) turns both on over the shipped
defaults (`shippedDefaults`), so the scenes and flows recorded before the switches draw as they did;
`tests/bakery/experimental.test.mjs` turns them off through `config.json`.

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

- **Per window, in memory:** the project (`project/state.js`), the open tickets and the
  signed-in user (`ticket/store.js`) and the token (`core/api.js`); in the Bakery also its ticket
  feed (`ticket/bakery.js`), the ticket page's ticket and summary (`ticket/state.js`) and the run
  log the chat shows (`chat/state.js`). All are created on first use, never at module top level
  (Herdr's `AGENTS.md`).
- **Shared between copies (`setShared`):** identifiers, counts and flags only
  (`bakers.project`, `bakers.workspace` (the workspace the picker shows), `bakers.filter`,
  `bakers.selected`, `bakers.needs`, `bakers.runHidden`, `bakers.runFocus`, `bakers.panelTicket` (the
  identifier and state of the ticket the panel shows; the E2E test reads it), and core's
  `bakers.preview` for keyed tabs). No other ticket content.
- **The Bakery's shared keys** keep the names they had in the retired mods; none collides with
  the bakers layout's. The rule is no ticket content in shared, not no content. Ticket content
  held in memory has a revision there, so every copy redraws after a change: `bakery.tickets.rev`
  (per scope: when the last load landed, whether it failed, the row count),
  `bakery.ticket.doc.rev` and `bakery.chat.log.rev`. Besides: the screen and the navigation
  (`bakery.screen`, `bakers.detail`, `bakers.ticket.open`, `bakers.open.request`,
  `bakers.pendingFocus`, and `bakers.follow`: the ticket whose page waits for its next run after
  the run in front ended), the Tickets list's scope and project (`bakers.scope`,
  `bakery.tickets.project`), the switcher's recent tickets (`bakers-switcher.recent`, identifiers),
  overlay ids (`bakery.palette`, `bakers-switcher.overlay`, `bakery.terminal`,
  `bakery.sidebar.peek`, `bakery.settings`), the last key command (`bakery.command`) and view state
  such as `bakery.sidebar` and `bakery.sidebar.width`. Some keys hold content that is not ticket
  content: `bakers-ask.state` (the agents' dialog questions and options), `bakery.res.data` (the
  Resources window's last change: its agent, cursor and count; the lists stay in memory),
  `bakery.phone` (the helper's last phone line), `bakers.cli` (the herdr CLI's agents) and
  `bakery.config` (the settings file's text). Because the rows live in memory only, after a Herdr
  start the Bakery shows its no-rows texts until the first load; the owner's start-time tasks
  `ticket.forget` and `chat.forget` clear ticket content an older version left in shared and a
  revision whose memory is gone, and `ticket.overlays` clears every overlay id a previous run
  left.
- **Per copy:** a view's own state, such as the selection, the page, a form's values and
  the open comment folds.
- **Who loads:** module state is shared by every copy, but a copy's tasks end with it.
  Herdr ends a closed overlay's tasks, so a load started there may never answer. Overlays
  (the project picker, menus) only choose; the long-lived copies load: the Tickets list
  follows a project change, and the window task refreshes. The store's single flight is
  keyed by project; a load older than `PROJECT_TIMEOUT_MS` is replaced by a new one, which
  releases its waiters, and a reply for a project that is no longer current is dropped.
- **Dialogs never wait for a project load:** a dialog is a copy of its own, and a load or
  project resolution it would share may belong to a copy that is already gone. A form takes
  what it needs from its props, the store's cache or a read of its one ticket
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
- **The Bakery's runtime owner:** the route `shell.top` starts every `bakery.task` in its `init`
  (`shell/state.js` `startBakery`) and is the only Bakery copy that runs the key commands. Every
  live copy of the mod gets each key, so a toggle (ctrl-`, cmd-K) would otherwise run twice; the
  same command within 150 ms runs once (`bakery.command` in shared) for an owner that starts twice.
  The owner's tasks end with it, as any copy's.
- **Who owns tasks and timers:** a `cx.spawn` or `cx.timer` without `owner` belongs to the view
  whose call is running when it is made (in `init`, the view being set up), and Herdr ends it
  with that view. The test harness follows that rule (`tests/harness.ts`).

## Tests

The tests mirror the structure:

| folder | what it proves |
|---|---|
| `tests/core/` | the CLI call, the JSON:API transport (token, 401, dropsh fallback), the normalizer against a real `bb_ticket` read, error kinds, the registry, the tab model |
| `tests/form/` | the form handling |
| `tests/list/` | the list engine: filters, derived filters, exposed filter, sort, group, pager, server query |
| `tests/ui/` | generic drawing |
| `tests/ticket/` | store, presenters (pure), list definitions, form definitions; `view/` drives each route over stubbed Herdr and a JSON:API test server (`tests/fixtures/jsonapi-server.ts`), pins the frames' copy and px, and ties clicks and keys to Herdr commands and bakers calls |
| `tests/project/`, `tests/shell/`, `tests/ask/`, `tests/chat/`, `tests/resources/`, `tests/phone/` | the same for those modules; the tests that came from the retired Bakery mods keep `node:test` and `.test.mjs` |
| `tests/bakery/` | the Bakery as a whole: every screen (`screens.test.ts`) and flow (`flows.test.ts`) against the goldens recorded from the retired mods, the routes (`routes.test.ts`) and the layout and keys (`layout.test.ts`) |
| `tests/fixtures/bakery.ts` | the old Bakery tests' vocabulary over the common harness (`tests/harness.ts`): `useBakery()` (a reset before each test), `world()`, the seeders `seedFeed`, `seedChatLog`, `seedDoc` and the readers `feedOf`, `chatLogOf`, `docOf` |
| `tests/architecture.test.ts`, `main.test.ts`, `install.test.ts` | the rules, the router, the layout transform and installer |

## Outside the mod

`scripts/install.ts` syncs the mod into the Herdr home (it removes files the repo dropped and keeps
Herdr's generated `gpui-kit.d.ts` and `jsconfig.json`), writes `layouts/bakers.json` with
the pure transform `scripts/layout.js` (the blocks carry the shell routes), and merges the
keys. For the Bakery it also places `layouts/bakery.json` and the themes, moves the blocks and
keys of the retired Bakery mods to the bakers routes and commands (`migrateBakeryLayout`,
`migrateBakeryKeys`) and removes those mods. If `herdr-app status` answers, it quits Herdr first
and starts it again last: a running window saves its in-memory layout over the file, and every
copied file would hot-reload the mod.
