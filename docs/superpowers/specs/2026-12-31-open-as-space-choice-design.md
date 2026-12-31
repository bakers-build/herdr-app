# Spaces: one modal per project and ticket (HERDRAPP-69)

Status: revised after cw's changes of 2026-12-31 and approved by cw the same day ("schliessen erledigt bakers", "und go"). It replaces the version of `06c797b`
(a menu at the project, a button in the ticket's tab Run). **Call** marks a choice of the run, not of cw.

## What cw asked for

- The runners leave the Properties.
- The `...` at the top gets an action *Spaces*. It opens a modal in which a space is opened per runner.
- Closing a space is bakers' work: the app has no button for it.
- The modal lists the runners whose machine one has access to.

**Call:** *access* means that Herdr is connected to the runner's machine (`connectionTo(...).state === "connected"`).
Whose runner it is does not matter, so another person's is listed too, with its owner's name.

**Call:** *Properties* are the project's, where the list of runners stands. A ticket's Properties keep the field Runner
and the block *Agent and runner*: they say and change where the ticket runs.

## The modal

A dialog `Spaces: <project name or ticket identifier>`, one row per runner. This computer comes first, then by
machine, then by folder, as `checkoutsOf` sorts today.

| Part of a row | Content |
|---|---|
| name | the runner's label, online or offline, the owner when it is not you |
| place | `This computer` or the machine's name, and the folder |
| no space of this folder | *Open* |
| a space of this folder | *Show* |

- A space belongs to a row by machine and normalized folder, whatever its name; of several the active one, else the first.
- *Open* and *Show* first ask `test -d <folder>` on that machine. Gone: no space, and a toast `No space opened` with
  `The folder is gone: <folder>`. Any other failure: `The folder could not be checked: <error>`. On a Windows
  computer, which has no `test`, a local folder is left to Herdr.
- **Call:** both close the modal, so it never lies over the space.
- A runner without a known folder keeps its row; *Open* is off: `The folder of this runner is not known`.
- No row at all: the modal says why, with the texts of today's `whyNoCheckout`, reworded for any runner.
- The app opens only on a click, never closes a space and never removes a folder.

## At the project

- The header gets a `...` with *Spaces...*. The button *Open as space* and its menu go. It always opens the modal, also
  with one runner: the runner is operated there.
- The list *Runners* leaves the tab Properties. **Call:** Start, Stop with its question, Autostart and Assignment move
  into the modal's rows, since the app has Stop, Autostart and Assignment nowhere else. Their rules stay: only your own.
- *Machines not in Herdr* stays in Properties: it is the way to get access. A runner on such a machine is not in the
  modal, so its Autostart and Assignment are changed on the web until the machine is added.

## At the ticket

- The existing `...` gets *Spaces...*; a closed ticket does not have it.
- One row per runner that worked on the ticket: its newest run with a `worktree_path` gives the folder. bakers keeps
  that field after the run ended, so the row is there in review and between runs. A new space is named after the ticket.
- Rows here have no Start, Stop or settings.
- **VM.** A run with `runtime` `microsandbox` or `sbx` works on the VM's own disk; the host's folder is filled at its
  start and then stale, its `.git` a stub. *Open* is off: `Run <n> worked in a VM: its files are not on the machine`.
  A space that exists can still be shown.
- No run has a folder: `The folder of this ticket is not known: no run has worked yet`.

## Acceptance criteria that change

| AC | Now |
|---|---|
| 1, 2, 4 | *Spaces...* always opens the modal; it names machine and folder, this computer first |
| 3 | *Open* makes the space, *Show* leads to the existing one |
| 5, 8 | the reason stands in the modal, not at a button |
| 6 | through `...`, *Spaces...*; not for a run in a VM |
| 7, 9 to 13 | stay |
| 14, new | the project's Properties list no runners; Start, Stop, Autostart and Assignment work in the modal |

## Not tried yet

- Whether an open dialog redraws when a runner starts or stops: `ui/form/dialog.js` tells of redraws that never came.
- Another person's folder may not be readable for your ssh user: then the text of the check says so.
- A remote machine; whether every run has `worktree_path`.
