# Pinned projects, active filters, framed fields, relations (HERDRAPP-81)

## Why

cw changed the design "herdr-app" (boards in `design/redesign/`, version `1798835991-0017`) and asked for two things the boards do
not show: labels in the ticket's header and its relations in Properties. Part 6 (order, green dot) is cw's too. cw asked on
2027-01-02 not to be waited for: what is marked *(call)* is this run's choice and may be changed by a comment.

**Sources, in this order:** the ticket's description and comment e1355832; the boards for sizes, spacing, texts, icons, states; then
this file. Criteria: comment c615abdf (28). **Not a goal:** pins shared between computers, new filter kinds, other sort orders,
changes to bakers, Testing on the right, "My runs" at the bottom right, "updated ... ago" (HERDRAPP-83).

## 1. Pinned projects

- Shared keys `bakers.pins` (project uuids) and `bakers.pinnedOnly` (boolean). Herdr keeps shared state over a restart, as it does
  `bakers.unfolded`. A pin of a project that is gone stays stored and draws nothing; it is not pruned, since a project can be
  unreadable for a while.
- The row "Projects" stands between the tree's head and its rows: title, number of project rows listed ("Other" is no project and
  does not count), the active filters' button, the pin. With the switch on: "Pinned projects", pin filled.
- *(call)* The search looks in all projects. While text is typed the title is "Projects" and the pin stays marked as on.
- *(call)* With the switch on and no filter or search, a pinned project shows also without open tickets; else its pin would seem lost.
- Switch on, no pinned project readable: "No pinned projects. Pin one with Pin project in its Actions."
- Commands: "Pin project" / "Unpin project" in the project's Actions (above "Open on the web", as on the board; also with `A`), and
  "Pinned projects only, on or off" in cmd-K.

## 2. Active filters

- `Filter.state: string` becomes `Filter.states: string[]`. `[]` is all open; `["closed"]` is Recently closed and never stands with
  another. `currentFilter()` still reads the old `state` (`"open"` → `[]`, else `[state]`) and the next write drops it.
- "Filter" is neutral, without a number. Its first step loses "Clear": it only adds *(call, from "only adds filters")*. In State a
  value toggles and the list stays open, as the pickers of several values do *(call)*; the other kinds close as today.
- "1 filter" / "2 filters" counts kinds. It opens a popup: one line per kind, by name (Label before State, as on the board), with its
  value, an `×`, and "Clear all" below a line. Values of State are lower case with "in review", as on the board.
- A click or Enter on a line opens that kind's values (the board marks it as leading to a menu). `×`, Delete or Backspace removes
  it; the popup stays until none is left. It opens by mouse, `shift-F` in the tree, or "Active filters..." in cmd-K.

## 3. Properties

| Look | Fields |
|---|---|
| frame, arrow, empty "Select" | Assignee, Reviewers, Type, Priority, Epic |
| frame, typed, empty "Set estimate" | Estimate |
| chips and a round `+` | Labels |
| no frame, value indented by 9 px, empty "None" | everything else |

- Runner and Recipe lose their picker here: "Move to..." and "Edit..." change them. Checked in `operations/actions.js`, `form/edit.js`.
- Epic gets the existing picker `parent_id`. *(call)* Without typed text it offers the project's open epics, which the store holds.
- Estimate: Enter or leaving saves through `saveField` (same conflict check), Esc drops. An unreadable text is not sent: "Write the
  estimate like 8h, 45m or 6h 30m." After Enter the text stays for correction; after leaving, the old value returns.
- **Keyboard:** the tab gets a mark of its own (`ui/cursor.js`), as Threads has: Up and Down go through what can be changed or opened,
  Enter opens it. While Estimate is typed in, the ticket's keys do nothing.
- A closed ticket: no frame, no `+`, the reason as a tooltip. Estimate keeps its frame on a done or cancelled one: the server takes it.

## 4. Header

After Recipe the fact "Labels" with the names, joined by ", ", at most 320 px wide *(call, so that links stay visible)*, cut, all
names in the tooltip. None: no fact. The header's height does not change.

## 5. Relations

- A part "Relations" between the first part and Run: **Blocked by** and **Blocks**, one line per ticket: identifier, title, state pill.
  A click opens it. Done or cancelled: text muted. One that may not be read: "A ticket you may not see", no click. Empty: "None".
- Blocked by has the round `+` (picker `blocked_by`); Blocks has not. A refused save shows at the row, and as a message only while the
  tab is not on screen.
- `readBlocks(uuid)` searches `blocked_by.id = <uuid>`. Only `store.ticket()` (a ticket opened) calls it, not `peek`, the list or a round.
  Its failure is kept in the ticket as `blocksError`; the ticket itself counts as read.
- **Current state:** a round that brings a related ticket with another state or title, or a ticket that begins or ceases to name the
  open one as blocker, has the open ticket read again. So does the deletion of a related one.

## 6. Order and green dot

- `created` joins `LIST_FIELDS`, the ticket and the record. Order: `created` descending, then number descending, then uuid. "Recently
  closed" keeps its order. No request is added.
- The dot counts tickets by `onMyRunner`. Which projects are narrowed is module state (not shared, so not kept over a restart).
- Listed = search and filters, then the dot. The number of open tickets beside it does not change.
- It goes off when no open ticket of the project has a run of mine. *(call)* If only the search or a filter hides them, the dot stays
  with 0, marked as on, so that it can be switched off.
- Keyboard: `M` in the tree for the row's project. *(call)* No entry in Actions: the board shows that menu complete.
- Words: "Show only the 2 tickets with your active runs" (1: "Show only the ticket with your active run"), on: "Show all tickets".

## Structure

| File | Holds |
|---|---|
| `project/pins.js` | the pins and the switch |
| `ticket/my-dot.js` | which projects show only my runs |
| `ticket/estimate.js` | `parseEstimate`, `estimateText`, the refusal's words (moved from `form/edit.js` and `presenter/properties.js`) |
| `ticket/components/projects-row.js` | the row "Projects" |
| `ticket/view/active-filters.js` | the popup of the active filters |
| `ticket/view/estimate-field.js` | the typed field's state: text, base, saving |
| `ui/components/property.js` | the framed, typed, chip and plain value; the round `+` |

Views hold no markup, presenters no icons or sizes, a component imports only gpui, `ui/` and its folder (`docs/architecture.md`).

## Differences from the boards

Ticket order (part 6), Labels in the header (part 4), Relations (part 5), Testing on the left, no "My runs" and no "updated ... ago" at the
bottom right, "Active runs" in place of "Agents", project tiles with letters. The working run checks the shots for more.
