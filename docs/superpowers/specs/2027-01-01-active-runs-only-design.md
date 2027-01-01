# Only the active runs at the start (HERDRAPP-76)

Status: proposed by the plan run on 2027-01-01. It replaces the design for loading per project, which cw withdrew the
same day. **cw** marks cw's words, **Call** a decision of the planner.

## Intent

**cw:** "It is no problem to load the tickets. Loading the runs is the problem. So only remove the many runs." And:
"Every view has to load what it needs. The ticket also needs all of its runs, for example."

The start reads 1809 runs in 37 requests and 8 s, and the tree shows nothing until they are there. 45 of them are active;
those take 1 request and 0.3 s.

The acceptance criteria 1 to 9 are those of the ticket's description (and of its comment `25ae071a`).

## Goals

- Start, full refresh and signals read the runs in state `claimed` or `running` only; the server filters.
- "Active" means the same everywhere: these two states, never `closed`. An `expired` run has ended.
- The open ticket and the Spaces dialog keep every run, from the ticket's own read.

## Non-goals

Loading per project, a loading line per project, server-side search or filter, changes to the server, the runs of
threads, the look of anything.

## Anti-goals

- An open ticket that misses a run that ended, or is read again by every signal.
- A dot or number that changes because a ticket was opened or left.

## Who reads the store's runs

| Reader | Takes them from | Needs ended runs |
|---|---|---|
| tree (dots, numbers), My runs and its sort, filter and its counts, project's Runs, Overview's dots, "waits for its runner", agent line | the row | no |
| tab Run, its count of runs and facts | the ticket's own read | **yes** |
| Spaces dialog (`presenter/spaces.js`) | the ticket's own read, asked for as it opens unless that is fresh | **yes** |
| Show agent, Properties, head and Actions of a ticket, `ticket/watch.js` | the ticket's own read, else the row; the active run only | no |
| cmd-K | the same, or a read it does not keep | no |

So the two readers of ended runs already use the ticket's own read (`readTicket`), which stays as it is. A row's `since` was
the newest start of any run; everything that uses it lists only tickets with an active run, so it is now the newest
active one's (**Call**).

## Decisions

1. **One definition.** `ACTIVE_RUN_STATES` and `isActiveRun` are used by the requests, by `activeRun` and `runOwners`, and
   by the tab Run, where an expired run no longer says `Still running`.
2. **A row holds active runs only,** also when it comes from the ticket's own read. Otherwise the open ticket's row
   would differ from every round's answer, and each signal would read the ticket again. Two reads are compared by their
   active runs too (`sameRow`): a closed ticket outside the list is compared by its detail, which has all runs.
3. **A round tells which runs ended.** It asks which runs changed in any state, as today, since that is how an end is
   noticed; it reads only the ticket, state, `closed` and end time of those. Then it reads the active runs of their tickets.
   A run that began and ended between two rounds changes no row. So a detail held, or being read for the first time,
   becomes stale when it lacks an ended run the round names, or holds it with another state, `closed` or end time (the server may close an expired run later).
   The selected ticket is then read at once, another one when it is opened or its Spaces dialog is. A dialog that is
   already open is told once, by a signal as the detail becomes stale. A detail that has the run is not read again,
   which matters because rounds by time get the same newest runs more than once.
4. **The newest change time of runs stays unfiltered (Call).** The start asks for it with one row that holds only
   `changed`. It may be an ended run's. Filtered, the first round after a start would ask from too early a time
   and get every run that ended since. Criterion 1 is read as: no list of runs without the state filter.

## Risks

- **Criterion 8 needs the live server.** This run's machine has no connection to it, and the work run's may have none
  either. The count of requests is then shown on the seeded server with many ended runs, for both commits, by a
  script that cw can run against the live one. The handoff says which numbers were measured where.
- The server filter itself is no risk: `activeRuns` in `runner/repository.js` sends the same one today.
