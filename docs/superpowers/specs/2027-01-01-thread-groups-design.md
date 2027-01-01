# Threads in two groups, with Resolve, Reopen and Delete (HERDRAPP-79)

Status: decided by the run under the ticket's label `auto`. Choices made here are marked **Call**.

## Intent

A developer wants to go on with a conversation that was ended, and to get rid of those no longer needed. Today ending is final in the app, and
ended threads fill the list. The list gets the two groups cw knows from Claude, *Active threads* and *Resolved threads*, and each own thread a `...` menu.

## Acceptance criteria

AC1 to AC13 of the ticket's qualification comment `517811b9-aae0-450d-a92e-4f9897633b9e`; that comment decides.

## Non-goals and anti-goals

Not: changes to bakers, renaming, deleting several at once, a menu for other people's threads. It fails if:

- the conversation in the middle is replaced because another thread was reopened;
- a thread that failed reads "resolved", or disappears into a closed group at the moment it fails;
- an item stays off because of an old read, or a row says "Reopening…" after the reopen has failed;
- a thread is deleted without a question, or a kept worktree is not mentioned.

## What bakers does

Read in the bakers source at `d6cdb81` and, for delete, in the server image the tests use (`php:next`, pulled 2027-01-01), which has both tools.

| Fact | Consequence |
|---|---|
| `bakers_thread_resume` moves `ended` to `waiting`. It refuses without a run, with an unclosed run, or when a ticket has the branch | the first two are known here, the third only by the refusal |
| it can answer `state: "ended"`: a label was renamed or deleted meanwhile | that answer is a failure, not a success |
| a resume makes a **new run** when the runner claims it | the reason of a failure belongs to the run, not to the thread |
| `bakers_thread_delete` takes `new`, or `ended` with its last run closed; without a runner its own owner may, also with an unclosed run | as the menu's reasons |
| ended by its owner: run `cancelled`. Agent left: `done`. Could not go on: `failed`, with a reason. Claimed but not started in time: `expired`. Runner deleted: the open run becomes `cancelled` and nobody closes it | the outcome is derived from run state, `closed` and the runner |
| a resumed thread nobody claims stays `waiting`, without a new run | it stands in Active as waiting; no outcome is needed |
| a runner too old for a resume gets a run that fails with "Update the runner" | shown like any failure |
| a thread without a runner is always `ended` | it is never the conversation and has no Start or Resolve |
| a run has `worktree_path` and `worktree_kept` (why); the newest run with a path counts | they are read with the list, so the delete question names a kept worktree at once and never waits |
| an older CLI or server does not list the tool, and the CLI answers "unknown tool" | the sentence for *Too old* below |

**Not verified:** cw's installed CLI and live server. This VM's CLI 0.36.0 knows neither tool, so the message for an old one is needed anyway.

## The list

- Two groups in the tab Threads, each with a heading: arrow, name, count. Without rows a group is left out; without both the list says *None*.
- **Active threads**: not ended. **Resolved threads**: ended. Newest first in both, as today. Active starts open, Resolved closed. The choice is
  kept for all projects together (`bakers.threadGroups`) and so survives a refresh and a restart.
- **Call:** the conversation stays out of the list and its counts, as since HERDRAPP-75: it has its own tab, and cmd-K resolves it. Resolved, it is in the list like any other.
- **Call:** a thread that must be seen shows **below the closed heading** and the group stays closed: one of the user's own that has just failed or stopped (seen going on before, from waiting or running), and one whose
  Reopen was pressed. Opening or closing any group ends that. Opening the group by itself would override the user's choice.

**A row's state in words**

| Thread | Words in the row | Line below |
|---|---|---|
| ended, run `failed` | `failed` | bakers' reason |
| ended, run `expired` | `stopped` | `Its runner did not start it in time` |
| ended, runner deleted, and no run or an unclosed one | `stopped` | `Its runner was deleted` |
| any other ended one | `resolved` | none |
| Reopen pressed | `reopening…` | none |
| Reopen refused | as before | `Not reopened: <reason>` |

