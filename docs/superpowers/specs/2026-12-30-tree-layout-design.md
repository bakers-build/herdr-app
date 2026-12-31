# New layout: tree, detail, tabbed sidebar (HERDRAPP-68)

Status: decided by the run under the ticket's label `human-review`; cw confirmed the layout itself on 2026-12-30.
Choices made here are marked **Call**.

## Intent

Projects and tickets are the way into the work, so they stand where Herdr's Spaces stood. The middle shows the open
project or ticket, the sidebar on the right its sub-objects. Today they sit in tabs and a panel, "rendered without care".

## Acceptance criteria

AC1 to AC22 of the ticket's qualification comment `a7ded548-e951-452f-b473-3d35697143d2`; that comment decides.

## Non-goals

Threads at tickets or epics; a chat design instead of the terminal; comments across a project; changes to Herdr or bakers;
child tickets (**Call**: every part changes the same layout file, so splitting it gives no part that works alone).

## Anti-goals

- Typing lands in a terminal nobody sees.
- A run or thread ends, moves or loses its pane because of what the layout shows.
- A user's own terminal or space is out of reach, or closed by the installer or the mod.
- Two writers of the layout tree: the later one brings back an old state.

## What Herdr does

Tried on 2026-12-30 in the pinned Herdr 0.1.21 (core 0.1.23, Linux, real window, real keys) with a throwaway mod.

| Tried | Result | Consequence |
|---|---|---|
| `main` (`tab: "active"`) as one child of a `stack`, a column of ours as the other | both draw; `layout.select` switches; tabs and shells go on while hidden | the detail and the user's terminals share the work area without a visible compromise; **cw need not be asked** |
| `tab.new`, `tab.next` while the detail shows | `spaces()` and `focused()` change, the stack does not, and the **hidden** pane has the keyboard | the mod must bring `main` to the front itself |
| detail to the front after a press into a shell | the hidden shell keeps the keyboard | the mod must take it: `handle.focus()` works; `focused()` still names the old pane, so it is no proof |
| `agent.focus` on the pane that `focused()` already names | nothing changes in `focused()`; only our `handle.is_focused()` turns false. A foreign popup does that too | a press is told by its place: `on_mouse_down_out` reports presses outside the tree |
| `tab.select` of the active tab | nothing at all changes | our own tab bar brings `main` to the front on the click |
| one terminal in a block and in an overlay | both live; it takes the overlay's size (21x97 to 25x106) and goes back on close; it lives on | AC14's fallback note is **not needed** |
| dragging the divider beside the stack | works as in Herdr's own layout; stored as `{px}` in `layouts/.state/<layout>.json`, and `layout()` tells it | widths can be read and kept |
| the button in Herdr's sidebar header | resizes `sidebar` to 44 px | the tree needs a narrow form |

## Design

### Layout tree

```text
root (row)
  sidebar 280 px, shown      header | spaces -> ticket.tree (weight 2) | agents (weight 1) | footer
  work
    tabs                     shell.tabs
    sheet / work-body
      center (stack, weight 2)
        main                 Herdr's tabs, untouched
        detail-project (column)
          project-overview   project.context
          thread-stack (stack)   thread-main -> route thread.main | thread-terminal
        detail-ticket        ticket.context
      panel (column, min 280)
        side-tabs 36 px      shell.side
        panel-body (stack)   files | changes | side -> shell.side-body | run (run-header, run-stack)
    status-row
```

`bakers-rail` and the old panel children `ticket` and `project` go. The ids `run`, `run-header`, `run-stack` and
`run-terminal` stay. `spaces` keeps its id, only its content changes. An older Herdr layout without `sheet` gets the same
nodes in `work-body`.

### What is in front (`core/front.js`)

`showDetail("project" | "ticket")` and `showTerminals()` are the only ways to change it. They record the wish in
`bakers.front` (`{ front, at }`). It counts for 2 s, or while a tree write is under way: `layout()` lags, and a tree written
meanwhile is a copy from before. After that, and after a restart, `center.active` as Herdr has it is the truth.

