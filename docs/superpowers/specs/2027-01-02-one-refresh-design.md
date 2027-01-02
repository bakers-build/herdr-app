# One Refresh at the Foot of the Left Column: Design

Ticket HERDRAPP-83. Criteria: its `acceptance` comment (AC1 to AC12).

## Why

What someone changes on the web shows in the app only with the next signal or a Refresh, and the Refresh is hard to
find: it is a row in cmd-K and the key `R`, which means something else in every view. cw decided on one global refresh.
It is the line "updated … ago" itself, so the place that says how old the data is also renews it.

**Not wanted:** a refresh button per view, "My runs" at the bottom, a periodic reload, removing the bar at the bottom right.

## What was tried (Herdr 0.1.21, a real window on Linux, 2027-01-02)

| Question | Observed | Follows |
|---|---|---|
| Does Herdr use cmd-shift-R? | No binding in the macOS or the Linux build; the only `shift-r` is a `ctrl` example in its docs. Bound to a bakers command it arrives from a terminal and from the tree; ctrl-R still opens the shell's history search | The shortcut is built |
| Is the window's activity reliable? | Six of six focus changes told within one look of 250 ms, by `window.is_window_active()`, and by Herdr's `window()?.active` within two. Not tried on macOS | Part 4 is built, with `window()?.active`: it is documented by Herdr, null without a window, and the test harness has it |
| Does Herdr's footer stay whole beside a block? | The footer is the mod `sheet-side`, 32 px high (the ticket names `workspace-chrome`, which older layouts have). In a column of 280 px, beside 96 px: "This comput…". Beside 76 px: whole, light and dark, also with `59m ago`; the machine menu and the settings open | One row, our block 76 px |
| The sidebar as a rail (44 px) | Herdr decides by the sidebar's width, not its own: our block covers its two buttons. Hidden, they are whole | Our block is hidden while the sidebar is narrower than the tree needs (120 px) |

## Design

**Layout** (`scripts/layout.js`). The node `sidebar-footer` is wrapped in the row `footer-row`, which takes its size:
first Herdr's block with `{ weight: 1 }`, unchanged otherwise, then `bakers-refresh`, 76 px, route `ticket.refresh`.
A layout without `sidebar-footer` gets no block; cmd-K and the shortcut work there too. Applied twice equals once.

**What it shows.** An icon (a new `refresh.svg` in the mod's icons) and a text, in `type.meta` and `muted`, with the
footer's border above. The states, first match wins:

| State | Icon | Text | Tooltip |
|---|---|---|---|
| a full read is noted or open, or the first load runs | turns | none (`Refreshing…` needs 87 px) | `Refreshing…` |
| offline | still | `offline` | the failure's message |
| another failure, read before | still | `59m ago` | the failure's message, then `updated 59m ago` |
| another failure, never read | still | none | the failure's message |
| read before | still | `59m ago` | `updated 59m ago` |
| never read, no failure | still | none | `Refresh` |

The tooltip ends with the keys that are bound to `bakers.refresh`, as cmd-K writes them: `updated 1m ago (cmd-shift-R)`.
Without such a binding it has no keys. The age is that of the last full read (`store.updated`), as today.

**Redrawing.** The block is a copy of its own: it follows signals, and looks every 300 ms whether what it would show has
changed (`poll`), so the age moves on. The end of a full read signals, so the icon stops at
once and not only with the next look.

**One function.** The click, *Refresh* in cmd-K, cmd-shift-R and `R` in a project all run `refreshAll`. While a full read
is noted or open it does nothing. Offline it reads again.

**`R` in a project** had the runners read too, through the registry type `project.refresh`. The runner module now
registers `reads` of its own that act on a full read only, as the project module does, so the global refresh covers
them from everywhere, and `project.refresh` goes. `R` in the tree and in a ticket stay as they are.

**Back to the window.** A window task looks every 250 ms at `window()?.active`. From inactive to active it calls
`written()`, unless it did so less than 10 s ago; such a return is skipped, not made up for. The first look only remembers,
and no window (null) changes nothing. A round of changes never turns the icon: only a full read does.

**Bottom right.** The text goes; the block `bakers-status` stays, empty, since it runs the key commands and the window
tasks. The registry type `status.item` stays and has no contribution.

## The run's calls

- 76 px and the turning icon alone, instead of a line of its own above the footer: the ticket prefers one row.
- The rail hides the block. The ticket does not name the rail; Herdr's buttons must stay usable.
- Between 120 px and about 280 px the block stays and Herdr cuts its own label, as it does for a long machine name. The
  criterion speaks of the default width; the machine menu and the settings are still there.
- The return to the window brings tickets, runs, comments and threads, as every `written()` does. A project's own data and
  the runners are not in a round of changes: they come with a Refresh, the runners also every minute, as today.
- The boards still show the text at the bottom right: a deviation cw wants.
- `Dockerfile` of the shots: if `@bakers-build/bakers@next` still can not be installed in `working` (on 2027-01-02 one of its
  packages was not published), it takes `@latest`, as the CI job `e2e` does. This is the one change to build configuration.
