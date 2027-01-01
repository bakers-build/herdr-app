# Redesign: header, Actions, two columns, tree (HERDRAPP-75)

Status: decided by the run under the ticket's label `human-review`. Choices made here are marked **Call**.

## Intent

The app shall look and read like the 25 boards in `design/redesign/`, each light and dark. Today a ticket's title, state,
actions and fields are spread over the middle and the side. The boards give one header for the open object, what it says
on the left, what belongs to it on the right, and a quiet tree.

**The boards decide** sizes, spacing, order, texts, icons and states. The ticket decides where it differs from them: *My runs*
at the bottom right goes, and the pencil line on "Projekt, Threads" is no design.

## Acceptance criteria

AC1 to AC11 of the ticket as its qualification comment `27d8e7b5-aa66-4ed7-80b4-cf9e8e4a3b02` rewrites them, and that
comment's AC12 to AC14. That comment decides.

## Non-goals and anti-goals

No function the boards do not show, no Storybook, no change to bakers or Herdr, no child tickets. It fails if:

- the header or a column lies over the user's own terminals, or one of them stops or loses its pane;
- a command or key that worked before does nothing now and the handoff does not say so;
- an update needs a step by hand, or loses the user's widths;
- a board differs from the window for another reason than "Herdr cannot draw it", or a difference is not listed.

## What was tried

On 2027-01-01 with a throwaway copy in the pinned Herdr 0.1.21 (core 0.1.23, Linux, 1440 x 900 and 1100 x 700), and against the
seeded bakers server.

| Tried | Result | Consequence |
|---|---|---|
| a column around the row of `center` and `panel`, a 71 px block on top | it spans both columns, inside Herdr's rounded sheet, at both window sizes | the header is one block |
| `layout.hide` of that block when Herdr's tabs come to the front | the terminals get their whole area back; a counter in a hidden tab went on (22, 112, 127) | AC4 holds; cw need not be asked |
| `resizable: false` on the block, then `layout.resize` and a drag | **refused by neither**: Herdr stored 160 px | not enough |
| `resizable: false` on the **column** | a drag stores nothing, the block stays 71 px; the command `layout.resize` is still obeyed (measured again while building, both window sizes) | this is the form to use; the command is the user's own doing |
| `bakers/statistics/project_overview?project_id=…&filter[period]=month` | `created_tickets`, `closed_tickets`, `runs_per_ticket`, `job_rating` (unit "of 5"), periods day to year and all | the Statistics board has a source |
| the same on the prepared test server | HTTP 500 until `drush cr`: its plugin cache is empty | `tests/server/prepare.ts` rebuilds the cache |
| tickets of the type `epic`, children by `parent_id.id` | both filters are answered; the web counts a closed child as done (`WorkStateItemList`) | the Epics board has a source |
| `open_tickets` of a project | not in the JSON:API answer | counted from the open tickets in memory |

## Design

### Layout

```text
sheet (row)
  detail-frame (column, resizable: false)
    detail-head        71 px, hidden at first          shell.head
    detail-body (row)
      center (stack, weight 2)
        main                                             Herdr's tabs, untouched
        detail-project (column, resizable: false)
          project-tabs 36 px                             shell.left {kind: project}
          project-body (stack)   thread-stack | project-overview
        detail-ticket (column, resizable: false)
          ticket-tabs 36 px                              shell.left {kind: ticket}
          ticket-body                                    ticket.context
      panel (as today)
```

An older Herdr layout without `sheet` gets the same nodes in `work-body`. Existing ids stay; `detail-ticket` becomes a column.
`run-header` stays, hidden unless a shell runs beside the run: no board shows it, and only then does it say something.

`core/front.js` shows and hides `detail-head` with what is in front, in the same tick as the panel, also in a tree copied from
`layout()` (`asWanted`) and asked again when a tree landed late (`putBack`).

**Update (AC12).** The installer compares the installed file: with `bakers-rail` it forgets the clicks it forgets today; without
`detail-frame` it also forgets those on `thread-stack`, `project-overview`, `detail-project` and `detail-ticket`, whose parents
changed. All others stay, and so do the widths in `bakers.widths`. A second install finds `detail-frame` and changes nothing.

