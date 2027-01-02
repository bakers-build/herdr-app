# Architecture of the bakers mod

`mods/bakers` is one Herdr mod. Herdr places it in several blocks and overlays, and
gives each copy a **route name** in `props().view`. The router (`main.js`) runs that route's
**view**. Views belong to **modules** (ticket, runner, machine, project, thread, run, shell). The modules build
on a small **framework**: logic (core, form, list) and drawing (ui). The structure follows Drupal: a
module brings its entity's model, its lists (Views), its view modes, its forms, its
operations, its views with the components they draw with, and its routes, and registers them in the
framework's registry.

## The rule

**Bottom-up: the generic part never knows a domain module.** The generic part is `core/`,
`form/`, `list/`, `ui/` and the `shell` frame with its regions. The domain modules are
`ticket/`, `runner/`, `machine/`, `project/`, `thread/`, `run/` and any later one. Dependencies point only from a domain module to the
generic part. The generic part offers extension points, and the modules register into them, as
Drupal modules fill plugin types, hooks and theme regions.

`tests/architecture.test.ts` keeps the rule: the framework names no module (not even in
strings or comments), and the shell imports none.

```
mods/bakers/
  main.js                       router: props().view → route (registry) → view;
                                registerAll() calls every register()

  core/      framework logic    technique, knows no module
    cli.js                        the bakers CLI: tools (writes, the list of changes), auth token, dropsh, version
    api.js                        reading JSON:API, and a plain text (readText), with the CLI's
                                  short-lived token (fetch);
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
    tabs.js                       Herdr's tabs of registered kinds, known by their name
    herdr.js                      a terminal's machine, the key bound to a command, the layout tree (find, put, remove a node; write
                                  it), showing and hiding the panel
    front.js                      what is in front in the middle: an open object or Herdr's tabs; the
                                  panel's width of each
    keyboard.js                   the one place that decides who gets the keyboard (see The keyboard)
    opened.js                     the open objects, a tab of the tab bar each, one of them the preview
    side.js                       the tabs beside an open object, the chosen one, hidden or not
    areas.js                      the one writer of live terminals into the layout
    escape.js                     Esc for an overlay with a terminal: closes it, and is the terminal's again after
    overlays.js                   which overlays of the mod are open, and how one closed
    liveness.js, fuzzy.js         whether a process is online; matching for search fields
    signal.js                     how a view learns that something it draws changed (see Who loads,
                                  and when)
    changes.js                    what the server's list of changes names since the last answer
    stale.js                      what is stale and has to be read: invalidate, the rounds of
                                  reads, the full read
    back.js                       coming back to the window: asks what changed
    watch.js                      which labelled terminals started, ended or stopped working
    actions.js, format.js
  form/      framework logic    form handling, once for every form: state, submit (validate,
                                  conflict warning, steps with partial failures), keys
  list/      framework logic    list engine (like Views): run (filters, derived filters, exposed
                                  filter, sort, group, pager), query (a server list's query),
                                  lookup (findList: a list by key, "id:arg" passes args)
  ui/        framework drawing  generic drawing, knows no entity
    open-url.js                   a web address, opened by the system
    components/                   all drawing that names no entity: button, chip, dot, pill, text, property,
                                  pager, markdown, menu, state; panel (the block a view fills and what scrolls
                                  in it), list-row, entry-row (identifier, dot and title, in three forms),
                                  related, output (a program's text with Copy), terminal-bar, tab-strip (the
                                  tabs of both columns), actions-button (Actions in the header)
    form/                         drawing forms: inputs, the inline form, the dialog frame,
                                  field (an object's fields edited in place, one at a time)
    register.js                   the routes menu and dialog, the action form.open
    keyboard.js                   how the tree, the detail and the lists take the keyboard given to them; the late
                                  claim of popups, dialogs and the palette
    hover.js                      which row of a list has the pointer, for what shows only there
    cursor.js                     which line of a list the keyboard is on: Herdr has no focus per row
    places.js                     where a list's line stands in the window, for a menu opened by a key
    theme.js                      what the components draw with: the shown theme's colors, our own ones,
                                  text styles, spacing, radii and heights by name
    tokens.js                     generated from design/ (docs/design-tokens.md); only theme.js reads it
    icons/                        the mod's SVGs
  fonts/     no code            the web's fonts with their licenses; Herdr loads them from here
  themes/    no code            Herdr's two themes, generated; the installer copies them

  run/       module             a run: of a ticket or a thread, and what state it is in
    register.js                   the window task run.watch
    model.js                      its shape, the mapping from JSON:API, which one is active
    repository.js                 reading its error log, on a route of its own
    log.js                        that text without terminal codes, and the end of it that is drawn
    store.js                      the error logs of the open ticket's runs, in memory while it is open
    status.js                     the six statuses: which one a run has, and the most urgent of several
    state.js                      its live terminals by their labels, since when they rest, the status of
                                  a ticket's or thread's runs, the watcher's look
    presenter/                    dot (a status in words), log (what the part Error log says)

  ticket/    module
    register.js                   what the module puts in the registry (see below)
    model.js                      the Ticket and Comment shapes (JSDoc) and the mapping from
                                  JSON:API entities
    rules.js                      what a ticket means: closed, since when it runs,
                                  whose runners its active runs are on, whether it waits for its
                                  runner
    repository.js                 reads (JSON:API): open tickets, their active runs, one ticket, what it blocks,
                                  search, runners, a list's server query
    commands.js                   writes (bakers tools): comment, edit, transition,
                                  freeze, cancel run, runner, create, classify, labels
    store.js                      the open tickets of every readable project in memory,
                                  refresh, what changed since, the read of one ticket, derived
                                  facts, the workspace catalogs
    reads.js                      what is read of the types tickets, runs and comments
    changes.js                    whether a row differs, a ticket lacks an ended run or shows an older relation; closed
                                  tickets and comments that changed; what was deleted while a read was under way
    filter.js                     the tree's filter (My runs, Mine, State, Label, Type, Project; shared as
                                  bakers.filter), applied to the records
    estimate.js                   an estimate as people write it, and back
    my-dot.js                     the projects whose green dot is on: only tickets with an active run of the
                                  user show there (in memory only)
    fields.js                     the properties edited in place: choices, one checked save
    placement.js                  where a ticket's content stands, compared with the web's page
    tabs.js                       the selection (bakers.selected): opens a ticket in the middle; the
                                  window task that closes the tabs older versions left
    terminal.js                   a ticket's live run terminal, its area in the panel, the overlay
    exec.js                       Execute: a shell beside the run (`hc run --bg`), found again
                                  by its labels, ordered by opened
    watch.js                      the window task that has a ticket read when a terminal of its
                                  run starts, ends or stops working
    window.js                     the window task that loads the tickets once and keeps the My
                                  runs count
    presenter/                    view modes, one ticket → props: full, context, search, refresh;
                                  tree (the sidebar's rows), filter (its menu in words and the kinds that are on), runs (a
                                  project's), runner, spaces (its rows in the modal Spaces), dot (its run's status)
    list/                         list definitions: my-runs, open, closed;
                                  index (lookup, empty text)
    form/                         form definitions: comment, edit, confirm (state, freeze,
                                  unfreeze, move, cancel), create, section (a section
                                  edited in a popup)
    operations/                   what one can do with a ticket: its actions (one list for the
                                  "..." menu, the keys G and R and the actions palette), the
                                  state menu, the "..." menu
    view/                         tree and active-runs (the sidebar), filter (its dropdown), active-filters (those that are on), context (the middle),
                                  follower (what the views of the open ticket share), document (its document and keys),
                                  canvas and testing (the tabs of its text); the tabs beside it: runs,
                                  properties (inspector, estimate-field), comments, project-runs; run (the run area's header),
                                  run-bar and comment (overlays), refresh (beside Herdr's footer),
                                  actions (the cmd-K palette, also cmd-shift-O and Move to),
                                  field-picker;
                                  commands (key commands)
    components/                   what only these views draw: project-row, projects-row and tree-head (the tree), text and
                                  testing (the middle), runs, run-header, comment, palette, refresh
  runner/    module             a runner (the server's bb_conductor)
    model.js, repository.js       its shape; runners and their active runs
    commands.js                   the bakers call that starts or stops it, here or on its machine;
                                  autostart (bakers tool), assignment (dropsh update)
    store.js                      runners in memory; the queue of starts and stops, run by the
                                  window task and confirmed by the state read back
    checkout.js                   a project's rows in the modal Spaces (its runners on the machines Herdr
                                  is connected to), and why there is none
    signal.js                     follows the file a runner touches in its checkout after a write
    operations/space              opening a row: checks the folder, then shows its Herdr space or makes it
    presenter/                    its status, stop text, cmd-K rows; project (the project it leads to);
                                  spaces (a row of the modal Spaces, for projects and tickets)
    view/                         spaces (the modal Spaces), project (a runner's controls in its rows:
                                  start, stop, settings)
    components/                   spaces (the modal and its rows), runner (one with its controls)
  machine/   module             a bakers machine
    model.js, repository.js       its shape, who may change it; every machine the user sees
    state.js                      the one answer to "how does Herdr reach it" (connectionOf);
                                  the machines last read
    address.js                    its SSH address as an ssh host, and the host's name
    ssh.js                        the mod's file ~/.ssh/bakers-machines and the one line in the
                                  user's ~/.ssh/config that includes it
    store.js                      which machines Herdr does not have (offer), adding one by a click
    form/include                  asks before the line goes into the ssh config
    presenter/add                 the add button's words
  project/   module             a project
    register.js                   the open project in the middle, its tab Properties, the action
                                  project.open, the command project
    model.js, repository.js       its shape, its detail, environments, figures and epics (never env_vars);
                                  its web page's address
    state.js                      the readable projects by workspace, the open one (bakers.project)
    pins.js                       the pinned projects and the switch that shows only them (shared bakers.pins,
                                  bakers.pinnedOnly; on this computer only)
    detail.js                     the open project's reads, each part with its own failure, shared by
                                  its two views
    presenter/                    detail (what an empty field says), overview (figures and epics in words),
                                  head (the header's line and Actions), tile (a project's letters)
    view/                         context (the overview), overview (its figures and epics), properties
                                  (the tab), fact (why the project could not be read)
    components/                   figures, epics, description, environments
  thread/    module             a thread: an agent conversation in a project, without a ticket
    register.js                   the main thread in the middle, the tab Threads, the modal's bar, the
                                  three forms, the actions, how the threads are read, the window
                                  tasks thread.opened and thread.watch
    main.js                       which thread is a project's main one (it stays so until it ends), and its
                                  area in the middle
    model.js, repository.js       its shape, its newest run; a project's threads and the labels a
                                  new one may carry
    commands.js                   create, start, end, resume, delete (bakers tools); why a thread failed
    store.js                      the open project's threads, read when stale and in front; which ones
                                  stay in sight while their group is closed
    reads.js                      what is read of the type threads
    watch.js                      the window task that asks for what changed when a thread's
                                  terminal starts, ends or stops working, and looks after one that
                                  was resolved or reopened
    rules.js                      the runners one may start a thread on, why one cannot be opened
    terminal.js                   its live terminal, found by the label bakers.thread
    presenter/                    groups (Active threads and Resolved threads), list (a row: machine,
                                  state, dot, buttons, reasons), menu (a thread's "..."), palette
                                  (Resolve conversation... in cmd-K)
    form/                         create (New thread), resolve and delete (asked first)
    operations/                   thread (opening its terminal in the modal, starting it, reopening
                                  it), moves (one start or reopening at a time per thread; a
                                  refusal is kept and shown where the thread stands), conversation (Start conversation)
    view/                         main (why there is no terminal, Start conversation), threads (the
                                  tab), bar (above the terminal in the modal)
  shell/     module             the bakers part of Herdr's frame: register.js (its routes and the
                                  window tasks shell.front, shell.reads, shell.back, shell.asked and shell.areas), palette.js (Herdr's
                                  spaces and tabs in cmd-K), foot.js (hides the refresh in the rail), view/ (tab bar, status, the sidebar's
                                  tabs, contributions.js, which draws what modules contribute),
                                  components/ (tabs, head, status); knows no other module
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
| `route` | route name (`ticket.tree`, `menu`, …) | `{ view, open? }`: the view class and the route's fixed overlay fields | every module but `machine`, `ui` (`menu`, `dialog`) |
| `list` | list id (`my-runs`, `open`, `closed`) | the list definition | `ticket` |
| `form` | form kind (`create`, `state`, `thread-create`, `machine-include`, …) | `{ build(props) }` | `ticket`, `thread`, `machine` |
| `action` | action name (`refresh.all`, `form.open`, …) | `{ run(...args), lasts? }`; `lasts`: it goes on after its call, so a closing overlay leaves it to the status block | `ticket`, `project`, `runner`, `thread`, `machine`, `ui`, `shell` |
| `tab` | kind (`ticket`) | `{ route?, props?(key), match? }`: a keyed tab of the kind; `match` reads the key (group 1) and the rest of the name (group 2), must accept `<key> <word>` (the key alone is tried as `<key> x`), and the kinds must not overlap. Today it only finds the tabs older versions left | `ticket` |
| `front.object` | kind (`project`, `ticket`) | `{ id(), label(id), width, open(id, { as }), select(id), head?(id), actions?(id), keys?(id, key, cx) }`: a kind of object that opens in the middle, in the layout's child `detail-<kind>` of the stack `center`; `id()` is the selected one or null, `width` the panel's size beside it until the user drags it; `open` shows one, `select` (null: none) only changes `id()` (`core/opened.js`); `head` is what the header over both columns says of it, `actions` its Actions menu (`core/side.js`); with `keys` the row of its tabs takes the keyboard for it | `project`, `ticket` |
| `left.tab` | e.g. `conversation`, `overview`, `description`, `plan`, `summary`, `testing` | `{ of, order, label(id), shown?(id), child? }`: a tab above the open object's own content (`core/left.js`); `child` is the block that shows it in the kind's stack `<kind>-body`, without one the kind's own view draws what is chosen | `thread`, `project`, `ticket` |
| `side.tab` | e.g. `threads`, `runs`, `run`, `properties` | `{ of, order, label(id), count?(id), route, shown?(id), child?(id) }`: a tab beside an open object of the kind `of`; `count` is its badge, none for 0; `route` is drawn below the tabs, unless `child(id)` names another child of the panel's stack (`run`: the live terminal) | `thread`, `ticket`, `project` (`project-properties`) |
| `layout.area` | `ticket.run`, `thread.main` | `{ label, stack, parent, column?(), fixed?, want() }`: a place in the layout for live terminals (`core/areas.js`) | `ticket`, `thread` |
| `project.action` | `new-ticket`, `new-thread`, `pin`, `web` | `{ order, label, keys?, separator?, of(uuid) → { action, reason } }`: an entry of the open project's Actions menu, which performs `action`; `label` is a text or a function of the uuid; with a `reason` (else null) it is off and says it | `ticket`, `thread`, `project` |
| `project.stats` | `ticket` | `{ open(project) → number, dot(tickets) → RowDot \| null }`: what a project's overview asks of its tickets: how many are open, and the dot of the most urgent one of several | `ticket` |
| `spaces.of` | `project`, `ticket` | `{ title(id), rows(id) → SpaceRow[], empty(id), controls, read?(id, first), failed?(id), opening?(id) }`: the rows of the modal Spaces for one kind of object (`runner/presenter/spaces.js`); `empty` says why there is none; with `controls` a row also starts, stops and sets up its runner; `read` has the object read when what is known of it is old, as the modal opens (`first`) and after every change; `failed` says why that read failed; `opening` runs before a space is made or shown, not when it is refused | `runner`, `ticket` |
| `palette.rows` | e.g. `runner.start`, `machine.include`, `shell.spaces` | `{ group?, rows(query) → { key, label, reason?, action }[] }`: rows of the actions palette under `group`, else under Bakers | `runner`, `machine`, `shell` |
| `status.item` | none today | `{ order, route }`: what stands in the block `bakers-status` | none |
| `reads` | `ticket`, `thread`, `project` (only the one in front) and `runner`, both only on Refresh | `{ types, onScreen(type), stale(type, full), read({ full, types, changed }), drop(gone), behind(), one(type, id, { full }), failed(e) }`: what a module reads of its types when something is stale; `onScreen`: whether a view shows them, else `stale` only marks them; `read`: what changed (`changed`: the uuids by type, null: ask by time), or everything when `full`; `drop`: the entries deleted on the server; `behind`: the types whose last read failed; `one`: a single entry; `failed`: a read that did not succeed in time or was refused (see Who loads, and when) | `ticket`, `thread`, `project`, `runner` |
| `window.task` | `ticket.refresh`, `ticket.leftover`, `ticket.watch`, `runner.load`, `runner.requested`, `runner.jobs`, `runner.signal.start`, `runner.signal`, `run.watch`, `machine.follow`, `machine.adds`, `thread.opened`, `thread.watch`, `shell.front`, `shell.reads`, `shell.back`, `shell.asked`, `shell.areas` | `{ every?, run(cx) }`: run when the status block starts and then every `every` ms; without `every` only once (`ticket.refresh`, `runner.signal.start`, `shell.asked`) | `ticket`, `runner`, `run`, `machine`, `thread`, `shell` |
| `command` | a key command's name (`goto`, `new`, `tickets`, `panel`, `open`, `actions`, `project`) | `{ label?, run(arg, ctx) }`: `arg` is the text after the name, `ctx = { width, left }` (the status bar width, the x of its left edge); a command with a `label` is listed in the actions palette, in registry order | `ticket`, `project` (`project:<uuid>`, a toast's click) |
| `tabs.decorate` | none today | `{ decorate(tab, info) → { label?, dot? } \| null }`: `info = { kind, key, rest }` (`kind`, `key` and `rest` are null on a plain tab); `dot` is a theme token | none |
| `tabs.panel` | panel child id (`files`, `changes`) | `{ order, label, bordered, enabled?() }`: the panel's children while Herdr's tabs are in front | `shell` |

**Who reads what.**
- The router (`main.js`) reads `route` through `viewOf`. `core/actions.js` (`perform`) reads `action`;
  `copy` alone is built in, because it needs the chooser's context. `list/lookup.js`
  (`findList`) reads `list`. `ui/form/dialog.js` reads `form`. `core/tabs.js` reads `tab`.
- `core/front.js` and `core/opened.js` read `front.object`, `core/side.js` `front.object` and `side.tab`, `core/left.js` `left.tab`,
  `core/areas.js` `layout.area`, `core/overlays.js` a `route`'s kind of overlay.
- The shell reads the rest. `shell.status` draws every `status.item`, in order. Each contribution names
  a route. `shell/view/contributions.js` finds the view with `viewOf`, makes it once from that route,
  starts it with `init`, draws it with `render` (an element or an array of them) and stops it with
  `close`. The block takes no click. `shell.head` draws the
  header of the open object, `shell.left` the tabs above its content, `shell.side` and `shell.side-body` the tabs beside the open object and the chosen one's view.
- `project/presenter/head.js` lists every `project.action`. So the project module names neither tickets
  nor runners.
- **A later module joins a project** through these: `side.tab` (a tab beside it),
  `project.action` (an entry of its Actions menu), `left.tab` (a tab above its content) and `layout.area` (a live terminal).
- `shell.status` also starts every `window.task` (now, and every `every` ms if it has one) and runs
  the key commands through `command`. One command is its own, `bakers.work`: it takes the work an
  overlay left (see Who loads, and when).
- `shell.tabs` asks every `tabs.decorate` about every tab. The merged result takes the first
  label and the first dot, in registry order. Before Herdr's tabs stand those of the open objects. Only while a space with Herdr's tabs is in
  front the bar has the panel buttons: the `tabs.panel` definitions that are enabled, in order.

**`register.js`.** Each module, and `ui` for its generic parts, has a `register.js` that
exports `register()`. It defines the module's contributions, among them its routes, one per
line, each with a comment saying where Herdr shows it:

```js
define("route", "ticket.tree", { view: Tree }); // the block spaces in the sidebar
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
route's view as a 40 px bar and the live terminal below it. A press beside it does not close it, so the bar
offers Close. Closing it never ends the terminal. Who had the keyboard before it has it again after (K18).
It closes as soon as another overlay of the mod opens (K19), or when an object, one of Herdr's tabs, a terminal beside the
object or the tree is brought to the front. So there is one at most, and no other overlay opened by `openRoute` lies above it.

