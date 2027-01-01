# One status per run (HERDRAPP-80)

Status: proposed by the plan run on 2027-01-01. **cw** marks cw's words or decisions, **Call** a decision of the
planner. The acceptance criteria AC1 to AC13 are those of the ticket's qualification (comment `99fb9a77`).

## Intent

**cw:** "So in the end the run needs a status, right?" "Yes, we need it only in the app." "We also need a waiting. That
is idle for more than 10 min." And: "Yes, a module of its own please."

One glance at a dot says which agent needs somebody. Today five places derive it, a run nobody can see is green, and a
red dot in the tree can stay after the answer was given.

## Goals

- Only a run has a status. Tickets, threads and epics show the most urgent one of their runs.
- One module derives it, one watcher signals its changes, one component draws it.

## Non-goals

Changes to bakers or Herdr, a status stored on the server, the count at a project in the tree, a toast for `waiting`, the
list of active runs (HERDRAPP-78), moving other run code.

## Anti-goals

- A green dot for a run about which nobody knows anything.
- A redraw or a request every tick while nothing changes.

## The status

Most urgent first. A run is active when it is `claimed` or `running`.

| Status | When | Mark (20 x 16 box) | Tooltip |
|---|---|---|---|
| `blocked` | the terminal reports `blocked` | red disc, 10 px | `Blocked · Asked a question · 5m` |
| `waiting` | `idle` or `done` for more than 10 minutes | yellow pause sign: two bars of 3 x 10 px, 3 px apart | `Waiting · idle for 12m` |
| `unknown` | `running`, and no terminal here, or one without a status | grey hollow ring, 10 px, 2 px line | `Unknown · <why>` |
| `working` | the terminal reports `working` | green disc, 8 px, with the growing ring | `Working` |
| `starting` | `claimed`, and no terminal yet, or one without a status | three grey points of 3 px, 2 px apart | `Starting` |
| `idle` | `idle` or `done` for up to 10 minutes | green ring, 10 px, 1 px line, with a 4 px core | `Idle` |
| none | no active run | nothing | |

- **A claimed run whose terminal has no status yet is `starting` (Call).** It was in no row of the ticket's table. The
  agent is coming up and has not reported; once bakers says `running`, silence is `unknown`.
- **A blocked terminal counts without an active run** (AC4), since it may be live before bakers shows the run. No other
  status does.
- **Exactly 10 minutes is still `idle`.** A terminal at rest whose time is not known is `idle`, never `waiting`.
- **The marks differ by shape (Call, AC8).** Red, green and the pulse stay as on the boards. Only size told a still green
  disc from the red one, so `idle` has a ring, `waiting` two bars and `starting` three points. cw sees the pictures in
  `working` before the merge.
- **Colors.** `run_running` and `run_attention` stay. New is `run_waiting`:
  `semantic.color.state-attention-mark`, the Designbook's color for a dot that says "waits for you" (light `#8F6B00`, an
  ochre; dark a butter yellow). Grey is the theme's `muted`. Each reaches 3:1 on the surface.
- **Words (Call).** Today's reasons stay as they are. `<why>` is the reason the run's row already gives (`runReason`,
  `whyNotOpen`), or `Its terminal reports no status`. The blocked time is left out while it is not known. The header's
  tooltip used to say "Claude Code needs you on vps, 5m"; it now says the same as every other dot. Agent and time stand in
  the tab Properties, whose row Agent now also says the machine: `on vps, 5m`.
- **The reason can differ by place.** The lists do not read a run's executor. So a run in orca says so in its open ticket,
  and `No live run terminal` in the tree, as the rows do today. No further field is read for it.

## Several runs and terminals

- A ticket's terminals carry `bakers.ticket` and `bakers.run` (the run's number). A terminal belongs to the active run of
  that number. Without the label, or while a run's number is not known, it belongs to the newest active run. One of another
  number belongs to an earlier run: it counts only when it is blocked. Otherwise a terminal left behind would turn a
  working ticket yellow.