- `showDetail` selects the child and has the keyboard taken from the hidden shell: by the tree, or, when the sidebar is hidden
  or narrow, by the detail's own block (**Call**: a hidden sidebar is allowed and is never forced open). Not when a
  terminal's focus was asked for (Show agent, a click on the main thread).
- **Call:** the ticket's keys (E, X, F, Y, G, R, D, T) work once clicked into its middle or sidebar, as today; in the tree R
  refreshes, as in the lists today.
- `showTerminals` selects `main` and focuses the active tab's pane.
- The terminals come to the front when the active space or tab changes and the mod did not cause it, on a click on a tab in
  our bar, on *Open as space*, and on a press in the Agents block while `focused().pane` is set. **Call:** when the active tab only
  vanished (its shell exited), the detail stays and takes the keyboard again; a tab another program opens with focus comes
  to the front, since Herdr gives it the keyboard.
- **The way back:** the tab bar's first entry is the open object (`HERDRAPP-67`, or the project's name). It is highlighted
  while the detail is in front; a click or cmd-shift-T shows it.

Known limit, in the README: Herdr's agent keys on the one agent whose pane had the keyboard last do not bring it to the front,
because Herdr reports no change; a click on it, its tab, or cmd-K does.

### Sidebar and widths

With the detail in front the sidebar shows the tabs of its object. With the terminals in front it shows Files or Changes, per
space as today, or is hidden. **Call:** the Files and Changes buttons stay in the tab bar and bring the terminals to the front,
since both follow a terminal's folder (AC19).

Tabs come from the registry type `side.tab`; the shell draws them and knows no module. The chosen tab is kept per kind.
`bakers.widths` keeps the panel's size per front (`ticket`, `project`, `terminals`). Defaults against the middle's weight 2:
ticket 2 (half), project 1 (a third), terminals 368 px.

### One writer of terminal blocks (`core/areas.js`)

The run area's tree writing (`ticket/terminal.js`: one write at a time, given up after 3.5 s, a failure told once, no write
into a hidden place) moves into the framework and serves two areas through the registry type `layout.area`: `ticket.run` and
`thread.main`. One window task, `shell.areas`, asks every area what it wants and writes one tree.

### Tree (`ticket/view/tree.js`, route `ticket.tree`)

It belongs to `ticket`, which may read `project/state.js`; `project` may not read `ticket`.

- Rows: project (arrow, name, number of open tickets), below it its tickets (state, identifier, title cut to the line).
  A ticket that needs you says so, as its card does today. Projects by name, tickets in workflow order. **Call:** no level for
  workspaces; with more than one, the project's row names its workspace, muted, and the search finds it, as today.
- Up and Down move the selection and the detail follows, Right and Left unfold and fold, Enter opens, `/` search, Esc clears,
  N new ticket, R refresh. Without a filter or search, a project without open tickets is not listed.
- Head: search, *My runs* with its number, the filter menu (Mine, State, Label, Type, Clear), `+` for a new ticket, `...`
  with Refresh. While a filter or a search is on, a line says `<n> tickets`.
- The search matches a ticket's identifier and title and a project's name and key. **Call:** a project found only by its name
  shows all its tickets when unfolded by hand and does not unfold itself.
- State *Recently closed* lists the server's closed tickets under their projects, with *Show 50 more*.
- `bakers.unfolded` holds the unfolded projects; a filter unfolds only for as long as it is on.
- Narrower than 120 px it draws one button that widens the sidebar to 280 px.

### Project

- Overview: all the project panel shows today except Threads and Open tickets, which moved. A fold control in its header
  shrinks it to that header (`bakers.overviewFolded`).
