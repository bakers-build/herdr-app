# herdr-app

bakers.build inside the Herdr Desktop app: mods that show a project's tickets and one
ticket's state next to the agent terminals, so a developer does not switch to the browser.

## Status

The layout with the Tickets list (frame R2-4) and the right panel as the selected ticket's work
area are built as one mod, `bakers`. The panel shows the whole ticket (header, state,
description, comments, agent, properties, activity) and, below it, the live run of
that ticket with its terminal, 50/50 and resizable. A ticket never opens as a tab. Herdr places
the mod in several blocks, tabs and overlays; each copy gets a route (`ticket.list`,
`ticket.context`, `ticket.run`, `ticket.actions`,
`project.list`, `project.context`, `project.filter`, ...), and the router runs that route's view. The code is split into a
small framework (logic: `core`, `form`, `list`; drawing: `ui`) and modules (`ticket`, `runner`,
`machine`, `project`, `thread`, `shell`), each with its model, repository, commands, store, lists, view modes, forms,
operations, views and routes. See [docs/architecture.md](docs/architecture.md).

## Projects

The rail's button Projects opens a tab beside Tickets with every project you can read, under its
workspace, with its key, its open tickets and its active runs. The selected project shows in the
right panel, beside the list: description, repository, environments, runners, threads and open tickets. A
ticket opens in the panel, and the link above it (`‹ <project>`) leads back; its runners are
started, stopped and set up right there. Show tickets shows the project's tickets in the Tickets tab, Open on the web its page
in bakers. The projects themselves are only read here, and the names and values of their variables are never
shown. After an update from a version without this panel, run the installer again.

**Open as space** in the open project shows the Herdr space of its checkout, whatever that space is
called, or makes one with the project's name. A checkout is the folder of one of your own runners in
the project, online or not, on a machine Herdr is connected to. The only one on this computer is
taken, else the only one there is; otherwise a menu asks, this computer first. Without a checkout the
button is off and the reason stands below it. Symlinks, and `~` on other machines, are not resolved:
for such a folder Herdr may make a second space or refuse it.

**Threads** in the open project are agent conversations without a ticket. New thread needs a runner
of your own in that project whose executor is `herdr-core`; without one the button is off and says
why. A press on your running thread opens its terminal in a modal, once Herdr is connected to its
machine. There Esc goes to the agent, and Close leaves the thread running. End asks first and is
final: an ended thread cannot start again.

## Runners

A runner is operated in its project. The open project lists its runners, each online or offline, with
*Start runner* or *Stop runner*. Stop names the tickets with an active run and asks in place first. A
click on a runner's name unfolds *Autostart* and *Assignment*, which save on the click.

This works for your own runners; start and stop also need Herdr to be connected to the runner's
machine. Otherwise the button is off and says why, and another person's settings are text. A runner
whose project you cannot open is managed on the web or with the `bakers` CLI.

A ticket shows its runner under *Agent and runner*: a click on the name opens the runner's project.
While the runner is offline, *Start runner* stands there, and the ticket says when it waits for it.
cmd-K offers *Start runner* for your offline runners once you type.

## Machines

*Show agent* works for a run on any machine Herdr has. Herdr gets your bakers machines by a click,
never on its own:

- **From Herdr's list.** *Add a machine* lists every machine you see in bakers with an SSH address, as
  `bb-<name>`; click Add.
- **From a ticket or a project.** When a runner is on a machine Herdr does not have, *Add <name> to
  Herdr* stands beside it. If it fails, the reason shows there.

Herdr's name for a machine may differ from the one in bakers: the mod compares the `machine_id` in the
machine's `~/.bakers/machine.config.js`, and only that value leaves the machine. A machine's name,
parallel runs, *Private network* and *SSH user* are changed on the web.

Both ways need one line at the top of your `~/.ssh/config`: `Include bakers-machines`. The first click on
such a button, or *Show bakers machines in Add a machine* in cmd-K, shows the line and asks. If your
config is a link or cannot be written, the mod leaves it alone and you add the line yourself. The
machines are in `~/.ssh/bakers-machines`, which the mod rewrites when bakers changes, so
`ssh bb-<name>` works in a terminal, too. ssh takes the first value it finds: options of your own that
stand above the line and outside a `Host`, such as `ForwardAgent yes`, apply to these machines, too.

The machine needs herdr-core and must answer; for one in your private network this computer must have
joined it. A machine keeps its `bb-` name, also when it is renamed in bakers. One that is gone from
bakers stays in Herdr, no longer reachable, until you remove it (`hc machine rm <name>`); its name
stays reserved in `~/.ssh/bakers-machines`, so it never leads to another machine.

