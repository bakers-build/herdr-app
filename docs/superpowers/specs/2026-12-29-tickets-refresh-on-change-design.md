# Tickets refresh on a change; "needs you" comes from herdr-core (HERDRAPP-61)

Status: approved by cw on 2026-12-29, in the plan run. cw decided the points marked **cw** on 2026-12-29, in the ticket and in the plan run. The points
marked **Call** are the planner's.

## Intent

The mod reads every open ticket, its runs and its plans every 60 s, whether or not anything happened. It also guesses
from ticket data whether a run needs the developer, and guesses wrong. **cw:** a read happens only because something
changed or because the developer pressed Refresh, and only herdr-core says whether a run needs them.

The acceptance criteria are AC1 to AC15 of the ticket's qualification comment `88a72703-e3be-481e-a3f0-18e04f9bfa52`,
with two changes (**cw**, 2026-12-29, in the plan run):

- **AC8** (rewritten): the mod posts no toast of its own for a waiting run. Herdr already posts one, with a sound,
  unless the developer is looking at the terminal. It was "The toast comes when a run's terminal changes to waiting for
  you, once per change. Starting Herdr posts none for runs that already wait."
- **AC9** (extended): the one ticket is read when its run's terminal starts, ends, or changes from working to waiting,
  done or idle, so its state and runs are current. It was "starts or ends".

## Goals

- No ticket, run or comment request while nothing happens.
- One change costs reads of one ticket, and every view shows the result at once.
- "Needs you" appears and goes away with the agent's own report.

## Non-goals

Push from the server; `runner.load` and the reads of projects and threads; runs on machines Herdr is not connected to.

## Anti-goals

- An old value left standing after a successful save.
- A hidden retry loop: an interval by another name.
- A burst of reads when Herdr starts or a machine connects for the first time.

## What was checked

| Fact | Source |
|---|---|
| `blocked` means a person is needed (permission or a question); an agent that only stops reports `done` or `idle` | herdr-core `v0.1.23`, `crates/herdr-core/src/SKILL.md`, `status.rs` |
| a bakers run's terminal reports `blocked` when its agent waits | cw, 2026-12-29, in answer to the plan run's question; no output was recorded |
| `terminals()` gives `status` as a plain word and the agent's report (`kind`: permission, question or auth; `msg`) in `report` | `types/herdr.d.ts`, `status.rs` |
| `render` runs again whenever Herdr's live data or a shared value changes | `defaults/AGENTS.md` of herdr-app `v0.1.21` |
| Herdr itself posts a toast and plays a sound when an agent needs the person | `types/herdr.d.ts` (`notify`), `defaults/AGENTS.md` (`sounds`) |
| a promise shared by copies wakes a task, whose `cx.notify()` redraws the copy that started the task | the same file, "Keep in mind" |

Not tried in a real window: the shared promise in this mod. The first task that uses it runs the E2E test, which
drives a real Herdr window. If it fails there, work stops and this design comes back.

## Who reads, and when

| Cause | Reads |
|---|---|
| the window starts | open tickets, their runs, the catalogs, the signed-in user, the selected ticket |
| Refresh, R, the "..." entry, Retry | the same; a server list (Recently closed) also starts over |
| a change made in the mod | that ticket |
| a ticket created in the mod | that ticket |
| a run's terminal starts, ends, or stops working (waits, done, idle) | that ticket |
| a ticket selected for the first time, or for the first time since a Refresh | that ticket |

The plan comments of the list are no longer read: only the old rule used them.

- **Before a write, the check stays.** Saving a field still reads that one ticket first to find a conflict. That read
  is compared, not stored, so one save redraws once.
- **A form that edits still reads its ticket when it opens** (**Call**), because it edits against the current value.
  The cmd-K palette uses what is known and reads only an unknown ticket (**Call**).
- **A failed start waits (cw).** The list shows the failure with Retry. Nothing tries again on its own.
- **After Refresh, other tickets read earlier are out of date (Call).** Such a ticket shows its known data when it is
  selected and is read once. Otherwise the panel could contradict the list.

### A run's terminal and the server may disagree for a moment

Herdr can report the end of a terminal before the server has closed the run. The ticket is read at once. If the answer
contradicts the terminal (it ended and its run is still active, or it started and no run is active), the ticket is read
again after 3 s and after 10 s, then never (**Call**). Any active run of the ticket counts: the
terminal's label `bakers.run` is a run number, which the mod does not read. While another terminal of the ticket is
live, an end contradicts nothing. A terminal that only stopped working gets the one read.

