# Remove Manage bakers (HERDRAPP-64)

Status: proposal. cw decided the wants in the ticket on 2026-12-30. What the ticket left open is decided here, each
marked **Call**, and waits for approval with this document.

## Intent

Machines belong in Herdr, and a runner is operated where one needs it. So the overlay *Manage bakers* goes. What only the
overlay can do with a runner today (stop, autostart, assignment) moves to the runner list of the open project.

## Acceptance criteria

AC1 to AC12 of the qualification comment `df6683d0-4f79-41ed-b4b2-f841a50bb16c`; that comment decides.

## Non-goals

A replacement for the gear's hint; stop, autostart or assignment at the ticket or in cmd-K; runners without a project the
user can open; machine fields; Herdr itself, the server, the CLI and the web.

## Anti-goals

- Agents cut off by a stop nobody confirmed.
- A button that is off, or a link that does nothing, without saying why.
- A leftover that opens an empty window.

## The runner list of the open project

The section *Runners* stays where it is. Each runner is one block:

```
Runners
› ● cw-macbook · acme-shop    online                [Stop runner]
⌄ ○ cw-framework · acme-shop  offline              [Start runner]
    Autostart    [On] [Off]
                 With the bakers daemon, an offline runner starts within 30 seconds, …
    Assignment   [As its machine] [Allowed] [Not allowed]
› ○ vps · acme-shop           offline              [Start runner]  (off)
    Only pg can start it
```

- **State and button (AC3).** Dot, name, *online* or *offline*, and the one button that applies. Below it, as needed:
  progress (`Starting…`, `Stopping, it finishes its queued steps`), the reason the button is off, or the failure
  (`Could not start: …`). These texts and rules exist (`runnerStatus`) and do not change.
- **Stop (AC4).** The question opens in the block, in the words of today (`stopText`), with *Stop runner* and *Keep
  running*. *Stop runner* is off while the active runs are read. One question at a time. It closes when the runner goes
  offline or another project is shown; closing it changes nothing. **Call:** the panel stays open for hours, unlike the
  overlay, so an answer can grow old. When the runs were read more than 60 s before the press on *Stop runner*, nothing is
  stopped: the runs are read again and the question shows the new answer.
- **Autostart and assignment (AC5, AC6).** **Call:** folded away. A click on the runner's name unfolds them, a second one
  folds them. They change rarely, and a project with five runners would otherwise fill the panel. More than one may be
  open. A change saves on the click; `Saved`, or the server's words, shows at the field, and the value shown is the one
  read back. One change is saved at a time; meanwhile the other choices are off and say so.
- **Another person's runner (AC6).** Its button is off with `Only <owner> can start it` or `… stop it`; its fields are text
  with `Only <owner> can change it`.
- **Freshness.** As today: the window reads all runners every 60 s, after every start, stop or save, and on R or Retry in
  the project. A failed read stands above the runners read before.
- **Call:** no new keys. The panel has only R today; *Keep running* ends the question, Esc does not.

*Machines not in Herdr* keeps its rows and *Add* buttons. A row is no longer a link (AC2).

## What leads to a runner

- **At a ticket (AC8):** the runner's name under *Agent and runner*, and *Open* beside the property *Runner*, open the
  runner's project in the panel. The way back is the existing one: selecting the ticket. The property's value still opens
  the choice of runners.
- **Toast after a start from cmd-K (AC9):** a click opens the runner's project.
- **Without a project the user can open:** the name is plain text, *Open* is not drawn, the toast has no click. "Can open"
  means: the project is among the readable projects the mod has listed. **Call:** while that list is not read yet, the
  same applies.
- **Call:** the project opens at its usual place; it neither scrolls to nor unfolds the runner.

## What goes

- The overlay, its routes `shell.manage`, `runner.detail` and `machine.detail`, the gear with its dot and icon, the rail's
  foot, the command `manage` and the action `manage.open`. A key a user bound to `bakers.manage` does nothing.
- The data only the dot used: `waitingOffline` and `bakers.waitingOffline`. The ticket's own line *The ticket waits until it
  runs.* stays.
- Views, texts and writes of machine fields. `machine/model.js`, `machine/state.js` and what `runner/store.js` loads stay
  unchanged (ticket, *Keep working*).
- The registry type `manage.section` and the list of a machine's runners. **Call:** the type `manage.related` keeps its name:
  tickets and threads use it, and renaming it would collide with two open pull requests for no user benefit.
- Typing into a field in `ui/form/field.js`: only machine fields used it. Choices stay.

## How it is built

A contribution to the open project (`manage.related`) may name a `route`. Then the project panel makes that view once and
`related()` draws it in place of the plain rows, under the same head, failure, *Loading…* and *None*. The runner module
contributes `runner.project` that way, so `project/` still knows nothing of runners. A plain row cannot do it: the open
question and the unfolded fields need a view that keeps state.

**Not chosen:** a dialog per runner (one more window for one click, and Stop asks in place today); extending the generic
rows with questions and fields (every other list would carry it).

## Neighbours

- HERDRAPP-66 (PR #51) changes `project/view/context.js` and `runner/register.js`; HERDRAPP-61 (PR #52) changes
  `ticket/window.js`. Whoever merges second resolves small conflicts.
- HERDRAPP-63 plans a screenshot of *Manage bakers*. Whichever comes second drops it.

## Left to the builder

Spacing, icons for folding (the chevrons exist), and the split into functions.
