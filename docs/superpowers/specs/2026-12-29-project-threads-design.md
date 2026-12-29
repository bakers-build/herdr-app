# Threads in the project panel (HERDRAPP-58)

Status: cw confirmed the wants in the ticket on 2026-12-29. The points it left open are decided here under the
ticket's label `auto`; each is marked **Call**.

## Intent

A thread is an agent conversation in a bakers project. To hold one today, a developer has to leave the app for
`bakers ui` or a shell. The open project gets a section *Threads*: see them, start one, talk to the agent in a modal, end it.

## Acceptance criteria

AC1 to AC14 of the ticket's qualification comment `2f69b9a9-45bf-4c8e-8c76-ca30716d115c`; that comment decides.

## Non-goals

Threads at a ticket; threads of other executors; continuing an ended thread; checking aliases; showing the branch or a
kept worktree; changes to bakers or Herdr.

## Anti-goals

- A modal that opens empty, or an item that does nothing without saying why.
- An agent stopped by closing the modal.
- A failed read that looks like "no threads".

## What the server holds

Read in the bakers source at `df6d1ae` (branch `next`, 2026-12-29) and at the release `v0.36.0`. The contract test
proves it on the current server.

| Shown | Source |
|---|---|
| title, state, created | JSON:API `bb_thread/bb_thread`, filter `project_id.id`; state is `new`, `waiting`, `running` or `ended` |
| runner, its owner | its `conductor_id` with `owner_user_id`; empty once the runner was deleted |
| runtime, executor, run state | JSON:API `bb_run/thread`, filter `thread_id.project_id.id`; `null` means unknown |
| why it failed | only the tool `bakers_thread_read` (`reason`): the run's log is closed to other readers |
| a runner's executor | `bb_conductor.executor`; `null` means unknown |
| the labels to choose from | `bb_term/label` of the project's workspace |

A thread's terminal carries the label `bakers.thread=<thread uuid>`, set by bakers' herdr-core addon
(`bakers-cli/addons/herdr-core/src/index.ts`), as a ticket's carries `bakers.ticket`. No test here sees a real agent's
terminal: CI has no agent.

Writes are the tools `bakers_thread_create` (`conductor`, `title`, `labels`, `worktree`), `_start` and `_end`
(`thread`). Only the runner's owner may call them, administrators included in the refusal.

**The runs moved.** Since 0.36.0 a run's resource is `bb_run/ticket` or `bb_run/thread`; `bb_run/bb_run` answers 404. The
mod reads runs under the old name in two places, so against this server the active runs, My runs and Cancel facts fail
today, and the CI job `contract` is red without any change of ours. AC13 and AC14 need those reads. **Call:** this ticket
moves them to `bb_run/ticket`, first and as a commit of its own; no fallback to the old name, since the released server no
longer has it. Stopping a runner keeps warning about ticket runs only.

## The section

A contribution of a new module `thread/` to the open project, above *Open tickets* and below *Runners*.

- Heading *Threads* with the button **New thread**.
- **Order (AC1):** open threads first, then ended ones, newest first in both.
- **Item:** title; then runner, state and runtime (`cw-macbook · acme-shop · running · host`). An unknown runtime is left
  out. A deleted runner reads `runner deleted`.
- **Reason line (AC11):** an item that cannot open is not a link and shows why, in the first case that applies:

| Case | Text |
|---|---|
| new | `Not started` |
| waiting | `Waiting for its runner`, or `Waiting for its runner, which is offline` |
| ended | `Ended: <reason>`, or `Ended` when bakers has none |
| someone else's | `Only <owner> can open it` |
| a live terminal here | none: the item opens |
| another executor | `Its terminal is in <executor>, not in Herdr` |
| machine not connected | `On <machine>: <how Herdr reaches it>` |
| otherwise | `No live terminal` |

- **Buttons on an item**, only on your own threads: **End** while it has not ended, **Start** while it is `new`. **Call:**
  Start is needed because creating and starting are two calls and the second can fail.
- "Yours" means you own the thread's runner, the server's own rule.