### Actions dropdown (first, and shared)

`ui/components/actions-button.js`: the button *Actions* with a chevron; it opens the existing menu right-aligned below
itself, 240 px wide (the filter's look). `MenuItem` gains `keys`, `danger` and `reason`: an item with a reason is off, is skipped by the
arrow keys and says the reason below its label. Up, Down, Enter and Esc work as in every menu.
**Call:** the key `A` opens it while the tree or the detail has the keyboard, as does the command *Actions...* in cmd-K, since
Herdr gives a button no focus.

- Ticket: Edit... `E`, Change state..., Move to... `R`, Copy identifier `Y` | Show agent `G`, Restart runs..., Cancel run... |
  Freeze... `F`, Cancel ticket... `X` in red. *Spaces...* is not on the board; it stays in cmd-K.
- Project: New ticket `cmd-shift-N`, New thread | Open on the web.
  *Spaces...* of a project is in cmd-K alone, for the same reason.

### Header

`front.object` gains `head(id)` and `actions(id)`; both return data, so the shell draws them and names no module:

```js
/** @typedef {{ parent?: { label: string, action: any[] }, name?: string, dot?: Dot | null, title: string,
 *   state?: string | null, facts: { label: string, value: string, mono?: boolean }[],
 *   links: { label: string, url: string }[] }} Head */
```

First row: project `/` identifier, dot, title, Actions. Second row: state, Type, Recipe, links on the right; a project has Group and
Ticket key. A part without a value is left out. The title is cut with "…" and its whole text is the tooltip; nothing else shrinks.
While the object loads, the header shows what the tree knows of it. A click on the project opens it; on the state, *Change state*.
**Call:** every link of the ticket stands in the header in its order, merge requests first; what does not fit is cut from the right and is
in cmd-K.

### Left tabs

The registry type `left.tab` `{ of, order, label(id), route, shown?(id), child }`; `core/left.js` gives the tabs of an object, the chosen one per
kind (`bakers.leftTab`) and the next one. `shell.left` draws the strip with the component the right strip uses too.

- Ticket: Description (with Acceptance criteria), Plan, Summary. Plan and Summary only when there is such a comment. `D` goes to the next.
- Project: Conversation (the main thread's terminal, as today), Overview.
- **Call:** Spec, Test plan, Review and older plans are read under Comments; Activity is on the web only. No board has them.

The ticket's text is read-only: no edit in place, no *Edit...* of a section. Title and description change on the web.

### Right tabs

- Ticket: Run, Properties, Comments with its number, Testing (only when ready to test, as today).
- Project: Threads and Runs with their numbers, Properties.

**Properties** shows the board's rows in the board's order: Assignee, Reviewers, Type, Priority, Labels, Epic, Estimate, Spent; Run:
Runner, Agent, Recipe, Frozen; Code: Branch, Target. Assignee, Reviewers, Type, Priority, Labels, Runner and Recipe open the picker, and
say *Saved* or why not. Epic, Estimate and Spent are not chosen here: Estimate and Parent are in *Edit...*.
**Call:** *Blocked by* and *Origin* have no row on any board. *Blocked by...* becomes a command of the ticket in cmd-K and
opens the same picker; *Open origin* stands there when there is one. Setting an origin is left to the web. *Edit...* opens for a done or
cancelled ticket too, with only Estimate to change, since the server still takes it.
**Call:** a machine Herdr does not have is offered in cmd-K (*Add <machine> to Herdr*), no longer under Properties.

**Comments, Runs, Threads, Testing** are rows of two lines with a rule between them, as drawn. A thread that waits has *Start* and
*End*, one that runs *End*; *New thread* stands below.
**Call:** the conversation is not in Threads and not in its number, as on the board: it has its own tab. *End conversation...* is in
cmd-K.

**Overview.** Statistics with a period (Today, This week, This month, This quarter, This year, All time; default This month), Epics, Description.
`project/repository.js` reads the figure and the epics. Open tickets are counted in memory.
Epics are the open tickets of the type `epic`, the last changed first; progress is the closed children
out of all, as on the web. An epic's dot is the strongest of its children's.
Each part has its own failure and Retry, like the environments. They are read when the project opens, when the period changes and on Refresh;
no timer. A figure without a value shows "–". A reader without the right sees no Statistics.

### Tree

On top only the search and *Filter*. The filter's menu: State, Label, Type, Mine, My runs, Project. **Call:** while a filter is on, the
button is drawn as selected with the number of its kinds, and the menu gets *Clear*; the chips and the line with the count go.

- Project row: a 28 px tile, name, badge, `+`. The badge has the open tickets and, after a green dot, the tickets with an active
  run; without one that part is missing. `+` always shows at an unfolded project, at others on hover or while the row is the
  keyboard's. It opens *New ticket* with that project chosen.
- **Call:** the tile holds the initials. Herdr draws pictures only from the app's own files, and writing there reloads the mod, so
  an uploaded project picture cannot be shown. This is listed as a difference.
- Ticket row: identifier and dot, title below. The dot is red when it needs you, green when a run is active, else missing.
- **Call:** epics are no rows and count in no badge and not in *Open tickets*: the boards leave them out. Overview, the search, the filter
  *Type: epic* and cmd-K lead to them.
- Keys stay: arrows, Enter, `/`, Esc, `N`, `R` refresh. `R` also refreshes with a project in front; on an open ticket it is *Move to...*.

The status bar shows only "updated 1m ago". *My runs* is a value of the filter and the command *My runs on or off*.

### Dialogs, palette, menus

Same functions as today, in the boards' sizes, words and order. Their heights follow their content; the board's height is the check.

### Look

Two colors of our own come from the Designbook: `run_running` and `run_attention` (`semantic.color.run-*`). The ring of a running dot stands
still if Herdr has no animation. All other values exist as tokens; a test compares every color of the boards with them.

### What moves (for the handoff, AC10)

| Was | Now |
|---|---|
| `+`, `...`, Refresh in the tree's head | `+` at the project, `N`, cmd-shift-N; `R`, cmd-K |
| My runs button and count, status block | Filter, cmd-K |
| title and description in place, *Edit...* of a section | on the web |
| documents Spec, Test plan, Review | Comments |
| Execute, Large in the run's header | cmd-K, and the header once a shell runs |
| estimate in place, labels' × and `+` | *Edit...*, the Labels picker |
| Blocked by, Origin | cmd-K; setting an origin on the web |
| *Add <machine>* at the runner and in the project's Properties | cmd-K |
| the conversation's row in Threads, its *End* | the tab Conversation, *End conversation...* in cmd-K |
| epics among the tree's tickets | Overview, search, filter, cmd-K |
| Activity | on the web |
| fold of the project's overview, its `...` | the tab Overview, *Actions*, cmd-K |

## Proof

**Data.** `tests/contract/shop.php` builds the boards' world (workspace with the group Acme Inc; acme-api, acme-shop, customer-portal-frontend;
SHOP-41, 56 to 60, the epics 40, 52, 33; comments, threads, runner, figures 9, 12, 1.4, 4.3) for a user of its own, who sees nothing else. Only the
shots run it, after the container started, so the window tests keep their data.
It has two steps: "Projekt, Runs" shows a user without a herdr-core runner and a conversation, so that board is shot after the first; the second adds both.

**Shots.** The scenes follow the boards: 11 windows and 13 cut to the board's size around their overlay, light and dark. A scene names its `board`; the page
shows board and window side by side above the before and after. Scenes no board has stay when commands or keys reach them.
Herdr's own parts (its sidebar's head, Agents, tab bar, *This computer*), ages and the text of an agent's terminal are named as differences
where they do not match.

**Tests.** Rules and data by unit tests against the stubbed Herdr; the server's answers by the contract test; header, terminals, tabs, update and keys in
the real window.

## Left to the builder

Names inside a file, the split of views into files, which shared row component serves the lists, and the order of reads.