**Esc in it.** Herdr binds Esc for its own overlays in the key context `Overlay`, which an overlay with a layout does not
have: its terminal would get the key. So the bar's view calls `holdEscape` when it starts and `releaseEscape` when it
closes (`core/escape.js`): as long as one is open, Esc in a `Terminal` closes the top one instead. Herdr cannot take a
binding back; the last one that closes binds Esc to Herdr's own `terminal.send_key` again, so a terminal in a tab
gets it as before. The bar (`ui/components/terminal-bar.js`) says what Esc does, and has *Send Esc*, which sends it to the
terminal (`sendEscape`).

A link is data: `{ route, params }`. `params` join the view's props. `open` (in the route's
definition) holds the fixed fields of the route; `extra` holds the fields computed per call,
such as `at`, and wins over `open`. Herdr's own `menu` mod (the tab context menu) and the
`new-menu` mod keep their own `openOverlay` call.

## The routes

| Route (`props.view`) | View | Herdr shows it as |
|---|---|---|
| `ticket.tree` | `ticket/view/tree.js` | the sidebar's block `spaces`: projects and tickets |
| `ticket.active-runs` | `ticket/view/active-runs.js` | the sidebar's block `agents`: the user's active runs |
| `ticket.context` | `ticket/view/context.js` | the middle's child `detail-ticket`: the open ticket's text, documents and Testing, one tab at a time |
| `ticket.runs`, `ticket.properties`, `ticket.comments` | `ticket/view/…` | the tabs beside a ticket (`side.tab`); `ticket.runs` while it has no live run |
| `ticket.project-runs` | `ticket/view/project-runs.js` | the tab Runs beside a project |
| `ticket.run` | `ticket/view/run.js` | the block `run-header` over the live run's terminal, in the panel's child `run`; the area hides it without a shell beside the run (`header` in `core/areas.js`) |
| `ticket.run-bar` | `ticket/view/run-bar.js` | the bar of the modal `openTerminal` opens on a run's terminal; props `ticket` |
| `ticket.comment` | `ticket/view/comment.js` | a dialog: one comment's full text; props `ticket`, `comment` |
| `ticket.actions` | `ticket/view/actions.js` | a window Herdr centres (Esc reaches the mod): takes the keyboard on its first layout, after 600 ms (`ui/keyboard.js`) and on a press inside; a press outside closes it. It binds Tab in a key context of its own, as Herdr otherwise takes the key for its focus after a start and the palette hears none. cmd-K, cmd-shift-O (`page: "tickets"`), Move to (`page: "move"`) |
| `ticket.refresh` | `ticket/view/refresh.js` | the block `bakers-refresh` beside Herdr's footer: how long ago everything was read, and a click reads it again; hidden while the sidebar is narrower than 120 px (`shell/foot.js`) |
| `ticket.field-picker` | `ticket/view/field-picker.js` | a popup: the choices of one property, asked of the ticket's own project |
| `ticket.filter` | `ticket/view/filter.js` | a popup: the tree's filter, the kinds and then the values of one (`props.kind`: these at once) |
| `ticket.active-filters` | `ticket/view/active-filters.js` | a popup: the filters that are on, each with its `×`, and Clear all |
| `project.context` | `project/view/context.js` | the block `project-overview`, the middle's tab Overview: figures, epics and description |
| `project.properties` | `project/view/properties.js` | the tab Properties beside a project |
| `runner.spaces` | `runner/view/spaces.js` | a dialog, opened by the action `spaces.open`: the runners of a project or a ticket and their Herdr spaces; props `of` (a kind in `spaces.of`), `id` |
| `thread.main` | `thread/view/main.js` | the block `thread-main` below it, while the main thread has no live terminal here |
| `thread.list` | `thread/view/threads.js` | the tab Threads beside a project |
| `thread.bar` | `thread/view/bar.js` | the bar of the modal `openTerminal` opens on a thread's terminal; props `thread` |
| `shell.tabs`, `shell.status`, `shell.side`, `shell.side-body` | `shell/view/…` | layout blocks (`scripts/layout.js`): the tab bar, the status, the sidebar's tabs and the chosen one's view |
| `menu`, `dialog` | `ui/components/menu.js`, `ui/form/dialog.js` | popup menus, form dialogs; each popup and dialog takes the keyboard again on its first layout and once more after 600 ms (`ui/keyboard.js`, unless it closed or was pressed), so Herdr's and the mod's Esc reach it also as the first one after a start or after R; a popup's rows scroll by wheel and follow the keyboard, and a bar shows when some are hidden |

