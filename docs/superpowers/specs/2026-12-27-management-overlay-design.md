# Management overlay for runners and machines (HERDRAPP-53)

Status: approved on 2026-12-27. Changed the same day by the requester: projects are not in this overlay, they get
their own place elsewhere. AC6 is dropped.

## Intent

The mod shows everything through tickets. A ticket on an offline runner just waits: Herdr says
"No active run", not why, and offers no way to start the runner. This adds one overlay where
runners and machines are listed and edited, and lets a developer start a runner
from there, from its ticket and from cmd-K.

Acceptance criteria: AC1 to AC14 of the ticket's qualification comment
`56b809a0-3496-449d-a017-e92ce699baca`. HERDRAPP-52 builds on the machine state made here.

## Goals

- See at once why a ticket waits, and fix it there.
- One answer to "which machines does Herdr reach", the same in overlay and ticket.
- Never act on the wrong machine or end work by surprise.

## Non-goals

Projects (their own place, elsewhere); connecting machines, signing in to the private network, the *Machines* filter (HERDRAPP-52);
creating, deleting, access rights; other list views; a way in from the filters.

## Anti-goals

- A second main view, or a dialog on top of the overlay.
- Taking a machine for another because the names are alike.
- Saying "started" or "stopped" because a command returned, not because the runner's state changed.

## What the bakers CLI does (read in the installed CLI 0.34.1-next.5)

- **Machine identity** is `machine_id` in `${BAKERS_HOME:-~/.bakers}/machine.config.js`. The server
  holds the same value as `bb_machine.host_key`. Labels are not unique; this value is.
- **`runner start`** acts on the runner of its working folder and only on the signed-in user's own. It detaches the
  runner itself, waits for the first heartbeat and exits 1 on failure. The variant is chosen with
  `--runner <conductor_name>`; the default variant is named `conductor`.
- **`runner stop`** can print "could not stop runner" and still exit 0.
- **Stopping with active runs:** the runner takes no new tickets, finishes the steps it has queued,
  shuts down its tool server and reports itself offline. It does not end the agents. They keep
  running in their terminals but lose the runner's tools (push, pull request, ports).
- **Autostart:** the daemon looks every 30 seconds. A newly set autostart therefore starts an offline
  runner within 30 seconds, without a new login. A runner stopped on purpose stays off until the next boot or login.
  Without an installed daemon nothing starts it.
- **Online** on the server can be out of date after a crash; the CLI also checks the last heartbeat (600 seconds) and the lease.

## Decisions

1. **One module per entity**, as the architecture asks: new `machine/` and `runner/`.
   Each brings its model, reads, writes, presenter and detail view. The overlay and the gear are frame and belong to
   `shell/`, which knows no module: each module registers its list as `manage.section`. Dependencies point one way:
   `ticket/` to `runner/` to `machine/`. Which offline runners have waiting tickets is worked out in `ticket/`.
2. **Overlay:** route `shell.manage`, a Herdr window (`kind: "window"`, key `bakers.manage`, 80 % of
   the width and height). A window gives Esc to the mod, so Esc first cancels an edit or a pending
   stop and only then closes. A click beside it does not close it. The selected ticket is not touched.
3. **Names:** the overlay, the gear and the cmd-K entry are called **Manage bakers**. It is always **runner**, never
   "conductor", in every text, module, file and identifier of the mod, also the existing ones (*Agent and runner*, Move to,
   the dialogs). Only names the server owns stay, such as `bb_conductor` and `bakers_conductor_update`.
4. **Layout:** left 280 px: the lists Runners, Machines as a switch, a search field and the
   rows; right: the chosen object. Up and Down move in the list; typing searches (`core/fuzzy.js`).
   The first time it opens on Runners, then on the last list used (`bakers.manageList`).
5. **Who loads and who acts:** Herdr ends a closed overlay's tasks. The window tasks therefore load
   the data (every 60 seconds and on request) and run start and stop from a queue in `runner/store.js`. Overlay,
   ticket and cmd-K only ask, and draw the store's state. A start survives a closed palette.
6. **Matching Herdr machines to bakers machines** (`machine/state.js`, the module HERDRAPP-52 extends):
   1. Herdr reads `machine_id` on this computer and on each connected machine. Only that value leaves the
      machine, never the file. It is remembered per Herdr machine (`bakers.machineIds`), so `worker`
      stays `cw-framework` while it is offline.
   2. Without a readable identity: the Herdr name equals the name or `machine_id` of exactly one bakers
      machine, ignoring case. Two `keytec-prod` give no match.
   3. Otherwise there is no match.
   A match by identity is *verified*, a match by name is not, and its text says so: "Connected, matched by name only". Two Herdr machines with the same identity are one
   row; the connected one counts.
7. **Connection states**, one per bakers machine:

   | State | When | Text |
   |---|---|---|
   | `connected` | matched, Herdr's layout is ready | Connected; "as worker" when the names differ |
   | `connecting` | matched, layout loading | Connecting |
   | `unreachable` | matched, layout unavailable | Not reachable, with the reason |
   | `no-address` | no match, bakers has no SSH address | No SSH address |
   | `not-set-up` | no match, else | Not set up in Herdr |

   For `not-set-up` the detail names the Herdr machines that could not be matched and why. They are
   not listed as rows of their own. The reason for `unreachable` is Herdr's own error, else "Herdr cannot reach it".
