# Active runs on the left, and Esc closes every overlay (HERDRAPP-78)

## Why

cw wants to reach a run in one click and to get back with one key. Herdr's Agents block lists only agents with a pane in a
space, so the runs of bakers are missing there. In the overlay with a run's terminal Esc goes to the agent, and only the
mouse leaves it.

Scope: the acceptance criteria AC1 to AC13 in the ticket's qualification. Not in scope: threads or Herdr's own tab agents in the
list, Herdr's own overlays, changes to Herdr or bakers.

## What was tried first

In the pinned Herdr 0.1.21 with herdr-core 0.1.23, real windows under Xvfb, real keys (xdotool). Each line is one observation.

| Binding of `escape` | Overlay with a terminal | Herdr's own tab | Find bar |
|---|---|---|---|
| none (today) | stays open, the agent gets Esc | the program gets it | Esc closes it |
| `overlay.close` in context `Overlay > Terminal` | as today: such an overlay has no context `Overlay` | as today | not tried |
| `overlay.close` in `Terminal` | closes, the agent gets nothing | **Esc is lost** | not tried |
| the same, then `terminal.send_key:escape` in `Terminal` after the overlay closed | closes | the program gets it | **Esc goes to the program** |
| both in `Terminal && !Input` | closes | the program gets it | Esc closes it |

The last row is the design. Seen with it: Esc 60 ms after `herdr-app status` names the overlay closes it; the agent gets no
byte; of two Escs 20 ms apart the first closes and the second reaches the program behind; ten in a row all arrive; a program
in Kitty's keyboard mode gets `ESC[27u` as before; the find bar inside the overlay closes first, the next Esc closes the
overlay; `terminal.send_key {keys: "escape", terminal}` reaches the agent and leaves the overlay open. **Not tried: macOS, and a
terminal on another machine.**

## Esc

- `core/escape.js` owns both bindings. `holdEscape(cx, id)` binds Esc to `overlay.close`, `releaseEscape(cx, id)` hands it back with
  `terminal.send_key:escape`. Both use the context `Terminal && !Input`. It counts the overlays by id: only the first hold and the last
  release bind, so an overlay that replaces another keeps Esc whichever comes first.
- The bar of the overlay holds in `init` and releases in `close`: it lives exactly as long as the overlay, however that ends (Esc,
  Close, the terminal's end, a switch of layout).
- Herdr has no way to take a binding back. So until the first such overlay nothing changes, and after it Esc in a terminal is a
  command that sends Esc. Each opening adds two entries to Herdr's key map until it restarts; that is accepted.
- A person who bound `escape` in the section `terminal` of `keys.json` gets their own action back, not `send_key`.
- When `bind_keys` throws, Esc goes to the agent as today and the bar says so.

**The bar** says `Esc closes, the run goes on` (a thread: `the thread goes on`; a shell: `the shell goes on`), or `Esc goes to the
agent` when binding failed. Beside Close stands **Send Esc**: it sends Esc to the terminal of this overlay and gives the terminal the
keyboard again.

**The keyboard after it** goes back to where it was: to the list when the overlay was opened there, whatever had it before; to the
terminal beside the ticket when that had it and is still on screen, also when the overlay was chosen in cmd-K; else by today's
rules. A press beside this overlay does not close it, so there is no rule for one.

**The mod's other overlays** (AC5). Herdr closes a dialog or popup on Esc, the top one first; the palette is a window and closes itself.

| Route | Kind | First step of Esc that stays |
|---|---|---|
| `dialog` (every form) | dialog | none: also with a select's list open Esc closes the form, as today (`ui/form/inputs.js`) |
| `menu` | popup | none |
| `ticket.filter` | popup | none |
| `ticket.field-picker` | popup | none |
| `ticket.comment` | dialog | none |
| `runner.spaces` | dialog | what it has today |
| `ticket.actions` (cmd-K) | window | back a page |
| `ticket.run-bar`, `thread.bar` | dialog with a terminal | the find bar closes |

The rows but the last are checked by window tests, and repaired only where a test fails.

## The block

It stands in the node `agents` of the layout, whose id stays, so a height the user gave it and a hidden block stay as they are.
Only its content changes, to the new route `ticket.active-runs` of the module `ticket`.

- **Which runs:** of the tickets the store holds, every run in `claimed` or `running` whose runner is the signed-in user's and
  online (`getRunners().runner(run.runner)?.online`, read each minute as today). Two runs of one ticket are two rows. No new request.
  Runs of closed tickets are listed only while the store holds the ticket.
- **Order:** `blocked` first, then the newest `started_at`; a run without one is the newest. Equal ones by identifier, so no row jumps.
- **A row:** the run's dot, the identifier and the title. A blocked run has below it `needs you · <reason>`, with the reasons the dot
  has (`Asks for permission`, `Asked a question`, `Needs you to sign in`, `Waits for you`). A run without a live terminal here has
  the reason of `runReason` there instead, asked with this run alone and with the executor and the machine of its runner (the
  runner and machine stores), since the list of runs holds neither.
- **Its terminal** is the ticket's live one with the run's number. Without a number on either side it is the ticket's only one.
- **Heading:** `Active runs` with the number. Without any: `No active runs`. Before the first read: `Loading…`. When the
  tickets or runners could not be read and nothing is held: that failure with Retry; with rows held, they stay.
- **Mouse and keys:** a click, or Enter on the selected row, opens the run's terminal in the overlay. The middle stays. Up and Down
  select. On a row that cannot open, both only select it. The selection follows its run when the order changes.

What served the old block goes: `pressedOutside`, `agentsHeight` and the agent part of `followTerminals` (`core/front.js`),
`pressGoesOn` (`core/overlays.js`) and the tree's listener. Another tab or space still brings the terminals.

## Decisions of the run

- Bindings switched with the overlay, not one permanent binding that asks the mod: with that, a mod that hangs would take Esc from
  every terminal.
- `Send Esc` instead of a key: no free key is known that no agent uses.
- The list shows runs, not tickets, since a click opens one run.
- cw has not confirmed the look (AC11, AC12) and accepts it in `working`.
