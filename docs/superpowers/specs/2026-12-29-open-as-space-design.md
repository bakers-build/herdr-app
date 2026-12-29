# Open as space (HERDRAPP-66)

Status: decided under the ticket's label `auto`; cw agreed to the action itself on 2026-12-30. Choices made here are marked **Call**.

## Intent

The open project shows a project but leads to no place to work in it. **Open as space** shows the Herdr space of the
project's checkout, or makes one.

## Acceptance criteria

AC1 to AC11 of the ticket's qualification comment `532e4c77-2e31-4abc-9214-8805cc834a72`; that comment decides.

*Checkout*: folder and machine of one of the user's own runners in the project. *Reachable*: `connectionTo` says `connected`.

## Non-goals

Spaces made automatically; tickets or threads as spaces; cloning; connecting machines (HERDRAPP-52); removing runner
management (HERDRAPP-64); symlinks and `~` of other machines; changes to Herdr or bakers.

## Anti-goals

- A second space for a checkout that has one.
- A space on another machine than the one named.
- A press that does nothing without saying why.

## What Herdr does

Read in Herdr's source at `v0.1.21`, the pinned version (`src/window.rs`, `src/model.rs`); not run here.

| Fact | Consequence |
|---|---|
| `spaces()` returns `folder` as it was given to `space.new`; nothing is expanded or resolved | both sides are normalized before comparing, and `~` is expanded before `space.new` |
| a mod's `space.new` without `machine` takes the **active space's** machine; `""` is this computer | `machine` is always passed, `""` for this computer |
| `run()` returns null, but a refusal opens Herdr's error toast `space.new failed` with the reason | AC9 needs no detour through `herdr-app do` |
| with an explicit `folder` that does not exist, `space.new` fails instead of falling back to the home folder | a deleted checkout is reported by that toast |
| `space.new` and `space.select` show the space | no extra step |

## Design

**Extension point.** A new registry type `project.action`: `{ order, label, of(project uuid) → { action, reason } }`, a
button in the open project's header, after *Show tickets* and *Open on the web*. The panel draws every one, disabled
with a reason, and writes the reason in muted text below the buttons. `project/` therefore names no other module (AC10).
The panel's 300 ms check includes these answers, so a change redraws it (AC8).

**Where the logic lives.** In `runner/`, which owns the folder and reads the runners. **Call:** no new module.
HERDRAPP-64 has to keep `runner/checkout.js`, `runner/operations/space.js` and the runner read; `runner/checkout.js`
says so in its head comment.

- `runner/checkout.js`: which checkouts a project has here, which one is used, and why there is none.
- `runner/operations/space.js`: opening one: find the space, else make it; or ask.

**Folder comparison.** Trailing slashes go, `/` stays `/`. On this computer `~` and `~/…` become `home()`. A space matches
with the same Herdr machine name (null: this computer) and the same normalized folder. **Call:** of several matches the
active one wins, else the first.

**Choice.** Checkouts are counted once per Herdr machine and normalized folder. Exactly one on this computer: that one.
Else exactly one reachable: that one. Else a popup menu: a heading per machine (`This computer` first, then by name), its
folders below. **Call:** the existing `menu` route, 420 px wide so that a path fits.

**Reasons**, first that applies, only without a reachable checkout:

| Condition | Text |
|---|---|
| the runners could not be read | `The runners could not be read: <message>` |
| not read yet | `Loading the runners…` |
| user unknown | `Who you are in bakers is not known yet` (existing `UNKNOWN_USER`) |
| no own runner | `You have no runner in this project` |
| no own runner has a folder | `The folder of your runner in this project is not known` |
| machine not reachable | `<machine>: <connection text>`, one per machine, joined by `; ` |
| machine not readable | `The machine of your runner in this project is not known` |

**Call:** when a later read fails, the rows read before still count, as elsewhere in the mod.

**At the press** the checkouts are worked out again. If none is left, a warning toast `No space opened` gives the reason.

**Name.** A new space gets the project's name, which the runner carries. An existing space keeps its own.

## Risks

- HERDRAPP-52 (PR #42, in review) changes `machine/`. This uses only `connectionTo` and `machineOf`; if it merges first, merge
  `next` and rerun the checks.
- No test tries a real remote machine or Herdr's own error toast; the plan's manual check M1 to M4 does.
- A machine Herdr matched by name only also counts as `connected`, as the ticket defines *reachable*.