8. **Start and stop** are offered when all hold; otherwise the button is off and says the first that fails:
   the runner is yours ("Only <owner> can start it"); its folder is known; its machine is connected
   ("<machine>: <state text>"); the match is verified ("Herdr is not signed in to <machine> as the
   user its runners run as"). The last covers Coder boxes: signed in as `bakers`, Herdr
   cannot read the identity in `coder`'s home. The identity is read again right before the command; while
   the last read of a connected machine failed, the button is off with that reason.
9. **Running them:** `bakers [--runner <conductor_name>] runner start --no-update-check` or `runner stop`, in the
   runner's folder. On this computer directly, elsewhere through that user's login shell, so that
   `bakers` is on the PATH. Afterwards the runner is read every 2 seconds.
   - Start: online is success. Exit 1, or not online within 30 seconds, shows the CLI's failure line ("failed to …", "could not …"), else its
     last output line, as the error; warnings and notes do not count.
   - Stop: an output without "stopped runner" is the error at once. Otherwise "Stopping, it finishes its queued steps"
     stays, without a limit, until the server says `offline`; Start and Stop are off meanwhile, for ten minutes at most.
10. **Stop asks in place**, always. It reads the active runs first and names their tickets:
    "2 runs are active: SHOP-41, SHOP-56. Their agents keep running but cannot push or use the bakers tools
    until the runner runs again. No new ticket is picked up." Buttons **Stop runner** and **Keep running**.
    If the runs cannot be read, it says so. No run is cancelled.
11. **Autostart** is saved with `bakers_conductor_update`, then read back. Its hint: "With the bakers daemon, an
    offline runner starts within 30 seconds, and after each boot or login."
12. **Machine fields and assignment:** no bakers tool writes them. If the live check (plan, task 1) shows that the
    owner may change them through `bakers dropsh update`, they are edited in place; a field that
    fails the check is read only with "Can only be changed on the web". This is the one deviation from "writes
    use bakers tools". The evidence decides per field, in one table per module (`WRITABLE` in `machine/model.js` and `runner/model.js`).
13. **Fields you may not change** are shown read only with the reason, never hidden.
14. **Ticket:** *Agent and runner* gets a runner line: name, online or offline. Offline adds
    "The ticket waits until it runs." and **Start runner** (off with the reason, "Starting…", or the error). "The ticket waits" shows only when decision 17 holds. The runner's name there, and
    **Open** beside *Runner* in Properties, open it in the overlay; the Runner value still opens its picker.
15. **cmd-K:** "Manage bakers" is always listed. "Start runner <project> · <machine>" appears once text is typed, for your own
    offline runners; one that cannot start shows its reason and is skipped. Two with the same words add the runner's label.
    Modules add such rows through a new registry type `palette.rows`. The palette closes at once, so the result comes as a
    toast, success or failure; a click on it opens the runner.
16. **Gear:** at the bottom of the rail (`rail.item` gets `bottom: true`). The dot shows while an offline
    runner **of yours** has waiting tickets among the chosen projects; its tooltip names them. A colleague's
    switched-off laptop does not light it: you could not start it. It follows the data, so it can be up to 60 seconds late.
17. **Waiting** means open, unfrozen, on that runner, no active run, **not waiting for you** (a question, a plan
    to approve, a review) **and without an open blocker**. The last two are new against the qualification: without them
    every ticket in review would light the dot although no runner is needed. One rule in `ticket/` serves dot and ticket.
18. **Online means the CLI's rule everywhere**: status `online`, heartbeat at most 600 seconds old, lease not lapsed.
    The Runner picker and Move to change to it too, so all screens agree. A crashed runner can then be started.

## Constraints

- Herdr 0.1.21: `machines()`, `exec(..., { cwd, on, timeout })`, `openOverlay`. No new dependency.
- `tests/architecture.test.ts` holds: reads in `repository.js`, writes in `commands.js`, shell and framework name no module.
- Shared values hold identifiers, flags and counts only.
- README and `docs/architecture.md` describe the overlay; `bun run check` passes.

## Left to the builder

Spacing and colours with the existing `ui` components, the gear drawing, and file splits inside each `view/`.

## Unverified

This run has no user session, no Herdr and no network. Task 1 checks these before anything depends on them:

- The JSON:API names of *Private network*, *SSH user*, the SSH address and *assignment*, and whether the owner may write them.
- That `exec` with `on` reaches `bakers` through the login shell, and that the runner outlives that call.
- What `machines()` reports for an unreachable machine.
- What the server does with a run whose runner stays offline for long; the stop text promises nothing about it.

## State of the checks after building (2026-12-27)

Nothing under *Unverified* could be checked in the building run (no user session, no Herdr, no network
to the server). Built accordingly:

- `WRITABLE` lists only autostart. Name, parallel runs, *Private network*, *SSH user* and assignment are read
  only until the live check of task 1; a field that passes joins the table, nothing else changes.
- The contract test against the pinned server 0.11.0 confirms `connection_url`, `assignment`, `max_parallel`, `current_load`,
  `host_key`, `workspace_root` and `conductor_name`. That server has no `autostart`, `ssh_user` or `private_network`: the last two
  stay assumed names. A field the server does not serve shows "Not reported by bakers".
- An SSH address the server does not serve counts as unknown, not as missing: such a machine is "Not set up in Herdr".
- A stop does not wait for ever, unlike decision 9: it ends with an error when heartbeat and lease have both lapsed
  (the runner crashed while stopping) or the runner is gone from bakers, and after ten minutes Stop can be pressed
  again. Otherwise a crashed runner could not be started until Herdr restarts, against decision 18.