Herdr stores route names in its open tabs and layouts, so a route is never renamed. A route
that goes (the old lists', the rail's) is removed, never reused: the window task closes the tabs left
with it.

## The layout

`scripts/layout.js` makes it from Herdr's own `main` layout:

```
sidebar (280 px)       work, below the tab bar: detail-frame (a column)
  spaces: ticket.tree    detail-head: shell.head, 71 px, hidden while Herdr's tabs are in front
  agents: ticket.active-runs  detail-body (a row with a line between its two children)
                           center (a stack)                        panel (a column)
  footer-row (a row):        main            Herdr's tabs            side-tabs: shell.side
    sidebar-footer: Herdr's  detail-project  a column:               panel-body (a stack):
    bakers-refresh:            project-tabs: shell.left                files, changes: Herdr's
      ticket.refresh, 76 px    project-body (a stack):                 side: shell.side-body
                                 thread-stack: thread.main,            run: run-header, run-stack
                                   or the main thread's terminal
                                 project-overview: project.context
                             detail-ticket   a column:
                               ticket-tabs: shell.left
                               ticket-body: ticket.context
```

These ids are stored in layout files, so none is ever renamed.

- **What is in front** is the stack `center`'s shown child. All children live on while hidden, so Herdr's
  terminals keep running. `core/front.js` `showDetail(kind)` and `showTerminals()` are the only ways
  to change it. `followTerminals` (every 250 ms) brings the terminals when Herdr showed another tab or
  space by itself; the mod's own tab commands go through `ownRun`, which does not.