- With several terminals of one run the most urgent status counts; an active run without any has its own.
- Which terminal Show agent, the run area and the overlay pick does not change: a blocked one, else the first (AC9). If only
  an earlier run's terminal is live, Show agent still opens it, as today, while the dot is `unknown` and its reason is
  the one for a run without a terminal.
- A thread has a dot only in state `running`, as today: that of its newest run, paired with the
  terminals labelled `bakers.thread` by the same rule. If that run is not active (the server is a moment behind), only a
  blocked terminal gives a dot (**Call**, the table's last row).
- An epic shows the most urgent status of its open tickets, with that one's tooltip.

## Since when

`since` of a terminal is the first of: what `agents()` says; what the watcher remembers. `idle` and `done` are one state
of rest, so looking at a done agent does not start the time anew; `working` or `blocked` in between does. The memory is
per window: after a restart of Herdr, the 10 minutes of a terminal that `agents()` does not list begin anew. A machine
that drops keeps what was remembered of its terminals. Whether `terminals()` itself has a time is checked first (plan,
Task 1); if it has, it comes before the memory.

## Structure

| File | Content |
|---|---|
| `run/model.js` | `Run`, `toRun`, `ACTIVE_RUN_STATES`, `isActiveRun`, `activeRun` |
| `run/status.js` | `WAITING_AFTER_MS`, `statusOf`, `strongest`: pure |
| `run/state.js` | the terminals of a ticket or thread, since when they rest, the status of several runs, the watcher's look |
| `run/presenter/dot.js` | a status as a dot: its name and its tooltip |
| `run/register.js` | the window task `run.watch` |

- **Call:** comment `70ea0005` proposed `run/rules.js` and `run/terminal.js`. Other modules may only import `model.js`,
  `state.js`, `store.js`, `presenter/` and `list/` of a module (`tests/architecture.test.ts`). So what `ticket` and
  `thread` need is in those, and the rule stays as it is. `state.js` passes `strongest` on.
- `run` imports `core/` only. `ticket`, `thread` and `runner` import `run`.
- `ACTIVE_RUN_STATES` moves from `runner/model.js`, `isActiveRun` and `activeRun` from `ticket/rules.js`: the status needs
  them. `since` and `runOwners` stay. `ThreadRun` goes.
- `ticket/needs.js` and `ticket/presenter/field/agent-line.js` go.
- **Rule 10, the framework names no module,** cannot hold for the word "run": it is Herdr's function and a plain verb. For
  this one module the test forbids the import path and a quoted `"run.…"` name instead.
- **The component** stays in `ui/components/dot.js` and takes `{ state, title }`, as the framework may not import `run`.

## The watcher

`run.watch` looks every 500 ms at the live terminals labelled `bakers.ticket` or `bakers.thread`: local data, no
request. It remembers since when each rests and signals once when a terminal came or went, its status, kind or labels
changed, or its rest passed 10 minutes. `done` to `idle` is no change. Every view that shows a dot follows the signal.

- The `poll` in `project/view/context.js` goes. In `ticket/view/project-runs.js` only `terminals().length` goes: the rest
  also watches which project is in front and the machines. The other polls watch other things.
- The ages move once a minute, as today.
- The comments in `core/signal.js` and the docs that say Herdr tells no change of its terminals are corrected after the
  check in a real window. The watcher is needed either way: no Herdr event marks the end of the 10 minutes.

## What people will notice

Runs on machines Herdr is not connected to, other people's included, turn from green to a grey ring. That is wanted: the
app does not know what they do.

## Risks

- HERDRAPP-79 (PR #64) changes `thread/presenter/list.js` and reads more of a thread's run. Whoever merges second keeps its
  rows and takes the dot and the type from `run/`.
- If herdr-core gets no status from agents in bwrap or a VM, those runs are `unknown`. The handoff says what was found.
- `waiting` cannot be shot by a scene without a wait of 10 minutes. The handoff names it, with one local picture taken
  with a shorter time that is not committed.