### Machines that disconnect

The mod remembers each run terminal it saw, by address, with its status. While Herdr does not report a machine as
`ready`, what is remembered of it stays as it is and nothing is read. Once it is `ready` again, its terminals are
compared with what was remembered: only a ticket whose terminal is new, gone or stopped is read. The terminals found at
the first look at a machine, also at Herdr's start, are only remembered (**Call**). Whether `machines()` turns before
the terminals go is not documented; if it turns later, a disconnect costs one read for each of that machine's runs and
nothing else.

## The store

- `refresh()` reads everything; `read(id)` reads one ticket with its runs, their runners' owners and its comments, and
  puts it into both the list and the details. A new ticket joins the list. A closed one leaves the open lists; it stays
  in memory while selected, as today.
- **Order.** Each read takes a number when it begins. For each ticket the read that began last wins, so a slow Refresh
  never puts an old value over a newer one.
- **One read per ticket at a time.** A request during a read causes one more read after it, because the change may
  have come after the first one began.
- **Nothing new, nothing done.** A read that brings the same content does not count as a change of that ticket, so the
  panel does not read its activity again.
- **Failure.** A failed read of one ticket keeps the known value and shows the failure with Retry: above the rows, and
  in the panel when it is the shown ticket. A failure is now also shown when rows are present; today it is not.

Overlays only ask (`requestRefresh()` for everything, `requestTicket(id)` for one), as Herdr ends their tasks when they
close. The window task and the Tickets list do the reading.

## How views learn of a change

One signal in `core/`: `changed(since)` is a promise for the next change, and a version number closes the gap between
two waits. The store fires it when data, loading or failure changes. The mod's own writes to shared values that views
act on (selection, filter, chosen projects, emptied search, field note) go through one helper that sets the value and
fires it.

The list, the panel, the status block and the project views that show ticket numbers each wait in a `cx.spawn` loop,
do what the change asks of them, and call `cx.notify()`.

What the 300 ms timers of the list and the panel also did:

| Job | New place |
|---|---|
| follow the selection, filter, projects and emptied search | the signal |
| serve what overlays ask for | the signal, in the window task and the list |
| end a server list's page after 30 s | a one-time timer set when the page is asked for |
| end a load of the tickets after 30 s | the window's local one-second tick: a clock check that sends nothing |
| take a field's note away after 10 s | a one-time timer set when the note appears |

**Call:** a one-second tick in the window compares `terminals()` with what it last saw, for the starts, ends and stops.
It reads local data only, and sends a request only when it finds one of these. Herdr redraws views on such a change, but
a redraw is no place to start a read, and nothing says that a hidden window redraws; its docs do say that timers keep
running then. What views show of "needs you" is read in `render` and needs no tick.

## Needs you

A ticket needs you while a live terminal labelled with it reports `blocked`. One function answers this from
`terminals()`, and everything asks it when it draws. `deriveWhy`, `why` in the store and the plan comments go.

- **List card:** the reason line, from the report's `kind`: *Asks for permission*, *Asked a question*, *Needs you to
  sign in*, else *Waits for you*. No line otherwise.
- **Panel header:** the agent line says "Claude Code needs you", with the time since from `agents()` when Herdr knows
  it.
- **The Needs-you card goes entirely (cw),** with its buttons, its key A and the component only it used. What it did
  stays reachable: *Answer in the run* is Show agent (G, cmd-K). *Approve plan* is the state pill's menu or cmd-K,
  Change state to working, for every ticket in `plan`.
- **No toast from the mod (cw).** Herdr's own goes to the terminal when clicked. The code that watched for questions and
  worded the toast goes. The key command `open:<id>` stays.
- **Waiting for an offline runner:** a ticket in `plan` or `review` never counts (AC14).
- The age on a card and the order of My runs come from the newest run's start.

## Refresh button

*Refresh* stands in the list's header before "...". While a refresh runs it reads *Refreshing…* and is off. The key R
and the "..." entry do the same thing. The status item keeps "updated n min ago", the time of the last full read.

## Known consequences

- A plan, review or question with no waiting terminal shows only its state.
- Changes made on the web or by others show after Refresh.
- *My runs* and the counts are as last read. A run on a machine Herdr is not connected to appears after Refresh.
- Setting a parent or blocker reads only the changed ticket; the other ticket's panel shows it after Refresh.

## Left to the builder

Names, file cuts and test layout, within `docs/architecture.md` and its test. That document is updated in the same
change (AC11).