- **Your active runs** (`ticket/view/active-runs.js`) stand in the node `agents`, which keeps Herdr's id, and so the height the
  user gave it. `ticket/presenter/active-runs.js` makes the rows from what the stores hold: the tickets' active
  runs, those whose runner is online and the user's own. A row's terminal is the one with the run's number.
  The view reads nothing itself. Herdr's list of agents stands nowhere in the layout.
- **The keyboard** has rules of its own, see The keyboard. While the tree's search is typed into, the
  field takes what is given to the tree. The field takes Left and Right for its caret before any `on_key_down` hears them. So `ticket/view/tree.js`
  binds both in a key context around the field, which stands from an arrow to a row until
  the next typing or Enter.
- **The tabs of the open objects** are the list `bakers.openTabs` in `core/opened.js`, kinds and ids only; no
  Herdr tab is made for them, and Herdr keeps the list over a restart. An object is opened `lasting` (a click,
  Enter, cmd-K, a link), as the `preview` (the arrow keys) or by its own tab (`same`), and `noteOpen` puts
  it in the list. There is one preview, and the next one takes its place. `closeObject` takes an object out: the
  one in front gives way to its right neighbour, else its left, else the terminals. A kind whose selected object
  has no tab any more selects its last one that has, so nothing leads back to a closed one. An object that
  cannot be read keeps its tab, which can be closed.
- **The selection.** `bakers.selected` (a ticket) and `bakers.project` are apart. `ticket/tabs.js`
  `openTicket` and `project/state.js` `openProject` set one and show it; opening a ticket leaves the project
  alone, and the project's name in the header leads back.
- **The sidebar beside it.** `core/side.js` shows the tab chosen for the kind (`bakers.sideTab`), or
  nothing while the user keeps it hidden. It switches the panel once per change, so Herdr's own commands
  on the panel are not fought.
- **The tree's filter** opens below its button, whose place each pointer move tells (`bakers.filterAt`), and so do the
  filters that are on, below theirs (`bakers.activeFiltersAt`); before the first
  one, or the first at another zoom, Herdr chooses the place.
- **After a start** Herdr's spaces, tabs and panes arrive one after the other. The first tab
  leaves the open object in front, unless its space was never seen before (`bakers.spaces`): then the user made
  it, and it brings the terminals.
  Tabs of older versions are looked for in each space for 10 s after it came (`ticket.leftover`).
- **The panel's width** is kept for each front (`bakers.widths`), as a weight beside the middle's 2:
  Herdr changes both weights when the divider is dragged.
- **Known gap.** Herdr reports no change for the agent whose pane had the keyboard last. So Herdr's keys that go
  to that agent do not bring its terminal to the front.

### The keyboard

A hidden terminal keeps Herdr's keyboard, so what is typed would reach it, and after an overlay of the mod
Herdr gives the keyboard to nobody. So the mod has to give it, and `core/keyboard.js` alone does. The others
only report what happened: `core/front.js` what is shown, `core/areas.js` which terminals are on screen,
`core/overlays.js` which overlay closed, and how. The mod's own views take what they are given
(`bakers.keyboard`, `ui/keyboard.js`); a terminal gets it by `pane.focus`.

Each view that can have the keyboard tells so in its `init`, with a name of its own (`keyboardHolder`): the tree and
its search, the detail, the tabs above it, the project's overview, the tabs beside the object and the list of
active runs. So `core/keyboard.js` can ask which of them has it. A view that is new and takes presses has to do the same, and gets a
case in `tests/shell/keyboard-back.test.ts`. Herdr releases the handle of a closed copy, and asking it throws: that view is
forgotten.

It holds one state: `next`, who had the keyboard, or is to have it, under an overlay ("object" or
"nobody"); `due`, that it must be given also without an overlay having closed; `over`, the tree's own overlay
(its filter) with the tab and the panes that stood when it opened; and `large`, the overlay with a terminal, with the
same and what had the keyboard before it (`to`): a view of the mod by its name, or a terminal of the layout. Its id is null once another overlay took its place (K19).
Beside it stands `before`, the same from the moment the first of the open overlays opens, so that an overlay
chosen in the palette knows it too. Each rule has a test named after it
(`tests/core/keyboard.test.ts`).

On a tick, every 250 ms, the first row that fits (`decide`):

| Rule | When | Who gets it |
|---|---|---|
| K1 | an overlay of the mod is open | nobody yet; the state waits |
| K2 | the tree's own overlay closed by a key, no terminal is awaited, and no tab, pane or object was opened or chosen since | the tree, whatever is in front |
| K3 | a terminal is awaited (K11), or Herdr's terminals are in front | nobody; nothing stays due |
| K4 | it is due | the object |
| K5 | an overlay closed by a key, `next` is not "nobody", and no terminal beside the detail has it | the object |
| K6 | anything else, also a press outside that closed the overlay | nobody: it is where it belongs |

"The object" is the tree, or the detail while the sidebar is hidden or narrower than 120 px. A tab that is only gone counts as nothing opened, and so do panes
Herdr tells only after a start.

At once, when it happens, also while an overlay is open:

