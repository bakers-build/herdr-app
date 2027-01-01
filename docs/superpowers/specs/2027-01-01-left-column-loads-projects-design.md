# The left column loads only the projects (HERDRAPP-76)

Status: proposed by the plan run on 2027-01-01. Points marked **cw** are cw's words. Points marked **Call** are the
planner's; cw confirms or changes them in review.

## Intent

**cw:** "Only the projects, and the tickets are loaded only when a project is unfolded." And: "Why do we need all runs?
Only the active ones should come, in general. Nobody is ever interested in all of them."

Today the start reads 172 tickets and 1809 runs in 41 requests and about 9 s before the tree shows anything.

## Acceptance criteria

AC1 to AC14 of the ticket's description, as extended by cw after the qualification (comment `f65e8048`). From the
qualification (`230c93c8`) three things still hold:

- **AC1:** the one-row read of the newest change time of the tickets is allowed at the start.
- **AC8:** with a filter on, Refresh also reads its matches.
- **AC15** (there AC14): the fitting window tests pass locally; shots show the loading, empty and failed line.

## Goals

- The projects show as soon as their own read has answered.
- What is read follows what is unfolded, opened, searched or filtered, and nothing else.
- No number, dot or row is shown that the app does not know to be right.

## Non-goals

Changes to the server; numbers before unfolding; the threads' runs (see *Calls*, 1); the look of existing rows.

## Anti-goals

- A `0` or an empty project where nothing was read.
- One failed project that blocks the others, or a failure nobody sees.
- A hidden full load: by a filter, a signal or the window's start.
- A project read twice because two copies of the mod, or a click and a key, asked at once.

## What the store holds

`store.tickets` stays the one list of held tickets. A ticket is held for one of these reasons, and leaves when the last
one goes:

| Reason | Until |
|---|---|
| its project was read | it closes, moves away or is deleted |
| it is the selected ticket | another one is selected |
| it matches the filter that is on | the filter changes |
| the search found it | the search changes |

**Held is not read.** Each project has a state of its own: unread, loading, read or failed. Only a project that was read
has numbers and a complete list. A ticket that is held for another reason never makes its project count as read.

**Who wants a project read:** the unfolded ones (`bakers.unfolded`), the project in front in the middle, and the one
the filter names. Wanting is idempotent: only an unread project begins a read. A failed one waits for Retry, Refresh or
the next signal, as every failure does today. Retry reads its project also while that is folded. Fold and unfold again reads
nothing. The arrow keys open every row they pass as a preview, so a project in front counts only after 300 ms (**Call**).

**One project read** is two requests at the same time: its open tickets, and the active runs of its tickets. Each
project is read, fails, expires (30 s) and is retried on its own. The existing rule stays: for each ticket the read
that began last wins.

**Refresh** lists the projects, and reads the selected ticket, the catalogs, every project that was read or failed or
is wanted, and the filter's matches. Old rows and numbers stay until the new ones land. It
is over without waiting for the projects, so that one that hangs holds up neither R nor cmd-K. A project that is
loading then is read once more when its read has ended.

## Only active runs

- Active is `claimed` or `running`. One constant says so; the runner module already asks that way.
- The server filters. `activeRun` and `runOwners` check the state, not `closed`, so `expired` counts as ended.
- A run that ends leaves the store: whenever the active runs of some tickets are read, the answer replaces what those
  tickets held, also with nothing.
- The tab Run shows the active run with its facts, and why its terminal is not here; else `No active run`.
- **The Spaces dialog** reads the folders itself when it opens and after a Refresh: the runs of that one ticket that have
  a folder. It shows the same rows as today. What it reads stays out of the store.

## Signals

- A round asks for what changed only among the held tickets, by uuid, and for new ones in the projects that were read. So
  one that moved to another project leaves, whether the server names changes or is asked by time.
- **Runs:** the round reads the active runs of the same tickets anew, all of them. There are few (45 today in all
  projects), so that is usually one request, and no ended run is ever asked for. It replaces asking which runs changed.
- A round does not wait for a project that is loading: that one is read once more after its read, so no change is lost.
- With nothing read and nothing held a round sends no request for tickets or runs.
- A terminal that starts or ends has its ticket read only when that ticket is held.
- With a filter on, a round that names a ticket or a run, and every round by time, asks for the matches again.
- **Recently closed** is the server's list over all projects. While it shows, a round takes closed and reopened tickets
  of every project, as today, and holds none of them. Once it was left, it is read anew when it is chosen again.

## The tree

- All readable projects are listed, by name. Below an unfolded one stand its tickets, or one line:

| State | Line |
|---|---|
| not read yet, also when a ticket of it is held | `Loading tickets…`, below what is held |
| read, no row | `No open tickets` |
| failed | the reason, with `Retry`; also below a folded project, for a failure nobody sees is none |

- The lines are no stops for the keys. The cursor is kept by what it stands on, not by its place.
- **Search** finds project names and held tickets at once. 300 ms after the last key the server is asked for open
  tickets whose identifier or title contains the text, in all projects, unless every project was read or a filter is on.
  Meanwhile: `Searching…`. At most 50 by identifier and 50 by title come; when one of them is full, the last line says
  `Only the first 50 matches are shown. Type more to narrow.`
- **Filter.** State, Label, Type, Mine and My runs ask the server for the matching open tickets of all projects, then
  for the active runs of those; My runs asks for the runs first. The client applies the same filter to the answer, so
  the server only has to leave nothing out. The kind Project reads that project and filters what it holds.
- **Numbers under a filter or a search** count the matches, as today, once the server has answered (**Call**). An unread
  project has none when the search found only its name, or when the 50 matches were full.
- **My runs without a signed-in user** that could be read shows nothing, as today, and does not load forever.
- **The dropdown** shows a number only where the project it would leave was read. The kind Project offers all projects.

## The other views

- **Runs and Overview of a project** read it when it comes to the front, without unfolding its row. Until then the tile
  Open tickets shows `…`, and the tab Runs says that it loads or why it failed.
- **cmd-K**, page tickets, empty field: the newest open tickets, asked from the server when the page opens, since the
  store no longer knows them. Typing asks the server for tickets whose identifier contains the text, or whose title
  contains each of its words. Letters left out within a word (`chkt` for checkout) find only held tickets (**Call**).
- **New ticket** needs no list. The created ticket is selected and read by itself.
- **Waits for its runner** (Properties) asked the full list whether a blocker is open. The ticket's own read tells that.

## Calls

1. **Threads keep reading their runs, ended ones too.** AC12 says "no request reads ended runs". The thread module reads
   all runs of the open project's threads and shows the newest, also an ended one, to say why it stopped. The
   description speaks of tickets throughout, so AC12 is read as: no request for ended runs of tickets. If cw means
   threads too, that is more work, which the plan does not hold.
2. A ticket whose project the user cannot read stands under `Other` only when a filter or the search finds it. Without
   a full load nothing else can tell of it.
3. A label or type is asked by the uuids the catalogs have for its name when every workspace's catalog was read, else by
   its name.

## Risks

- **Server filters not tried yet:** `labels.id`, `ticket_type.id`, `conductor_id.owner_user_id.id`, `worktree_path IS NOT
  NULL`. The contract test tries them first, against the real server in its container. If one is refused or leaves
  something out, that condition is dropped from the request and the client filters what comes; nothing else changes.
- **AC13** needs the live server. The plan run's machine has no connection to it: `bakers dropsh` finds no connection
  config. Both commits can be measured against the seeded server; the live numbers need a person's machine,
  and AC13 stays open until they are there.