ssh accepts a machine's host key on the first connection, unchecked, and keeps it in your
`known_hosts` as `bakers-<machine uuid>`. If the key changes later, ssh refuses the machine. If you know
why it changed, `ssh-keygen -R bakers-<machine uuid>` forgets the old one.

After removing the mod, delete the line and `~/.ssh/bakers-machines`; the mod never removes the line. Remove
the `bb-` machines from Herdr first: that file is what keeps each name with its machine, and without it
a name may be given to another one.

## Releases

Needs Herdr Desktop (started once), [Bun](https://bun.sh) and a signed-in `bakers` CLI on the
PATH.

**Download.** Take `herdr-bakers-<version>.zip` from the latest release on
<https://github.com/bakers-build/herdr-app/releases/latest>. Pre-releases
(`<version>-next.<n>`) are built from `next` and are marked as such.

The mod also calls the `herdr-app` command to show a run in the ticket panel: it must be on the
PATH or in `~/.local/bin`, where Herdr's installers put it.

**Install.** Unpack it and run the installer; it needs no `bun install`:

```sh
unzip herdr-bakers-<version>.zip
bun herdr-bakers-<version>/scripts/install.ts      # --dry-run shows what it would write
herdr-app do layout.switch --name bakers
```

The first line it prints is `installing bakers <version>`.

**Update.** Download the newer ZIP and run its installer the same way. It replaces the installed
mod files, removes the ones a newer release dropped and rewrites `layouts/bakers.json`; your keys
are kept. If Herdr is open, the installer quits it first and starts it again at the end, and says
so; your terminals keep running. An open window would otherwise write its old layout back and lose
the project while the mod reloads.

**Check the version.** The installed version is the `version` in
`~/.config/herdr-app/mods/bakers/mod.json` (`$HERDR_APP_HOME/mods/bakers/mod.json`). A copy
installed from a git checkout shows `0.0.0-dev`.

## Install

From a git checkout, for development. Needs Herdr Desktop (started once) and a signed-in `bakers`
CLI on the PATH.

```sh
bun install
bun run install:herdr            # --dry-run shows what it would write; --from <layout>
herdr-app do layout.switch --name bakers
```

The installer syncs the mod into `~/.config/herdr-app/mods/` (`$HERDR_APP_HOME` honored),
writes `layouts/bakers.json` from your `main` layout and adds the keys below to `keys.json`.
It never overwrites a key you already use; it prints the ones it kept. An open Herdr is quit
and started again, as under *Update*. Run it outside a sandbox: if it cannot reach Herdr's
socket, it stops before writing anything.

## Try a branch

See a branch in a real window before it is merged, beside your everyday Herdr, which keeps running
unchanged. In a checkout of this repository, on macOS or Linux:

```sh
bun run try HERDRAPP-66            # a ticket: the branch on origin that carries it
bun run try feat/some-branch       # or a branch
bun run try --close HERDRAPP-66    # close the test window and remove its folders
```

**The test window works on real tickets: a change made there is real.**

It needs what *Install* needs: Herdr (started once) and a signed-in `bakers` CLI on the PATH. Your
checkout stays as it is, with its branch and its uncommitted changes. Only what is pushed to `origin`
shows. An amber bar at the foot and the window's title name the branch and the short commit.

Run it again to replace the window with the branch's newest commit: the settings, the selected project
and open shells of that test window stay. Each branch has its own window, and all of them can be open
at once.

`--close` also works once the branch is gone from `origin`. It ends the shells opened in the test window
and removes `~/.herdr-try/<branch>-<hash>`, where everything of it lies, herdr-core's state for it and the
ref `refs/herdr-try/...` in the checkout. It refuses while an agent's run lives in the test window, and in a
terminal of that window.

Good to know:

- Tickets, runners and `~/.ssh/bakers-machines` are the real ones.
- The test window has its own herdr-core. It does not show the terminals of your everyday Herdr, nor its
  machines, so *Show agent* does not reach a run there. Add a machine as in any new Herdr.
- *Start runner* is fine: that runner belongs to your everyday Herdr and outlives the test window. Do not
  start a runner in a shell of the test window.
- Another layout than `bakers` has no bar; the title stays.
- Herdr does not update itself from a test window.
- When something fails, the message names the step and Herdr's log.

## Keys

| Key | What it does |
|---|---|
| cmd-B | Herdr's sidebar (Spaces and Agents; the mod adds no box to it) |
| cmd-shift-T | Ticket panel: the selected ticket and its live run, placed like the web ticket page (see *Terminal deviations*); its tabs Overview, Testing (with the label `ready-to-test`: the testing instruction and test links) and Runs (every run); Edit... on Description opens a popup: cmd-Enter saves, Esc cancels; a long Description or Acceptance criteria shows its start and More (Less folds it again). Comments (acceptance, summary, documents, the testing instruction) are read-only |
| cmd-shift-O | Go to ticket |
| cmd-shift-B | Tickets tab |
| cmd-shift-N | New ticket |
| cmd-K | Actions of the selected ticket (on the Tickets tab or while the panel shows it) and the bakers commands |
| Tickets tab | Up/Down select (the panel follows), Enter, cmd-Enter or a double click show the ticket in the panel, `/` filter, N new ticket, R refresh; the filter bar narrows the list: My runs, Mine, State, Label, Type, Clear. My runs lists the tickets with an active run on one of your runners |
| Projects tab | Up/Down select (the panel follows, once it shows a project), Enter, cmd-Enter or a double click show the project in the panel, `/` search by name, key or workspace, Esc clears it, R refresh |
| Project panel (once clicked into) | R reads the project again |
| Ticket panel (once clicked into) | E Edit... (estimate, parent, type, recipe), X Cancel ticket..., F Freeze... or Unfreeze..., Y copies the identifier, G shows the agent and focuses its run, R moves the run, D shows the next document tab, T goes to the next tab (Overview, Testing, Runs); a click on the title edits title and description: cmd-Enter saves, Esc cancels. Restart runs... is in `...` and cmd-K |

The panel takes 70 % of the work area and the list 30 %, also while a run shows; a dragged width
stays. Hide in the run's header leaves the run alone and gives the ticket the full
height until Show agent (G).

The run's header is a tab bar: the agent's tab `Run <n>` first, then `Shell 1`, `Shell 2`, ...
each with a close control, then Execute and Hide. Execute (only for a live run with a known
folder) starts the machine's own shell in the run's folder, local or on the run's machine, as a
new tab; focus stays where it is, and a failure shows a toast. The header shows the shown
terminal's address and machine. Shells belong to their ticket, stay when you select another
ticket and come back, and leave when they exit. When the run ends they keep running unseen and
return with the next run; Close or their own exit ends them.

Every change of state, freeze, move, cancel, restart or edit asks first; Esc writes nothing.

## Terminal deviations

The Ticket panel places a ticket's content where the web ticket page does: the canvas zones
(Description, Acceptance criteria, Documents with one tab per document), then the
inspector (Properties with one field per line, Relations and Code, both collapsed under
a rule with their summary), each in the web's order. The web's placement is a copy of
bakers-build `next` 5b8874c1 (`tests/fixtures/web-placement.ts`): herdr-app cannot read
bakers-build in CI, so a later web redesign passes here until that copy is refreshed. From 760
pixels wide on, the inspector is a 320-pixel column beside the canvas and each scrolls on its own;
a narrower panel stacks the inspector below the canvas in one scroll. Herdr has no
hover and works by keyboard: D moves to the next document tab, as a click on it does. The
tabs Overview, Testing (only while the ticket carries `ready-to-test`) and Runs switch with T,
since Tab moves Herdr's focus. The ticket's actions follow the web's order and keys (E, X, F, Y),
except Restart runs..., which has no key because R stays Move to...; the panel's own actions
come after the web's. No comment is edited anywhere: acceptance, summary, documents and the
testing instruction are read-only; only the description, a field of the ticket, is edited. The
inspector's properties are edited as on the web, each pick saved at once: a click on Assignee,
Reviewers, Type, Priority, Labels, Runner, Recipe, Parent or Blocked by opens its picker (Up,
Down, Enter, Esc); a list field (Reviewers, Labels, Blocked by) toggles and stays open. The
field then says Saved, or the server's reason. Runner, Type and Recipe have no clear row: the
bakers tools cannot empty them. The Labels picker offers the workspace's labels and makes no new
one. Estimate and Origin are edited in place: a click turns the value into a field, Enter or
leaving it saves, Esc cancels; the estimate reads 4 (hours), 4:30 or 8h 30m, the origin a full
http or https URL, and an empty one clears it. Rows are not reached by keyboard: Herdr's panel
has no focus per row, so a click opens them. Origin opens with Open beside its value; Spent is
read-only. Before a save the ticket is read again: when the field changed
meanwhile, nothing is written and the field says so, showing the new value. This is a read,
then a write, not one atomic step: a change landing between the two is still overwritten. The
field's note shows for ten seconds. A closed ticket
takes only Estimate and Origin, once it is done or cancelled, as the server does; its other
rows are read-only and say why.

Every other difference, one line each (`tests/ticket/placement.test.ts` fails on one that is
missing here or no longer true):

- `canvas:sub-tickets` — the mod does not read sub-tickets
- `canvas:runs` — the runs are in the tab Run beside the ticket
- `canvas:summary` — on the web the summary is the header band's; the panel keeps it as a read-only zone
- `canvas:activity` — the web shows activity in its run trail; the ticket's middle keeps an Activity list
- `inspector:reviews` — the inspector has no Reviews group: a review is read in its document tab and under Comments
- `inspector:ticket-overview-sidebar` — the web's addon slot; the mod draws no addons
- `inspector:billing` — the mod does not read billing
- `inspector:links` — the web shows links elsewhere; the panel lists every link to open it
- `inspector:status` — Frozen with Freeze... or Unfreeze..., which the web has in its header
- `inspector:agent-and-runner` — the live agent's line and Show agent, Move to..., Cancel run...; the ticket's runner, online or offline, with Start runner
- `property-rows:assignee-user-id-reviewers` — one property per line: Assignee and Reviewers do not share a row
- `property-rows:ticket-type-priority-labels` — one property per line: Type, Priority and Labels do not share a row
- `property-rows:conductor-id-recipe` — one property per line: Runner and Recipe do not share a row
- `property-rows:time-estimate-time-logged` — one property per line: Estimate and Spent do not share a row
- `reviews:write` — reviews are not written from the panel
- `reviews:list` — the panel has no separate list of reviews; see `inspector:reviews`
- `code:environments` — the mod does not read environments
- `code:env-vars` — the mod does not read environment variables
- `code:deployments` — the mod does not read deployments
- `side:run` — the live run's terminal, else the earlier runs: Herdr shows the terminal itself
- `side:properties` — the web's inspector is a column beside its canvas; here it is a tab
- `side:comments` — the web has no list of comments; the tab has the whole thread
- `side:testing` — the web's tab Testing, beside the ticket's text instead of in its place
- `tabs:overview` — the ticket's text always stands in the middle; no tab leads to it
- `tabs:testing` — see `side:testing`
- `tabs:runs` — see `side:run`
- `tabs:markdown` — the mod draws Markdown itself; there is no source view
- `testing:ticket-testing-sidebar` — the web's addon slot on the Testing tab; the mod draws no addons
- `actions:addons` — the mod draws no addons
- `actions:copy-link` — the mod does not know the ticket's web address
- `actions:show-agent` — the panel's own: the live agent of the run
- `actions:change-state` — the panel's own: the web changes state from its state pill
- `actions:move-to` — the panel's own: another runner runs the ticket
- `actions:cancel-run` — the panel's own: cancels the active run only
- `edit:assignee` — the inspector's Assignee row sets it; the Edit... dialog has no user picker
- `edit:reviewers` — the inspector's Reviewers row sets them; the Edit... dialog has no user picker
- `edit:runner` — Move to... sets the runner
- `edit:spent` — the bakers tool writes no time spent
- `edit:labels` — labels are removed with × and added with + under Properties

## Data

Reads go to the bakers JSON:API with your own sign-in: the mod asks `bakers auth token` (CLI
0.10.1-next.11 or later) for a short-lived token, keeps it in memory only and asks again
after a 401. With an older CLI it reads through `bakers dropsh` instead. Writes (comment,
edit, state, freeze, move, cancel, classify, labels, autostart) go through `bakers tools`. Starting
and stopping a runner runs `bakers runner start` or `stop` in its folder, on its machine.
The mod puts no ticket content into Herdr's shared state; an inspector save shares its outcome
(identifier, field, "Saved" or the server's reason) so the panel shows it at the field.

Mine is the tickets assigned to you: the mod reads the signed-in user from the API. Only when
that fails is Mine disabled and shown with the "API" chip. Still shown with the chip: the
allowed transitions (the state menu lists every state; the server refuses what the workflow
forbids). Assignee, reviewers, the closing date, the runner list, the machine and activity
come from JSON:API.

Screenshots of a UI change, before and after: [docs/screenshots.md](docs/screenshots.md). The Herdr
files this follows: [docs/herdr-reference.md](docs/herdr-reference.md).

## Development

Needs [Bun](https://bun.sh) 1.4.4, the version Herdr uses:

```sh
curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.4"
bun install
bun run check   # every check below, as CI runs them; or `just check`
```

### Checks

`bun run check` runs, in order (CI job `test` runs the same steps):

- Actionlint (CI step; `bun run lint:ci` runs the same pinned image locally, needs Docker):
  the workflow files, including shellcheck on their `run:` scripts.
- `bun run lint`: Biome; unused imports and variables, floating promises and `console` in `mods/`
  are errors; functions that are too complex, too long or take too many parameters are warnings.
- `bun run format:check`: Biome formatting.
- `bun run typecheck`: `tsc` with `strictNullChecks` and `noImplicitAny` against the vendored
  Herdr types in `types/`.
- `bun run hygiene`: no committed cache, runtime or Herdr-written file (`.dropsh/`, `dist/`,
  `coverage/`, `mods/**/gpui-kit.d.ts`, ...).
- `bun run herdr-types`: the vendored Herdr types match `types/herdr-version.json`, and so does an
  installed `herdr-app`.
- `bun run dead-code`: Knip; an unused export, file or package fails (`knip.jsonc`).
- `bun run test:contract` (CI job `contract`; needs Docker, not part of `check`): starts the
  newest bakers dev server (`php:next`) on SQLite, seeds its e2e test world, and runs
  `tests/contract/*.test.ts`, the mod's JSON:API reads, against it with a real token.
- `bun run herdr-check` (CI job `herdr-check`, not part of `check`): loads each mod in the pinned
  Herdr (`herdr-app check`), which renders its eager elements in a hidden window. Uses `HERDR_APP`
  or an installed `herdr-app`; otherwise (Linux, as in CI) it downloads the pinned build from
  `releases.herdr.dev` and verifies its checksum (`types/herdr-version.json`).
- `bun run test:e2e` (CI job `e2e`; needs Docker, the bakers CLI and Herdr, not part of `check`):
  the real Herdr window with the mod against the seeded server, every home in a temp directory.
  Without a herdr-core on `PATH` it downloads the pinned one on Linux (`types/herdr-version.json`).
  On macOS it opens a real, isolated Herdr window. `KEEP=1` keeps it all for a look.
- `npm run shots` (needs only Docker and Node, not part of `check` or CI): real screenshots of the running
  Herdr before and after the branch's change, required for every ticket that changes the UI;
  `npm run shots:serve` shows them ([docs/screenshots.md](docs/screenshots.md)).
- `bun run test`: `bun test --coverage`, then a repo-wide floor (lines 92 %, functions 90 %) that
  also fails on a source file no test loads. To run one file, use `bun test <file>`.

`bun run format` rewrites files to the house style. Which Herdr conventions this follows, and
where and why it deviates, is in [docs/conventions.md](docs/conventions.md).

## Release flow

As in bakers-build: `next` is the integration branch, `main` the release branch.

- Feature tickets branch from `next` and squash-merge into it; the PR title becomes the commit, so
  CI (`pr-title`) requires a Conventional Commits title (`feat(scope): …`, `fix: …`, `…!:` for
  breaking).
- The version comes from those commits since the last `v*` tag: breaking → minor while 0.x, major
  from 1.0; `feat` → minor; `fix`/`perf` → patch; other types release nothing. The repo's
  `mod.json` stays at `0.0.0-dev`; the release ZIP carries the real version.
- Dry run: `bun run release:version <SHA> --notes -` prints the next version and the notes, or
  nothing when there is nothing to release. `bun run release:package <version>` builds the ZIP into
  `dist/`.
- Every push to `next` with releasable commits publishes a pre-release `v<x.y.z>-next.<n>`.
- A deployment ticket (recipe `deploy-and-release`) freezes a SHA of `next` and merges it into `main`
  as `chore(release): <x.y.z>` with a merge commit. The `release` job on `main` tags that SHA
  `v<x.y.z>` and creates the GitHub release with the notes and the ZIP. `WORKFLOW.md` lists what
  herdr-app uses instead of the recipe's deploy, login and `npm view` checks.

Maintainer checklist, once, after the release flow lands on `main`:

1. Create `next` from `main` at that merge (`v0.1.0` is then reachable from both).
2. Set the project's base branch in bakers.build to `next`, and the forge merge rules in
   `.bakers/project.config.js` to `next`: squash, delete source; `main`: merge commit, keep source.
3. Set the GitHub default branch to `next`.
4. Make `test` and `pr-title` required checks on `next` and `main`. Allow merge commits, and set the
   squash default commit message to "Pull request title and description".
5. Create the release environment (`branch: main`; `base_url`: the repo's releases page, which is
   not checked) for deployment tickets.

## Not planned

- Changes to the Herdr Desktop app itself or to the bakers CLI.