**Freshness (AC12).** While the panel shows the project, its threads are read every 5 s as long as one is waiting or
running, else every 30 s; also after each create, start and end, on opening the project, and on R. Whether a terminal is
live comes from Herdr and is current at once. A failed read keeps the rows, shows the error with Retry, and never reads
"None". A read without an answer for 30 s has failed. **Call:** every thread is listed, without a limit or a fold; AC1 asks for each.
A reason is read only for an ended thread whose newest run has the state
`failed`, once per thread and a few at a time.

## New thread

A form dialog, as *New ticket*:

- **Title**, required, at most 255 characters.
- **Runner:** your own runners of this project whose executor is `herdr-core`, by label. **Call:** online ones first and
  the first preselected; an offline one is offered as `<label> (offline)`, since AC4 excludes by executor only and a
  thread may wait for its runner.
- **Labels:** the workspace's labels that begin with `agent:` or `runtime:`, as buttons to toggle; none chosen. **Call:** only
  these two kinds, because no other label has an effect on a thread. Choosing a second one of a kind replaces the first.
  As in `bakers ui` nothing is typed, and an alias the runner does not know ends the thread with a reason. If the labels
  could not be read, the form says so, and a thread without labels can still be created.
- **Own worktree**, off.
- **Notes:** `Without its own worktree a thread on the host only reads.` and `An own worktree and an isolating runtime exclude
  each other: bakers ends such a thread.`
- Only what was chosen is sent.

A refusal shows bakers' reason and keeps the input. When the thread was created but not started, the form says so and
sending again only starts it. Closing the form then leaves an item *Not started* with **Start**.

**New thread is disabled (AC5)** with its reason: `You have no runner in this project whose executor is herdr-core`. **Call:** if your only
runners there have an unknown executor, it says `bakers does not know the executor of your runner in this project yet`. While
the runners are loading or could not be read it says that instead.

## The modal

A press on an open item shows the thread's terminal in a modal: a Herdr overlay of kind `dialog` with `modal: true`, 80 % of
the window, whose layout is a 40 px bar above the terminal.

- **Bar:** title, then runner and runtime, the hint `Esc goes to the agent`, and the button **Close**, always visible (AC8).
- **Esc** goes to the agent. A press beside the modal does not close it. The modal closes itself when the terminal ends.
- **Closing** ends only the overlay. The next press opens the same terminal again (AC9).
- The terminal takes the keyboard when the modal opens. **Call:** if Herdr does not grant that, a press into it does.
- **End** is not in the bar, so nobody ends a thread when meaning to close it.

**Proven** in the real Herdr that CI downloads, by a throwaway test on the branch `feat/herdrapp-58-threads-in-th-spike` (CI job `e2e`,
2026-12-29), as `window` and as `dialog`: after a press into the terminal, typed text and Esc reach the program, the
overlay stays open on Esc, a press on the mod's bar closes it, the terminal lives on, and a second overlay shows the same
terminal and takes input. **Not proven:** the keyboard without a press, and a terminal of another machine. The first gets
an E2E test; the second rests on the run area, which shows remote terminals as layout blocks today. **Call:** `dialog`,
because the ticket asks for a modal and a dialog dims what is behind it.

## End

**End** on the item asks first: `End "<title>"?`, `Its runner closes the terminal. An ended thread cannot start again.`, with
**Keep it running** (the default) and **End thread**. A refusal shows in the dialog.

## Show agent on a ticket (AC13)

When the ticket's active run has no live terminal here and its executor is known and not `herdr-core`, the reason is
`The run's terminal is in <executor>, not in Herdr`. It comes before the reason about the machine, because connecting the
machine would not help. An unknown executor behaves as today.

## How the modules meet

`thread/` uses the public parts of `runner/`, `machine/` and `project/`. None of them, nor the framework, knows it.

- `manage.related` gains optional parts: `tool(id)` (a button beside the heading, with a reason when disabled), and on a
  row `reason` (a line; the row is then no link) and `tools` (buttons). `state` receives the object's id.
- `core/router.js` gains `openTerminal`, the one place that opens a layout overlay with a terminal.
- `ui/form` gains the field type `multi`, and `choice` draws its `heading`.
- **Call, a deviation:** `thread/commands.js` also calls the read `bakers_thread_read`, because only that tool answers
  the reason and only `commands.js` calls tools.

## Left to the builder

Spacing, sizes and icons, within the look of the project panel.
