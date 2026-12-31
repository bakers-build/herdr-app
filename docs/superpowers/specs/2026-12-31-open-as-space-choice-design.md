# Open as space: which checkout, and a ticket's worktree (HERDRAPP-69)

Status: proposal. One point is open for cw, see *Open: runs in a VM*. **Call** marks a choice of the run.

## Intent

*Open as space* leads to the right folder on the right machine: it asks when a project has several checkouts, and it
opens an open ticket's worktree too. AC1 to AC13 of qualification `3105252e-de88-42d9-ac51-94d00159b9fc` decide.

Not wanted: a space made without a click or closed by the app; a guessed folder; old files shown as a ticket's work.

## Part 1: the project (AC1 to AC5)

`chosen` in `runner/checkout.js` goes. `openSpace` opens the only reachable checkout and asks with the existing menu
when there are more. Order, headings, reasons and `showSpace` stay.

## Part 2: the ticket (AC6 to AC12)

**Folder, machine and runtime** come from the ticket's newest run (highest number) that has a `worktree_path`.
bakers writes that field when a run starts to work and keeps it after the end. The read of one ticket takes its runs
without a field list, so it brings `worktree_path`, `runtime` and the runner's machine already; the lists stay as they
are. Not used: a terminal's `cwd` (only while a run is live) and the branch name (a guess).

**Button** *Open as space*. **Call:** in the tab Run, as the ticket's author proposed:

- with a live run: in the header, between Execute and Large; when off, the reason is its tooltip, as at Edit...;
- without one: above the list of runs; when off, the reason stands beside it.

It needs the ticket read in full; before that the header has no button. A closed ticket has none.

**Reasons**, the first that applies:

| Condition | Text |
|---|---|
| no run has a folder | `The folder of this ticket is not known: no run has worked yet` |
| the run was in a VM | `Run <n> worked in a VM: its files are not on the machine` (open, see below) |
| the run's machine cannot be read | `The machine of run <n> is not known` |
| Herdr does not reach it | `<machine>: <connection text>`, as for a project |

**Click.** All of it is worked out again from the ticket in memory, as for a project; with a reason now, a warning toast
`No space opened` says it. Then the folder is checked (below). Then the existing action `space.show` gets folder,
machine and the identifier as name: it finds the space of that folder, whatever its name, or makes one. `showSpace` is
to normalize the folder it is given; today only `checkoutsOf` does. **Call:** no read at the click. Until a new run's
`worktree_path` is read, the run before it counts.

**Folder gone (AC12).** The app asks `test -d` on the run's machine before anything moves, so the ticket stays in front.
Herdr's own refusal is not enough: it comes only for a new space, not for one left over from a removed worktree. Toast
`No space opened`: `The folder is gone: <folder>` (exit 1), else `The folder could not be checked: <error>`. On a Windows
computer, which has no `test`, a local folder is left to Herdr.

**The way back (AC10)** exists: the ticket stays a tab of the tab bar while the terminals are in front.

## Open: runs in a VM

Read in bakers 0.36.0, and seen in this run's own VM, whose worktree is no mount of the host's:

- A VM run (`runtime` `microsandbox` or `sbx`) works on the VM's own disk. The path is the same on the host.
- The host's folder is filled when a run starts and not again: it lacks everything that run does. bakers itself calls
  these files stale. Its `.git` is a stub, which explains the "no commits yet" in the ticket.
- `docker` and `bwrap` runs do work in the host's folder, but with the same stub: Files is right, Changes may not be.

**Proposal:** for a VM run the button is off with the reason above. It then serves runs outside a VM only, and works by
itself for the next such run. This narrows AC6, so cw decides. The alternatives:

- open the host's folder all the same: old files, no usable Changes;
- leave part 2 out until bakers keeps the host's folder current; part 1 ships alone.

A terminal inside the VM is no option here: `space.new` takes a folder and a machine, no VM.

## Risks

- A run without `runtime` (older ones) counts as outside a VM.
- Not tried: a remote machine; whether every run has `worktree_path`. Without it the reason shows.
