# Read only what changed, and a Refresh button in the tree (HERDRAPP-71)

## Why

A ticket an agent creates shows only after Refresh, and threads are read every 5 or 30 s although nothing happened. The developer wants
to see what runners and agents wrote without polling and without a full reload. A full read comes only at start and from Refresh.
The acceptance criteria AC1 to AC9 stand in the ticket's qualification comment.

Not wanted: a push from the server, changes in bakers, a second way to ask for a read, a timer that sends requests.

## What was tried (2026-12-31)

Linux, Herdr 0.1.21, the server image `php:next` (`sha256:ac3baa66…`), CLI 0.36.0.

| Question | Answer |
|---|---|
| Does Herdr report the touched `.bakers/ui-refresh`? | Yes, within about 100 ms, when the folder `<checkout>/.bakers` itself is watched: with the file ignored, with all of `.bakers/` ignored, and when only its time changes. Five touches within 250 ms came as two reports. |
| A folder that does not exist | `watchFolder` rejects at once. The runner does not signal there either. |
| macOS | Not tried, no Mac in reach. Herdr's types say it watches recursively there, ignored folders included. |
| Which folders | `workspace_root` of your own runners whose machine is this computer (`runner/checkout.js`). A run in a worktree touches the checkout's file too. |
| Can the server filter by change time? | Yes, all four types: `changed >= <Unix seconds>`. **An ISO date is answered with 200 and no rows.** |
| Does a write move the ticket's `changed`? | No. Neither a run's new state nor a comment does, so each type is asked on its own. A run's heartbeat moves the run's `changed`. |
| `claim_machine` | The server computes it from the runs, so a ticket whose run changed is read again too. |

So the fallback of AC1, reading a type again only for the open project or ticket, is not needed.

## One way: `core/stale.js`

`invalidate(type?, id?)` only notes what is stale and signals. Modules register what they can read (registry type `reads`); core names none.

| Call | Meaning | When it is read |
|---|---|---|
| `invalidate()` | everything, in full | at once, also over an open round |
| `invalidate(type)` | what changed of this type | 250 ms after the first call, all types together: one round |
| `invalidate(type, id)` | this entry | at once, beside a round: a hanging round must not hold up a save |
| `written()` | somebody wrote, nobody knows what: `invalidate(type)` for every type | as above |

- **One round at a time.** What is asked meanwhile makes one more round afterwards. A round without an answer for 30 s has failed and the
  next one may begin.
- **Not on screen** means marked stale, no request: other types, and also other tickets and projects of a type that is on screen. Opening it, or
  bringing it back to the front, reads it. After a full read what was only marked is later read in full, so what is gone disappears there too.
- **A failure** keeps the old data, shows with Retry and is not tried again. The next signal asks from the same point, so nothing is lost.
- **One clock**, the window task `shell.reads` (250 ms). It only looks at what was noted.
- **Noting the same twice is silent.** Else a view that asks while it is told of a change would never rest.
- `requestTicket(id)`, `requestRefresh()` and `requestThreads()` stay as names and call `invalidate`. For threads the id is the project, so a
  thread started or ended here is read at once too.

## What is on screen

| Type | On screen | Read when a round comes |
|---|---|---|
| tickets, runs | always: the tree, the tab bar and the My runs count draw them | the changed tickets and those with a changed run, as rows with their runs |
| comments | while a ticket is in front | its changed comments |
| threads | while a project is in front | its changed threads and those with a changed run |

Details held of other tickets are marked stale: one whose row changed is read in full when opened; for the others only their
changed comments are asked for. The open ticket is read in full only when its row changed.

## Since when

The app never uses its own clock. A full read also asks for the newest `changed` of tickets and of runs in any state (two requests of one
row each). A round asks from that time minus 60 s, since a write can become visible after a later one, and then keeps the newest time
it saw. For comments the newest `created` held does the same. What comes twice changes nothing: rows are compared, and only
a difference replaces an entry and redraws.

The comparison takes only what the list reads: a ticket read on its own knows more, such as a run's executor.

A new ticket joins the list, a closed one leaves it. *Recently closed* takes the closed ones into the rows it has, without reading its
pages again.

## Who invalidates

| Cause | Call |
|---|---|
| a runner touches `.bakers/ui-refresh` in a checkout on this computer (`runner/signal.js`) | `written()` |
| a run's or a thread's terminal starts, ends or stops working, on any connected machine | `written()`, and the ticket itself |
| 3 s and 10 s after a start or an end the server does not confirm yet | that ticket, or the threads |
| a change made in the app | that ticket, or the threads |
| Refresh, R, `...`, Retry in the tree | `invalidate()` |

The look at Herdr's terminals moves from `ticket/watch.js` to `core/watch.js`, so that threads use it too.

## The row below the tree

`updated 5m ago` on the left, the button *Refresh* on the right, a line above, below the scrolling rows. The time is that of the last full read in which
everything on screen answered; the start counts. The signed-in user's name, read after the tickets, does not count. While a full read is open the button says *Refreshing…* and is disabled. Before the
first success there is no time. The narrow tree has no row. `...` keeps Refresh.

## Calls made here

- Opening a project reads its threads only when they are unread, stale or failed; today every opening reads.
- The two late reads after a start or an end also exist for threads: a machine elsewhere signals nothing here, and the timer that hid
  this goes.
- Folders are compared every 5 s with the known runners, a missing `.bakers` is tried again after 30 s. Both are local.
- The project list and the label catalogs are read as today, on a full read only.
- If a Mac turns out not to report the touch, the terminals' events and Refresh still work. The delivery says so as long as nobody tried it.

## Changed on 2027-01-01: the server's list of changes

The server got a tool meanwhile, `bakers_change_list`: a numbered list of what was added, changed or deleted, of all four types. The user
decided to use it in this ticket. It replaces *Since when* as the first question of a round; what is written there stays the way for a
server without the tool. It also replaces the consequence that deleted entries leave only with a Refresh.

| Tried (image `php:next` of 2026-12-31 14:53, CLI 0.36.0 and 0.37.0) | Answer |
|---|---|
| `bakers tools bakers_change_list` | Works with both, in about 1 s, most of it the CLI's own start and its list of tools. |
| A deleted comment and a deleted run | Named as `deleted` in the next answer. |
| A server without a tool | `unknown tool`, exit 4, as the CLI reports every unknown tool. |
| The signal file | Unchanged in 0.37.0: it says that something was written, not what. |

- **A round** asks the list once and reads only what it names, for every type, whatever type was asked for: the number moves for all.
- **The number moves only when all named was read.** Else the next signal names the same again.
- **A read that failed is made again** with the next signal, whether the list names something or not: the failure shows until then.
- **Threads** are asked for by name only when nothing else is owed: a project marked stale, a failed read and one still open are asked
  for by time. A run may change without its thread, so its name alone has the thread read.
- **Which comments are new** the list tells only by uuid, without their ticket. So it decides whether the open ticket's comments are asked
  for, and they are asked for by time as before.
- **The first number** comes beside the start's load, which does not wait for it. The round after it asks by time once, so nothing
  new or changed falls between the load and the number. What is deleted in that second leaves with Refresh.
- **`full_read`** from the server is the one full read nobody pressed for: the list can not tell what was missed.
- **Through the CLI**, not straight to the server's MCP endpoint: that needs a session of its own, and a second that nobody waits for is not worth it.

## Changed on 2027-01-01: no row below the tree

cw dropped AC7: the left side is being redesigned and gets no Refresh button. The section *The row below the tree* is void; the row and the
time of the last full read are taken out. `R`, Refresh in `...` and Retry stay and do the full read.