A label deleted in bakers also ends a waiting thread. Nothing readable tells that from the owner's own end, so it reads `resolved`.

## The menu

`...` stands where End was: in the row under the pointer, and in the row the keyboard is on. *Start* stays a button. "Own" means the user owns the
runner or, when that was deleted, the thread.

| Item | For | Off, with the reason |
|---|---|---|
| Resolve... | not ended | never |
| Reopen | ended | `Its runner was deleted` · `It never ran` · `Its runner has not closed the last run yet` · `It is being reopened` |
| Delete... (red) | all | waiting or running: `Resolve it first` · the last run not closed and its runner there: as above · being reopened: as above |

**Call:** Delete shows, off, at a waiting or running thread, since AC9 asks for that. What only bakers or the runner can know (branch taken, isolating
runtime, agent that cannot resume) stays on, and the refusal is shown.

An old read must not keep an item off: after a resolve the thread is read again until its run is closed (see *Reads*), and opening a menu with such an item asks for a read.

## Keyboard

Rows have no keyboard today. **Call:** the tab Threads takes it once clicked into, like the tab Properties: Up and Down move through headings and
rows, Enter opens or closes a group or opens the thread's terminal, Left closes and Right opens a group, `.` opens the row's menu. The project's keys (R, D, A)
work there too. In the menu: Up, Down, Enter, Esc as everywhere. After a menu or dialog the keyboard goes where the rules K1 to K17 send it; they do not change.

## The actions

- **Resolve...** asks. Title `Resolve "<title>"?`. Text `Its runner closes the terminal. You can reopen the thread later.`; for one that never ran
  `It has not run yet, so it cannot be reopened later.` Buttons *Resolve thread* and the default *Keep it running* (*Keep it* when it does not run).
- **Reopen** asks nothing, since Resolve undoes it. The row moves to Active at once as `reopening…`; further presses send nothing. That ends when the
  list shows another state or another run, when bakers refuses, or after 60 s.
- **Delete...** asks. Title `Delete "<title>"?`. Text `Its conversation can no longer be resumed.`, then for a kept worktree
  `Its worktree stays on the runner's machine, in <path>: <reason>`. If the server does not tell: `Whether it left a worktree is not known here.` Buttons
  *Delete thread* and the default *Keep it*. Afterwards the row goes at once.
- **Refusals:** in the dialog for Resolve and Delete (`Not resolved: …`, `Not deleted: …`), in the row for Reopen.
- **Too old:** `Your bakers CLI or server cannot <reopen|delete> threads yet. Update the bakers CLI first.`

## The conversation in the middle (AC10)

**Call: it stays the one it is until it ends.** The window remembers it by project (`bakers.conversations`). Only when it has ended, or none is remembered, the oldest
own thread that has not ended follows, as today. So a reopened older thread joins the list. When there is no conversation, a
reopened thread becomes it, because it is then the only candidate.

Rejected: sorting by the newest run's time. It needs no memory, but the order between reopen and claim is unknown, and a thread started late would jump.

## Reads

`docs/architecture.md` allows one timed read: 3 s and 10 s after a terminal's start or end. A reopen that fails on the runner has no terminal, so nothing would tell.
**Call:** after Reopen the project's threads are also asked for at 3, 10, 30 and 60 s, while the thread waits or runs without a live terminal here.
After Resolve, and after a terminal's end, at 3 and 10 s while the run is not closed. Then never; Refresh remains.

## Names

Resolve and resolved for End and ended in every text of the app, cmd-K included (*Resolve conversation...*). bakers' tool and state names stay in the code that talks to
bakers. The boards in `design/redesign/` are a template of HERDRAPP-75 and are not edited; where a board says End, this ticket decides.

## Proof

Unit tests at the seams that exist (`tests/thread/`, `tests/ui/related.test.ts`). The real server: resume, resolve, delete and the refusals
(`tests/e2e/writes.e2e.test.ts`), the new fields (`tests/contract/`). A window test for groups, menu and keyboard. Shots of the new views. **Not provable here:** that a real runner brings back the
earlier conversation; cw tries that by hand.