| Rule | What happens | Who gets it |
|---|---|---|
| K7 | an object is shown | the object; an overlay with a terminal closes, also at K8, K9, K10 and when the mod asks for a terminal (K11) |
| K8 | an object is shown for its terminal | nobody; an older wish is dropped, `next` is "nobody" under an overlay |
| K9 | Herdr's terminals are shown; or, under an overlay with a terminal, another tab of theirs; or one is chosen in cmd-K, also the shown one | the active tab's pane |
| K10 | the tree is asked for | the tree |
| K11 | a terminal is asked for | that terminal once it is on screen, within 5 s; what a closed overlay left, or was due, gives way to it |
| K12 | the terminal that has it is covered: by another terminal, or by none | the other one (K11); without one it is due (K4) |
| K13 | the awaited terminal is refused by Herdr; or the mod starts with an object in front | it is due (K4); a refusal of others changes nothing |
| K14 | the terminal of the sidebar that has it is hidden, by another tab or with the side | the object; not while an overlay with a terminal is open, whose terminal may be the same one |
| K15 | with an object in front, the active tab is gone and Herdr gave the keyboard to another pane | the terminal beside the detail that had it, else the object |
| K16 | 600 ms after an overlay opened | the overlay, unless it closed, a tab or pane was opened or chosen since, or (menus and dialogs, not the palette) it was pressed in |
| K17 | a terminal is opened in an overlay of its own | that terminal, by Herdr itself: the mod asks for nothing, as `pane.focus` refuses a terminal that stands only there and a toast would say so |

For an overlay with a terminal, K18 on the tick, before K2 to K6, and K19 at once:

| Rule | When | Who gets it |
|---|---|---|
| K18 | an overlay with a terminal closed, by Esc, by Close or with its terminal | nobody while a terminal is awaited, or when a tab or pane was opened or chosen since; the view of the mod or the terminal beside the detail that had it before the overlay, and before the palette it was chosen in, while that is on screen; else K4 to K6 |
| K19 | another overlay opens while one with a terminal is open | the new one; that with the terminal closes, as Herdr gives its terminal the keyboard only when it opens. Once the new one closed by a key, K18 applies as if it were that one; after the tree's filter K2 |

An object or Herdr's terminals shown meanwhile end K18: then K7 or K9 has given it.

These times stay, each for a reason:

| Time | Reason |
|---|---|
| `LAG_MS`, `OWN_MS` in `core/front.js` | they tell what is in front, not who has the keyboard: `layout()` lags |
| 600 ms (K16) | Herdr's own picker does the same: the first focus after a start can miss |
| 5 s for what a view of the mod is given (`ui/keyboard.js`) and for a terminal (K11) | both are stored, so one from before a restart must not act |

While a popup is open, Herdr leaves it the keyboard also when a tab is opened; closed by Esc it leaves it to that
tab.

### Live terminals

A terminal is always a block of the layout, never part of a view, and Herdr takes only whole trees. So
`core/areas.js` is the one writer: each `layout.area` says what it wants, and `shell.areas` (every
second) writes all of it at once. `thread/main.js` wants the main thread's terminal in
`thread-stack`, `ticket/terminal.js` the run (`run-terminal`) and one `run-x-<address>` per shell
in `run-stack`. Nothing here starts, ends, moves or relabels a terminal.

- **Writing the tree.** `core/herdr.js` `setLayout` runs `herdr-app do layout.set <json>` (from
  the `PATH`, else `~/.local/bin`), never `run("layout.set")`: Herdr refuses a host argument
  nested deeper than 16 levels and tells the mod nothing about other refusals. The test harness enforces
  that limit on every host call. The tree is written only when an area's terminals changed; another shown child is a
  `layout.select`. One write runs at a time, and its answer looks again, so the last wish wins. An
  answer that never comes is given up after 3.5 s.
- **What changed during a write.** The written tree is a copy from before the command ran. So what was asked
  for meanwhile (the front, its width, the panel shown or hidden) goes into the copy and is asked for
  again after the answer (`asWanted`, `putBack`, `asShown`).
- **A failed write** shows one toast, *Run area not updated* or *Main thread not updated*, with the reason. It
  is tried again when something else is wanted or the terminal's focus is asked for, never on a timer. A
  refused tree with several areas is written area by area. The place may still hold another object's
  terminal, so the view shows instead (`isRefused`): the tab Run lists the runs, the middle tells of the
  main thread. A terminal that was to get the keyboard leaves it to the object (K13).
- **The run's header** shows only with a shell beside the run. It is a tab bar: the agent's `Run <n>` first (no close), `Shell 1...` with a close
  control, the shown terminal's address and machine, Execute (only with a known folder) and Large.
  `shared("bakers.runTab")` is `{[identifier]: tab key}`, the shell's `bakers.opened` label, else its
  address; absent means the agent's tab.