- Main thread: own (its runner's owner is the user), not ended, oldest by creation. Live here: its terminal. Otherwise
  `thread.main` says why (`whyNotOpen`) and offers *Start* when it is new.
- Without one: *Start conversation*. It is off with `whyNoNew`'s reason; one runner starts at once, several are asked about in a
  menu. **Call:** title "Main thread", no labels, no own worktree, as New thread proposes; other settings go through New thread. On the host such a thread only reads, which stands below the
  button. A worktree is not the default because bakers ends a thread that has one and an isolating runtime.
- Tabs: Threads (rows as today, the main one marked; its click focuses the middle, others open the overlay) and `Runs <n>`
  (the project's tickets with an active run). A run's row opens its terminal in an overlay or says why not; *Ticket* opens
  the ticket.

### Ticket

- Middle: header, title, Description, Acceptance criteria, Documents, Summary, Activity. **Call:** Activity stays in the
  middle: it has no tab in the confirmed layout and tells the ticket's history.
- Run: the live terminal with its shell tabs, Execute and *Large* (overlay). Hide goes: another tab does the same. Without a
  live run, the earlier runs, newest first; a click unfolds number, step, result (the run's state), start, end and duration.
- Properties: every inspector group, same editing. Comments: all, newest last; a click opens the full text in a dialog.
  Testing: only with the label `ready-to-test`.
- `T` goes to the next sidebar tab, `D` to the next document, all other keys stay.

### Where the old places went (AC18)

| Was | Now |
|---|---|
| New ticket | `+` in the tree, N, cmd-shift-N, cmd-K |
| Refresh | `...` in the tree, R |
| Recently closed | the filter menu's State |
| the project's facts, runners, machines not in Herdr | the overview |
| Open on the web, Open as space | the overview's header |
| Show tickets | the tree: the project unfolds |
| load failures with Retry | above the tree's rows; a project's or ticket's own failure in its detail |
| Tickets tab, cmd-shift-B, the status item | the tree takes the keyboard, the sidebar shown; the status item also sets My runs |
| Projects tab, rail | the tree |
| rail button Spaces | cmd-B; spaces themselves in cmd-K, new group *Spaces and terminals*, and Herdr's keys |
| cmd-shift-T | the detail to the front, or, when it is there, the sidebar off and on |

### Update of an older install (AC20)

`layouts/bakers.json` is written from `main` as before. Herdr keeps clicks apart in `layouts/.state/bakers.json`: an old hidden
sidebar or panel width would survive. When the installed `bakers.json` still holds `bakers-rail`, the installer removes the
entries `sidebar`, `spaces`, `agents`, `main`, `panel`, `panel-body`, `run` and `run-stack` there. A second run finds no rail and
changes nothing. At its first start the mod closes tabs named `Tickets` or `Projects` that hold only its own pane; if such
a tab is the last of its space, a terminal tab is opened there first. The shared project choice (`bakers.projects`) is ignored.

## Risks

- `closed_date` and `number` of a run are known from the bakers tool, not yet read through JSON:API: a contract test comes first.
- macOS was not tried here; cw does so with `bun run try` before the merge.
- A Herdr layout switched to another one has no `center`: `front()` then says `terminals` and nothing is written.

## Amendment after the first review

cw changed AC4, AC5, AC7 and AC10 and added AC23. Where the sections above say something else, this counts:

- **Folds.** A search or a filter folds and unfolds nothing. A folded project shows its number of matches; arrows work
  and are remembered.
- **Filter.** A dropdown in two steps, State, Label, Type and Mine, then the values. What is on stands below as chips,
  each with its `×`. *My runs* is a button of its own.
- **Project.** The middle has the header, the description and the main thread. Repository, environments, runners and
  machines are the side tab Properties.
- **Tabs.** Each open project and ticket has a tab of the bar until it is closed; the arrow keys in the tree use one
  preview tab. **Call**: a click or Enter opens a lasting tab; closing the front one shows its right neighbour, else
  its left, else the terminals; closing ends nothing; the list survives a restart.
- **A press past a menu or the palette** on an agent brings the terminals; a dialog still keeps it.