- **Execute** (cmd-K, and the run's header; `ticket/terminal.js`, `ticket/exec.js`) starts the machine's own shell with
  `hc run --json --bg --no-parent --cwd <run cwd> [--on <machine>]`, labelled `bakers.exec=<id>` and
  `bakers.opened=<ms>`; a failure toasts. Then the ticket shows its tab Run with the shell, unless the user
  went elsewhere while it started. A ticket that was not in front is opened for that and gets the keyboard (K7),
  not the shell; with the ticket in front the keyboard stays where it is. Shells are found by label,
  ordered by opened. They belong to their ticket, survive ticket switches and leave when they
  end. When the run ends they keep running unseen and come back with the next run; Close or
  their own exit ends them.
- **Show agent** (G, the buttons) opens the ticket on its tab Run, switches it to the agent and gives
  its terminal the keyboard once `layout()` shows it, or drops the request after 5 s.
- **The overlay** (Large, a thread, a project's run) is a modal of its own on the same terminal
  (`openTerminal`, see Links).

## How a screen comes about

The tree, from Herdr to the pixels:

1. **Herdr** shows the block `spaces` with `props.view = "ticket.tree"`.
2. **`main.js`** looks the route's view up with `viewOf` (the `route` type of the registry) and
   runs `ticket/view/tree.js`.
3. **The view** reads the filter (`ticket/filter.js`, shared as `bakers.filter`), the readable projects
   (`project/state.js`), which are pinned (`bakers.pins`, `bakers.pinnedOnly`), unfolded (`bakers.unfolded`) and
   narrowed by their green dot (`ticket/my-dot.js`).
4. **The data** are the store's open tickets (`ticket/store.js`, loaded by `ticket/repository.js`
   through `core/api.js`). For the state Recently closed they are the server's pages, through
   `repository.query`, built from the definition `ticket/list/closed.js` by `list/query.js`.
5. **`ticket/presenter/tree.js`** narrows them by the filter, the search, the pins and the dots and gives the rows, the
   newest created ticket first, so that no change moves one; what is folded stays the user's.
6. **The view** makes plain data and callbacks of them and puts components together: `panel`, `treeHead`, and for
   each row `entryRow` or `projectRow`. It holds the state, the keyboard and the clicks, and no markup.
7. **The components** draw (`ui/components/`, `ticket/components/`). A press calls the callback they were given.
   The arrows, Enter, F, shift-F, M, N, R and the menus go to the selection (`openTicket`, `openProject`), to forms
   (`ui/form/dialog.js` with `ticket/form/create.js`) and to registered actions.

An open ticket goes the same way:
- The middle and each tab beside it (`ticket/view/follower.js`) follow `bakers.selected` and make one
  `TicketDocument` (`ticket/view/document.js`) per ticket, which takes what the store has of it. The middle has the
  store read it when needed (`store.ensure` → `repository.readTicket`, one request with
  `include`).
- `presenter/context.js` maps the ticket (its text, agent, properties, comments, runs); the middle draws the
  chosen tab of its text (`view/canvas.js`). Nothing there is written from the mod; a question is answered in
  the run (Show agent, G).
- `presenter/head.js` gives the header and the Actions menu. That menu and the keys come from `operations/`.

## Adding a component

Drawing has two places, and a view is none of them:

- **`<module>/components/`** when it names the module's things: a runner's card, the palette.
- **`ui/components/`** when it names none, or when two modules need it: then without the entity, as `entryRow`
  has a name and a title and not a ticket. Look there first; most rows, texts, panels and lists exist.

What it gets and gives:

1. **Ready data.** Texts, states, the name of a tone, whether the keys are on it. It imports `gpui`, `ui/` and its
   own folder, so no store, no presenter, no `core/` and no `herdr`: the view calls those and passes what comes out.
   What gpui keeps for a view (a focus handle, a scroll handle, a field's `InputState`) is passed in as well.
2. **Callbacks** for what a press does: `press`, `onFold`. What a press inside another one must not reach
   (`cx.stop_propagation()`) is the component's to stop, unless the view has to decide it.
3. **Named options** for each look it can have: `form: "single"`, `tall`, `inset`. No free style, and the view chains
   nothing on the result. A new look is a new option, and its name says what it is for, not what it sets.
4. **A test** where it decides something: which part it leaves out, which order, which press goes where. What it
   looks like stands in `tests/golden-views.test.ts` with the view that uses it.

```js
// ticket/view/active-runs.js
entryRow(`active-${r.key}`, {
  form: "single",
  name: r.ticket,
  title: r.title,
  dot: r.dot,
  on: r.key === this.selected,
  press: (_e, cx) => {
    this.open(r);
    cx.notify();
  },
});
```

## A list definition

```js
// ticket/list/closed.js
defineList({
  id: "closed",
  label: "Recently closed",
  query: { filters: [{ field: "closed", op: "=", value: true },
                     { field: "project_id.id", op: "=",  // the filter's project;
                       value: (c) => c.project }],       // undefined skips the condition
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

The open tickets are filtered in the store, because the tree and the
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

**Reads** happen only in `repository.js`; only the list of changes, which holds no entries, is a tool (`core/changes.js`). They go to the server's JSON:API with the
developer's own sign-in:
- `bakers auth token` (CLI ≥ 0.10.1-next.11, BAKERS-264) hands out a short-lived token;
- the mod keeps it in memory only;
- with an older CLI the same queries run through `bakers dropsh`.

One read is not JSON:API: a run's error log, `GET /_bakers-api/run/<uuid>/log/error_log` (`run/repository.js`), plain
text with the same token. JSON:API gives only its size (`error_log_bytes`), to everyone who sees the run; the text
answers 403 to who may not read logs and 204 when there is none. `bakers dropsh` has no such read.

**Writes** happen only in `commands.js`, through `bakers tools`. Changing state, freezing,
moving or cancelling a run and classifying are operations with workflow rules, not field
updates.

There is one deviation: no bakers tool writes a runner's assignment, so
`runner/commands.js` uses `bakers dropsh update`. Only the owner may change a
field, and only one the server tells (`whyLocked` in `machine/model.js`). The E2E run writes
assignment and autostart on a real server (`tests/e2e/writes.e2e.test.ts`).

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
others may write. `offer(uuid)` is the one answer to "can it be added"; cmd-K lists them (`offers`), and a
message says how it ended.

## The rules

`tests/architecture.test.ts` checks, one test each:

1. **The mod is `main.js`, the framework and the modules.** The top level is `core`, `form`,
   `list`, `machine`, `main.js`, `mod.json`, `project`, `run`, `runner`, `shell`, `thread`, `ticket`, `ui`.
2. **The framework never imports a module, and its layers point down.** core ← form, list ←
   ui. The logic (core, form, list) never imports ui.
3. **Module logic draws nothing: no gpui, no ui, no views.** Model, rules, repository,
   commands, store, state, presenter, list, form and operations import no gpui, nothing from
   `ui/` and no views. Only `components/` draws; `view/` and `register.js` put together what it offers.
4. **A module uses another module only through its public parts, never its views.** The
   public parts are `model.js`, `state.js`, `store.js`, `presenter/` and `list/`. A view
   reaches another module's view only through route names.
5. **Reads only in `repository.js` (JSON:API), writes only in `commands.js` (bakers tools).**
6. **Every route is named after its module and reaches the router.** Each module's
   `register.js` defines routes with its own prefix (`ticket.`, `runner.`, `machine.`, `project.`, `thread.`, `shell.`; `machine` has none today), and
   `viewOf` finds a view class for each.
7. **Every route is `menu`, `dialog` or named after a domain module.**
8. **Only `core/router.js` opens a bakers overlay.** No other file calls `openOverlay` with
   `mod: "bakers"`; they call `openRoute`.
9. **No `routes.js` exists.** Routes are defined in `register.js`.
10. **The framework names no module,** not even in strings or comments. `run` is left out: the word is an everyday one.
11. **The shell imports no other module.** It draws what they contribute through the registry.
12. **One registry.** No file other than `core/registry.js` exports `define…` or `register…`,
    except each `register.js` (`register`) and `main.js` (`registerAll`). `define(` is called
    only in `register.js`. `list/registry.js` and `form/registry.js` are gone.
13. **There is one mod.**
14. **The mod says runner.** The word "conductor" appears only in names the server owns.
15. **`project/` imports neither `ticket/` nor `runner/`.** What they add to a project comes
    through the registry.
16. **`run/` imports only `core/`, and its `status.js` is its own.** Tickets and threads import `run/`, never the
    other way round; they get a status from `run/state.js`.
17. **Views, `register.js` and `main.js` hold no markup.** From gpui they take only `InputState` and `ScrollHandle`,
    which hold state; nothing from `ui/theme.js` or `ui/tokens.js`; and they call no method of an element, also not on
    what a component gave them. The names of the methods come from `types/gpui-kit.d.ts`. One exception: `main.js`
    extends gpui's `View`, since Herdr starts a mod by that class; it draws nothing itself. `PopupList`, `Menu` and
    `Fields` are components that keep state.
18. **A module's component imports only gpui, `ui/` and its own folder,** and no other module uses it.
19. **A presenter names no look:** no color, no picture, no size. It names a state or a tone, and the component knows
    what that looks like.

`tests/markup.ts` holds what 17 to 19 look for; each is also tried on samples that break it. It reads the text, so some
things pass, and a review has to see them: in a view `.map(fn)`, `.focus()` and `.value()` on what a component gave it
(our lists and fields have these too; what `fn` calls is found), a method whose name is put together as it runs, and
one taken out of its element first (`const { px } = el`); in a presenter a color by its word (`"red"`) and a number
under a short name (`w`, `h`) or one that says nothing of a look.

## Errors

`core/errors.js` sorts every failure into one kind, and every layer reacts the same way:

| kind | what the user sees |
|---|---|
| `offline` | `offline` in the refresh at the foot of the left column, the message in its tooltip and inline with Retry |
| `api` | the API chip in place of a section the CLI cannot serve |
| `invalid` | the error at the field; the form stays open |
| `denied` | the server's words in the form |
| `conflict` | a warning once; sending again goes ahead |
| `failed` | the CLI's or the server's words, with Retry where it makes sense |

## Where state lives

- **Per window, in memory:** the readable projects (`project/state.js`), the open tickets of
  every readable project, the workspace catalogs and the signed-in user (`ticket/store.js`), the runners and their starts and
  stops (`runner/store.js`), the machines (`machine/state.js`), the open project's detail
  (`project/detail.js`), its threads (`thread/store.js`), the error logs of the open ticket's runs (`run/store.js`;
  never in shared state, a file, a notice or an error's words)
  and the token and the CLI's version (`core/api.js`). All are created on first use, never at module top level
  (Herdr's `AGENTS.md`).
- **Shared between copies (`setShared`):** identifiers, counts, times and flags, and one message.
  - What is open: `bakers.openTabs` (the tabs of the open objects), `bakers.selected` (the ticket), `bakers.project` and `bakers.projectAt` (the project,
    and when it was last opened), `bakers.detail` (the kind shown last), `bakers.front` (what was asked for
    in the middle, and when), `bakers.panelTicket` (the identifier and state of the ticket shown; the
    E2E test reads it).
  - The tree: `bakers.unfolded` (the unfolded projects), `bakers.filter`, `bakers.filterAt` and `bakers.activeFiltersAt` (where its two dropdowns open), `bakers.pins` (the uuids of the
    pinned projects), `bakers.pinnedOnly` (whether only these show), `bakers.myRuns` (count and
    identifiers of My runs, and `updated`, the time of the last full read).
  - The layout: `bakers.widths` (the panel's size by front), `bakers.sideTab` (the chosen tab by kind),
    `bakers.leftTab` (the same for the tabs above its content), `bakers.sideHidden`, `bakers.panelShown` and `bakers.panelHiddenAt` (the
    panel's child asked for last, and when it was hidden), `bakers.keyboard` (who shall take the keyboard),
    `bakers.focus` (the terminal that shall get it), `bakers.runTab` (the shown shell by ticket).
  - The threads: `bakers.conversations` (each project's main thread, so that it stays the same one until it
    ends), `bakers.threadGroups` (which of the groups `active` and `resolved` are open, for all projects).
  - `bakers.spaces` (the ids of the spaces seen so far).
  - What happened: `bakers.fieldNote` (a saved field's outcome: ticket, field, the message shown there and
    when), `bakers.catalog` (the workspace whose catalog landed last, and when; it redraws the copies),
    `bakers.machineIds` (the `machine_id` by Herdr machine name), `bakers.sshNames` (the `bb-` name by
    machine uuid, as in `~/.ssh/bakers-machines`), `bakers.machineAdds` and `bakers.runnersAt`
    (counters that redraw the copies). `bakers.preview` was an older version's: do not use the name again.

  No other ticket content.
- **Per copy:** a view's own state, such as the selection, the page and a form's values.
- **Who loads:** module state is shared by every copy, but a copy's tasks end with it.
  Herdr ends a closed overlay's tasks, so a load started there may never answer. After a choice or a
  change an overlay therefore asks, and a copy that stays reads (Who loads, and when). What an
  overlay itself shows it reads itself (a picker's choices, `store.peek`). An action that goes on after
  its call (*Execute*, a period of the figures) is defined with `lasts: true`: `perform` then leaves it to
  the status block. The palette and the field
  picker also call `ready()`, which starts the first load of the tickets when no copy has begun it;
  one stranded that way ends at the 30 s deadline.
- **Dialogs never wait for the tickets load:** a dialog is a copy of its own, and a load it
  would share may belong to a copy that is already gone. A form takes what it needs from its
  props, the store's cache, the project list (which the tree, the palette and the window task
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

Tickets, runs, comments and threads are read because something changed, because they are opened, because the
developer came back to the window or pressed Refresh, never on an interval. Everything goes through `core/stale.js`:
`invalidate(type, id?)` notes what is stale, and the window tasks `shell.reads` (every 250 ms, local) and
`shell.asked` have it read. Only the runners, the machines and the project's own data keep reads of their own
(`runner.load`, every minute).

| Cause | Call | Reads |
|---|---|---|
| the window starts (`ticket.refresh`, once) | none | the open tickets, their active runs, the workspace catalogs, the signed-in user, the selected ticket |
| the refresh at the foot of the left column, cmd-shift-R, *Refresh* in cmd-K, R in a project (all `refreshAll`: nothing while a full read is noted or open); R and Retry in the tree | `invalidate()` | the same, the user only while unknown; the project in front and its threads; the runners; Recently closed starts over |
| the window goes from inactive to active (`shell.back`, `core/back.js`), at most once in 10 s; a return sooner is skipped | `written()` | what changed |
| a runner touches `.bakers/ui-refresh` in a checkout on this computer (`runner.signal`) | `written()` | what changed |
| a run's or a thread's terminal starts, ends or stops working, on any connected machine (`ticket.watch`, `thread.watch`) | `written()`; for a run also its ticket | what changed; that ticket |
| 3 s and 10 s after a start or an end that the server does not confirm yet | `invalidate("tickets", id)`, `invalidate("threads", project)` | that ticket; the project's threads |
| 3, 10, 30 and 60 s after a thread was reopened, until its new run has its terminal or has ended | `invalidate("threads", project)`; with something else in front it is marked | the project's threads, then or once it is opened again |
| a change made in the mod | the same | that ticket; the project's threads |
| a ticket created in the mod | the same; `invalidate("tickets")` when the answer does not name it | that ticket; what changed |
| a ticket selected and not read since the last refresh, or marked; Retry in the ticket | `store.ensure(id)`; Retry: `invalidate("tickets", id)` | that ticket |
| a run unfolded in the tab Run, which the newest one is by itself when it failed, also while the ticket is open; Retry there | `readLog(run)` (`run/store.js`) | that run's error log, if the ticket's read told that it has one |
| the modal Spaces of a ticket not read since the last refresh, as it opens or while it is open; a failed read is tried again when it opens or after a Refresh | `invalidate("tickets", id)` | that ticket |
| a project in front whose threads are unread, stale, or failed before it was opened again (`thread.opened`) | `invalidate("threads", project)` | its threads |

- **A round** (`written()`, or a type without an id) begins 250 ms after the first cause, so that several become one.
  One round is open at a time; what is noted meanwhile makes the next. A read that does not answer ends as a failure
  after 30 s. A single entry and a full read do not wait for a round.
- **Only what is on screen is read:** the open tickets and their active runs (`claimed`, `running`) always, comments with a ticket in front, threads
  with a project in front. The rest is marked and read when it is opened.
- **What changed** tells the server's numbered list (`core/changes.js`, the tool `bakers_change_list`): a round sends one
  question with the last number and gets the uuids of what was added, changed or deleted, of every type. Only those are
  read, and a round without any reads nothing. The number moves once all of it was read, so a failed round is asked for
  again, and a type whose last read failed is read with the next signal in any case. The number is first asked for
  beside the start's load; the round after that still asks by time, since the load may have begun before the number.
  When the server answers that its list can not tell what was missed (after an update of the server, after 30 days),
  everything is read in full. The question goes through the CLI, about 1 s.
- **Ended runs** are many times as many as the active ones, so only a ticket's own read brings them (its tab Run, its
  Spaces dialog). An expired run has ended, although the server may leave it open. A round names the runs that ended: a
  ticket read before that lacks one, or has it as it was before its end, is stale, also when its row did not change. The
  open one is read at once, another when it or its Spaces dialog is opened.
- **Error logs** are read for no list and not at the start, and with a ticket only when its newest run failed. The ticket's
  own read and a round tell the size, so a log that lands after the run's end is noticed too. An ended run's log is read
  once while the ticket is open; that of a run that goes on again when it is unfolded and once it has ended. A failed
  read waits for Retry or for the run to be unfolded again. One without an answer fails after 30 s (`run.watch`).
  A text read before stays below the failure.
- **By time** is asked when the server has no such tool (then it is tried again with a full read), the question failed or no
  number is known: `changed >= <Unix seconds>`, 60 s before the newest time the server told, since a
  write can become visible after a later one. The app's own clock is never used. What comes twice changes nothing: rows
  are compared, and only one that differs is replaced and redrawn; the others stay the same objects.
- **What is gone** (deleted, or moved out of your projects) is named by the list and leaves with the round, on screen or not.
  By time nobody tells; then it leaves with a full read.
- **What a ticket blocks** is a search of its own (`readBlocks`) beside the read of an opened ticket, and only there.
  The ticket does not wait for it: until it answers, Blocks shows what was known, or that it loads. When it fails or does
  not answer in 30 s the ticket counts as read and the row Blocks says why. A round that brings a related ticket with
  another state or title, or one that begins or ceases to name the ticket, makes the ticket stale: the open one is
  read at once, another when it is opened. A deleted one does the same.
- **Reads that are not kept.** `store.peek(id)` reads one ticket and stores nothing: the check for a
  conflict before a field is saved, the forms that edit, and the palette for a ticket it does not
  know. So one save changes the store once, and an overlay that closes strands no read.
- **What the developer opens or types** is read then: a picker's choices, the palette's search, the
  next page of Recently closed.
- **A failure waits.** The old data stays, and it shows with Retry: above the rows, in the middle when it is
  the shown ticket's, in the list of threads. No timer tries a failed read again. The one exception is the read after a
  start, an end or a reopening: at the times above, then never. A failed entry is also read when something else asks for
  it, such as a change or a new event. When the open ticket's own read failed, the next signal reads all of it once more;
  its comments alone do not end that failure (`store.owed`). A failure of its comments alone stays until they are read, also
  when a read of the ticket that began before answers. Comments stale before a first read has answered are not asked for.
- **Changes made on the web or by others** show with the next signal, whatever caused it: at the latest when the
  developer comes back to the window, or after a Refresh. A project's own data is in no round: it comes when
  the project is opened or with a Refresh.
- **The end of a full read signals**, also when it failed or expired, so that the refresh stops turning at once. A
  round of changes turns nothing.
- **The runners' signal** (`runner/signal.js`). Every 5 s, locally, the checkouts of your runners on this computer
  are compared with the folders `.bakers` that are watched. A folder that can not be watched is tried again after
  30 s and tells nothing. Herdr ends the watches of a copy that closed, so a new status block starts them anew
  (`runner.signal.start`). A connected machine's folders are out of reach: there the terminals tell.

**The store** (`ticket/store.js`). Every list and ticket read takes a number when it begins, and for
each ticket the one that began last wins. A ticket has one read under way at a time: a change
reported meanwhile causes one more read after it. A read still open after `LOAD_TIMEOUT_MS` (30 s)
ends as an offline failure (`loadExpired`, a clock check on the tick of `ticket.watch`), which
releases who waits for it; its late answer still counts for a ticket no later read has answered. A
refresh that answers after a newer one began is dropped.

**The terminals** (`core/watch.js`). Once a second `ticket.watch` and `thread.watch` compare `terminals()` with
what they last saw. That is local data; a request follows only when a terminal with their label started,
ended or went from working to anything else. Once a minute `ticket.watch` signals, so that the ages on screen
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
  this copy, and redraws. The tree, the middle, the tabs beside it and the status block follow. What
  `fn` throws is told once in a toast and does not end the loop.
- **Herdr's terminals.** When the status of a terminal changes, Herdr draws every view that read `terminals()` again
  by itself, without a signal. Time that passes does not: for that, and for what a view keeps from an earlier
  drawing, `run.watch` signals. `poll(cx, look)` is a copy's own look at what neither tells.
- **Asking.** `invalidate()` and `invalidate(type, id)` only note the wish and signal. The window task
  `shell.asked`, the tree or the open ticket, whichever wakes first, has it read (`serveIn`). A type alone does not
  signal: nothing on screen has changed yet, and `shell.reads` finds it.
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
  picker's outcome shows at the field (`bakers.fieldNote`). Why a field was not saved is a message too when its row is
  not on screen, or leaves it within 3 s (`tellHidden` in `ticket/fields.js`, also in the window's task).
- **Known gap.** `lasting` looks for overlays only. A tab that signals and closes at once can still
  strand the read it woke; that read ends at the 30 s deadline and shows as a failure with Retry.

One-time timers do the rest: a page of Recently closed fails 30 s after it was asked for, and a
field's note goes after 10 s.

### Where a run's status comes from

Only a run has a status. A ticket, a thread and an epic show the most urgent one of their runs, as a dot and its
words. `run/status.js` decides it, `run/state.js` reads what it takes, `run/presenter/dot.js` has the words and
`ui/components/dot.js` the marks. The most urgent first:

| status | the run is active, and | mark | under the pointer |
|---|---|---|---|
| `blocked` | its terminal reports `blocked` | red disc | *Blocked · Asked a question · 5m* |
| `waiting` | the terminal rests (`idle` or `done`) for more than 10 minutes | yellow pause sign | *Waiting · idle for 12m* |
| `unknown` | it runs, and there is no live terminal here, or one that reports nothing | grey hollow ring | *Unknown · No live run terminal* |
| `working` | the terminal reports `working` | green disc with a growing ring | *Working* |
| `starting` | it is `claimed`, and its terminal is not there yet or reports nothing | three grey points | *Starting* |
| `idle` | the terminal rests for up to 10 minutes, or nobody knows since when | green ring with a core | *Idle* |

- **Which terminal** is a run's: those with the label of its ticket or thread whose `bakers.run` is its number. One
  that an earlier run left is not this run's; one without a number, from an older bakers, or while a run's own number is unknown,
  counts for the newest active run.
- **`blocked` needs no run.** The agent's own report counts while the server shows no active run. Apart from that
  a dot is there only for an active run, and for a thread only while it is `running`.
- **The words of `blocked`** follow the report's `kind`: *Asks for permission*, *Asked a question*, *Needs you to sign
  in*, else *Waits for you*. `unknown` says why there is no terminal here (`runReason`, `whyNotOpen`).
- **Since when it rests** is the first that is known of: what Herdr's `agents()` says, which lists only terminals with a
  pane; herdr-core's own time (`status_ms`), which Herdr 0.1.21 reads once as it connects and leaves as it is
  afterwards, so it counts only when it is new, as after a restart of Herdr; the look at which the change was seen.
- **The watcher** `run.watch` compares the labelled terminals every 500 ms. That is local data and sends nothing. It
  signals when a status changed or a rest passed 10 minutes, so every view with a dot follows without a timer of
  its own. A terminal that is gone is remembered while its machine is away, and for ten looks
  after that, since Herdr calls a machine ready a moment before it lists its terminals.
- **One terminal of several.** `runTerminal` (`ticket/terminal.js`) prefers the one that reports `blocked`, so the
  header, Show agent (G) and the run area are about the same agent.
- The mod posts no toast for it: Herdr posts its own.

## Tests

The tests mirror the structure:

| folder | what it proves |
|---|---|
| `tests/core/` | the CLI call, the JSON:API transport (token, 401, dropsh fallback), the normalizer against a real `bb_ticket` read, error kinds, the registry, the tab model |
| `tests/form/` | the form handling |
| `tests/list/` | the list engine: filters, derived filters, exposed filter, sort, group, pager, server query |
| `tests/ui/` | generic drawing; that no component writes a color, size or gap by hand (`fixed-values.test.ts`) |
| `tests/tokens/` | the generator, that its output is current and the copy unchanged, 4.5:1 for every text |
| `tests/ticket/` | store, presenters (pure), list definitions, form definitions; `view/` drives each route over stubbed Herdr and a JSON:API test server (`tests/fixtures/jsonapi-server.ts`), pins the frames' copy and px, and ties clicks and keys to Herdr commands and bakers calls |
| `tests/run/`, `tests/runner/`, `tests/machine/`, `tests/project/`, `tests/thread/`, `tests/shell/` | the same for those modules |
| `tests/golden-views.test.ts` | what every route draws, in its telling states, as text: each element with its calls, and what a hover draws. A refactor never rewrites the snapshot; a change of the look does, and its diff shows what changed |
| `tests/architecture.test.ts`, `main.test.ts`, `install.test.ts` | the rules, the router, the layout transform and installer |

## Outside the mod

`design/` holds the unchanged copy of the Designbook's tokens and our mapping; `scripts/tokens/` makes the
themes and `ui/tokens.js` from them. How to change a value: [design-tokens.md](design-tokens.md).

`scripts/install.ts` syncs the mod into the Herdr home (it removes files the repo dropped and keeps
Herdr's generated `gpui-kit.d.ts` and `jsconfig.json`), writes `layouts/bakers.json` with
the pure transform `scripts/layout.js` (the blocks carry the shell routes), and merges the
keys. It copies the two themes to `themes/` and names them in `settings.json` when no theme is named there. If `herdr-app status` answers, it quits Herdr first and starts it again last: a running
window saves its in-memory layout over the file, and every copied file would hot-reload the mod.
