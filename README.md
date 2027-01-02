# herdr-app

bakers.build inside the Herdr Desktop app: mods that show a project's tickets and one
ticket's state next to the agent terminals, so a developer does not switch to the browser.

## Status

One mod, `bakers`, gives Herdr a layout for tickets. The sidebar shows a **tree of your projects and
their open tickets** in place of Herdr's Spaces, and below it **your active runs** in place of the list of agents. A click opens a project or
a ticket in the **middle**, and the **sidebar on the right** shows, tab by tab, what belongs to it.
Herdr's own tabs and terminals are still there behind it and go on running; a new tab, another space or
*Show* under Spaces brings them to the front again. Each project and ticket you open has a **tab** in the
tab bar.

Herdr places the mod in several blocks and overlays; each copy gets a route (`ticket.tree`,
`ticket.context`, `project.context`, `thread.main`, `shell.side`, ...), and the router runs that
route's view. The code is split into a small framework (logic: `core`, `form`, `list`; drawing: `ui`)
and modules (`ticket`, `runner`, `machine`, `project`, `thread`, `shell`), each with its model,
repository, commands, store, lists, view modes, forms, operations, views, components and routes. See
[docs/architecture.md](docs/architecture.md).

## The tree

Each project shows the number of its open tickets and, after a green dot, how many of them have an active run on
one of your runners. A click on the dot, or `M` with the keys in that project, unfolds it and leaves only these
tickets; another one shows all again. It goes off by itself when your last run there ends, and with a restart.
The arrow beside its name unfolds it, and it stays unfolded over a restart; a click on the row opens the
project. `+` makes a new ticket in that project; it stands at an unfolded project, and at another one under the
pointer or with the keys on it. `N` does the same for the row the keys are on. A ticket's row has its identifier
and its title, the newest ticket stands on top, and while a run is active the mark of what it does. The pointer on the mark says more:

| mark | the run |
|---|---|
| red disc | is blocked: its agent asks for something and waits for you |
| yellow pause sign | waits: its agent has been idle for more than 10 minutes |
| grey hollow ring | is unknown: this Herdr sees no terminal of it, or the terminal reports nothing |
| green disc with a growing ring | works |
| three grey points | starts |
| green ring with a core | is idle: its agent has finished its turn |

The same marks stand in the ticket's header, on a project's tabs Runs and Threads, and at its epics.

A project without open tickets is found by the search only. So is an epic: it holds other tickets and is no row
of its own. The project's *Overview*, the search, the filter *Type: epic* and cmd-K lead to it.

The row above the projects has their number. *Pin project* in a project's Actions marks it with a pin, and the
pin button in that row, or *Pinned projects only, on or off* in cmd-K, leaves only the pinned ones; the search still looks
in all. Both stay over a restart, on this computer.

- **Search** (`/`) looks in the tickets' identifiers and titles and in the projects' names, keys and
  workspaces.
- **Filter** (`F`, or *Filter projects and tickets...* in cmd-K) opens in two steps: State, Label, Type, Mine, My runs or Project, then its values, with a search for
  labels, types and projects. State takes several values. Project offers the projects with open tickets and takes one at a time; it
  narrows the tree only. My runs leaves the tickets with an active run on one of your runners; *My runs on or off*
  in cmd-K does the same. Choosing a value again lets go of it (for State: *Open*). The state *Recently
  closed* lists the closed tickets, read page by page.
- **The filters that are on** stand in the row above the projects: *1 filter*. A click on it, `shift-F` or
  *Active filters...* in cmd-K lists them: `×` or Delete takes one away, *Clear all* every one, and a click or Enter
  opens its values.

A search or a filter leaves what matches and its projects. It folds and unfolds
nothing: a folded project shows how many of its tickets match, and what you fold meanwhile stays so. What is
open in the middle stays. Enter in the search opens the first match. Up and Down go to a row while the field
keeps the keyboard; then Left and Right fold, until you type again or press Enter.

**Refresh.** The foot of the left column, beside *This computer* and the gear, says how long ago everything was read: `1m ago`.
A click there reads everything again, and so do cmd-shift-R from anywhere, also from a terminal, *Refresh* in cmd-K, and `R` in the tree and in a
project. While that is under way the icon turns and another click does nothing. `offline` means that bakers was not
reached: a click tries again. The tooltip says it in full.

You rarely need it. The app reads what changed when a runner on this computer wrote to bakers, when a run's
or a thread's terminal starts, ends or stops working, also on a connected machine, after your own changes, and when you
come back to the Herdr window, at most once in 10 seconds. No ticket, run,
comment or thread is read on a timer. So what someone changes on the web shows when you return from the browser; so does what was
deleted. What belongs to a project itself, such as its description and its figures, comes when you open it or with Refresh. On a bakers server without the list of changes a deleted ticket or thread goes only with Refresh.

## Your active runs

Below the tree stand the runs going on now on **your own runners that are online**, one row each: the mark of what the
run does, the ticket's identifier and its title. The heading has their number. A run that waits for you stands on top and
says *needs you* and what it asks for; the others follow, the newest first. The list follows by itself when a run
starts, ends or begins to wait; a runner that comes online or goes offline shows within a minute.

A click on a row, or Up, Down and Enter once you clicked into the list, opens the run's terminal large in an
overlay, ready to type into. What is in the middle stays as it is. A run whose terminal cannot be opened here says
why in its row, for example *The run is on vps, which Herdr is not connected to*.

**In such an overlay Esc closes it**, and the run goes on; the keyboard goes back to where it was. It also closes as soon
as you open something else, such as cmd-K or a tab. To send Esc to the
agent, press *Send Esc* in the overlay's bar. In the tab *Run* and in Herdr's own tabs Esc goes to
the agent as ever. Esc closes every other overlay of the mod too, the top one first.

## The tabs

A click or Enter in the tree opens a project or a ticket in a tab of its own, before Herdr's tabs. It stays
until its `×`, also over a restart; opening the object again goes to its tab. Moving through the tree with the
arrow keys uses one tab for all, with a dashed border: the next row replaces it, and Enter or a click keeps it.

Closing the tab in front shows its neighbour, and after the last one Herdr's terminals. It ends
nothing: runs, threads and terminals go on.

## Projects

An open project shows its name, group and ticket key in the header and, below it, two tabs: **Conversation**,
its main thread, and **Overview**. *Actions* in the header (A) has *New ticket*, *New thread* and *Open on
the web*, the project's page in bakers.

- **Main thread:** the live terminal of an agent conversation without a ticket, ready to type into. It stays
  the same thread until it is resolved, also when you reopen an older one; then the oldest of your own
  threads that goes on takes its place. Without one, *Start conversation* makes it and asks for a runner only when you have several. When
  the terminal cannot be shown here, the middle says why.
- **Overview:** the figures of a period (*This month* at first; a press on it offers the others), the open
  epics with how many of their tickets are closed, and the description. An epic has the mark
  of its most urgent run; a press opens the epic. The open tickets are counted
  without the epics. Who may not see the project's figures in bakers sees none here. All of it is read
  when the project opens and on R; a new period reads the figures alone.
- **Tab Threads:** the project's other threads in two groups, **Active threads** and **Resolved threads**,
  each with its number. A press on a heading opens or closes the group; *Resolved threads* is closed at
  first. A row has the machine the thread runs on and, while it runs, the mark of what it does; one
  that failed or stopped says so, with the reason. One of yours that has just failed shows below the closed
  heading too. *New thread* stands below. The conversation is not among them, nor in the tab's number, which
  counts the active ones; cmd-K resolves it with *Resolve conversation...*. A press on one of your running
  threads opens its terminal in a large overlay: Esc and Close leave the thread running, and *Send Esc* sends Esc to
  the agent. A new thread needs a runner of your own in that project whose executor is `herdr-core`; without
  one the button is off and says why.
- **A thread's menu:** `...` shows in the row under the pointer or the keyboard, for your own threads.
  *Resolve...* asks first and closes the terminal. *Reopen* has the runner go on with a resolved thread's
  conversation; the row says *reopening…*, and why when it was refused. Which agents and runners can do that
  is up to bakers. *Delete...* asks first and is final; a worktree the runner kept is named. What is not
  possible now is off and says why.
- **Tab Runs:** the project's tickets with an active run. A press opens the run's terminal in the overlay, or
  its ticket when the terminal is not here.
- **Tab Properties:** repository, default branch and environments. The project itself is
  only read here, and the names and values of its variables are never shown.

cmd-K has *Spaces...*, see [Spaces](#spaces).

## Tickets

The header over both columns shows the open ticket's project, identifier, title, state, type, recipe and links; a
press on the state offers the others, and *Actions* (A) has what can be done with it. The middle shows its text,
one tab at a time: **Description** with the Acceptance criteria, **Plan** and **Summary**, these two only with
such a comment, and **Testing**, only with the label `ready-to-test`: the testing instruction and the test
links. It is only read here: title, description and comments change on the web. The rest stands in the tabs
beside it, half and half:

- **Run:** the live run's terminal, ready to type into. cmd-K has *Large*, which opens it in an overlay over the
  whole window (Close there leaves the run alone), and *Execute* (with a known folder), which starts the machine's
  own shell in the run's folder, here or on the run's machine. It shows here as a tab `Shell 1`, `Shell 2`, ...
  with a close control, and the ticket opens if another one was open. With such a tab, *Execute* and *Large* stand
  above the run too.
  Shells belong to their ticket and come back with it. When the run ends they keep running unseen and return
  with the next run; Close or their own exit ends them. Without a live run the tab lists the earlier runs; a
  click on one shows its result, agent, start, end and duration, and below them its error log, if it has one. The
  newest run is unfolded by itself when it failed. Of a long log the last 200 lines (at most 16,000 characters) show,
  and a line above them says so; *Copy* takes the whole log, without color codes. The log is read when the run is
  unfolded; if that fails, *Retry* stands there. Only an admin, the runner's owner and whoever may edit the ticket
  may read it: everybody else sees that they may not.
- **Properties:** its fields, what blocks it and what it blocks, its run and its code. What stands in a frame can be
  changed: one with an arrow is chosen from a list, the estimate is typed, and a round `+` adds a label or a
  blocking ticket. What has no frame is only read. A click on a related ticket opens it.
- **Comments:** all of them, by their first line; a click opens the whole text.

While the ticket is open, cmd-K has *Spaces...*, see [Spaces](#spaces).

The project's name in the header leads to it. The sidebar's width is kept apart for tickets,
projects and Herdr's own tabs, also over a restart. With Herdr's tabs in front it shows Files and Changes;
their buttons at the right of the tab bar are there only then, as both follow the terminal's folder.

## Spaces

A space in Herdr is a folder on one machine, with its tabs and terminals. *Spaces...* in cmd-K with a project or a ticket
in front lists the runners on the machines Herdr is connected to, yours
and other people's, online or not, this computer first. Each row names the machine and the folder:

- *Open* makes a space of the folder and brings it to the front; *Show* stands there when the folder has one
  already, whatever it is called. The tab of the project or ticket leads back; a ticket without one gets it.
- **A project's** rows are its runners with their checkouts. Your own runners are also operated here, see
  [Runners](#runners).
- **A ticket's** rows are the runners that worked on it, each with the worktree of its newest run that has
  one, also in review and between two runs. The space is named after the ticket. A run in a VM
  (`microsandbox`, `sbx`) worked on the VM's own disk, so *Open* is off and says so.

A ticket not read since the last Refresh is read again as the dialog opens; until that is done *Open* is off. The
folder is checked first; until that is done and the new space is there its *Open* is off and says so. When the folder is gone or
cannot be checked, a message says so and no space is made. Without any row the
dialog says why. The app never closes a space and never removes a folder: bakers does that with the worktree.
Symlinks, and `~` on other machines, are not resolved: such a folder may get a second space.

## Runners

A runner is operated in its project: *Spaces...* from cmd-K lists its runners, each online or offline, with
*Start runner* or *Stop runner*. Stop names the tickets with an active run and asks in place first. A
click on a runner's name unfolds *Autostart* and *Assignment*, which save on the click. A message tells how a
start or stop ended, also when the dialog is closed by then, and that a setting was not saved when it is.

This works for your own runners; start and stop also need Herdr to be connected to the runner's
machine. Otherwise the button is off and says why, and another person's settings are text. A runner
whose project you cannot open is managed on the web or with the `bakers` CLI.

A ticket shows its runner in the tab Properties, online or offline, and says when it waits for it.
cmd-K offers *Start runner* for your offline runners once you type.

## Machines

*Show agent* works for a run on any machine Herdr has. Herdr gets your bakers machines by a click,
never on its own:

- **From Herdr's list.** *Add a machine* lists every machine you see in bakers with an SSH address, as
  `bb-<name>`; click Add.
- **From cmd-K.** Once you type, *Add <name> to Herdr* stands there for each machine Herdr does not
  have. A message says how it ended.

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

The mod also calls the `herdr-app` command to put a terminal beside a ticket or a project: it must be on the
PATH or in `~/.local/bin`, where Herdr's installers put it.

**Install.** Unpack it and run the installer; it needs no `bun install`:

```sh
unzip herdr-bakers-<version>.zip
bun herdr-bakers-<version>/scripts/install.ts      # --dry-run shows what it would write
herdr-app do layout.switch --name bakers
```

The first line it prints is `installing bakers <version>`.

**Update.** Download the newer ZIP and run its installer the same way. It replaces the installed
mod files, removes the ones a newer release dropped and rewrites `layouts/bakers.json` and the two bakers
themes; your keys and your theme are kept. If Herdr is open, the installer quits it first and starts it again at the end, and says
so; your terminals keep running. An open window would otherwise write its old layout back and lose
the project while the mod reloads. The first update from a version with the tabs Tickets and Projects needs
nothing else: it puts the tree in their place and closes them.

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
It also brings the themes `bakers-light` and `bakers-dark`; see [The look](#the-look).
It never overwrites a key you already use; it prints the ones it kept. An open Herdr is quit
and started again, as under *Update*. Run it outside a sandbox: if it cannot reach Herdr's
socket, it stops before writing anything.

## The look

Herdr looks like bakers on the web: same colors and fonts, in light and dark by your system's mode. The
installer copies the two themes to `themes/` and names them in `settings.json`, for all of Herdr, only
when no theme is named there. The fonts come with the mod; nothing is installed on your computer, and the
terminal keeps its font.

**Another theme.** Pick one in Herdr, or `herdr-app do app.theme --name moss`: it wins, also after an update. To
keep the bakers theme off for good, name yours in `settings.json` (`"theme": "moss"`); an update leaves
that line alone. A `settings.json` the installer cannot read or write stays as it is, and the installer says so.

Where the values come from and how to change one: [docs/design-tokens.md](docs/design-tokens.md).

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
| cmd-B | Herdr's sidebar with the tree and your active runs |
| cmd-shift-B | The tree: shows the sidebar and gives the tree the keyboard |
| cmd-shift-T | Shows the open ticket or project; when it is in front, hides or shows its sidebar |
| cmd-shift-O | Go to ticket |
| cmd-shift-N | New ticket |
| cmd-shift-R | Refresh: reads everything again, also with the keyboard in a terminal |
| cmd-K | Actions of the ticket in front, the bakers commands, and Herdr's spaces and their tabs |
| Tree | Up/Down open the row above or below in the dashed tab, Right unfolds and Left folds a project (from a ticket, Left goes to its project), Enter keeps the tab, `/` search (there Left and Right fold once Up or Down went to a row), Esc clears it, F filter (Up/Down, Enter or Right goes in, Left back, Esc closes), shift-F the filters that are on (Delete takes one away, Enter opens its values), M only the tickets with your active runs in this project, or all, N new ticket, R refresh |
| Active runs (once clicked into) | Up/Down select a run, Enter opens its terminal in the overlay |
| Overlay with a terminal | Esc closes it; *Send Esc* in its bar sends Esc to the agent |
| Project (once clicked into) | R refresh, D next tab (Conversation, Overview), A its Actions |
| Tab Threads (once clicked into) | Up/Down move through headings and rows, Enter opens or closes a group or opens the thread's terminal, Left closes and Right opens a group, `.` opens the thread's menu, and the project's keys |
| Ticket (once clicked into) | T next tab (Run, Properties, Comments), D next tab of its text (Description, Plan, Summary, Testing), A its Actions, G shows the agent and focuses its run, E Edit... (estimate, parent, type, recipe), X Cancel ticket..., F Freeze... or Unfreeze..., Y copies the identifier, R moves the run. Restart runs... is in Actions and cmd-K |
| Tab Properties (once clicked into) | Up/Down move through what can be changed or opened, Enter opens it; in the estimate Enter saves and Esc drops what was typed; and the ticket's keys |

Every change of
state, freeze, move, cancel, restart or edit asks first; Esc writes nothing.

**Known limit.** Herdr's keys that go to an agent bring its terminal to the front, except for the agent whose
terminal had the keyboard last: Herdr reports no change then. cmd-K or *Show* under Spaces shows it.

## Terminal deviations

The ticket places its content where the web ticket page does: the canvas zones
(Description with the Acceptance criteria, Plan, Summary) in the middle, one tab at a time, the
inspector in the tab Properties, one field per line in four parts (without a heading, Relations, Run, Code). The web's placement is a copy of
bakers-build `next` 5b8874c1 (`tests/fixtures/web-placement.ts`): herdr-app cannot read
bakers-build in CI, so a later web redesign passes here until that copy is refreshed. Herdr has no
hover and works by keyboard: D moves to the next tab of the text, as a click on it does, A opens the
Actions menu, and T moves to the next tab beside the ticket, since Tab moves Herdr's focus. The ticket's actions follow the web's order and keys (E, X, F, Y),
except Restart runs..., which has no key because R stays Move to...; the panel's own actions
come after the web's. No text is edited in the mod: title, description and every comment are read-only.
Under Properties a frame marks what can be changed: a click on Assignee, Reviewers, Type, Priority or
Epic, or on the `+` at Labels and Blocked by, opens its picker (Up, Down, Enter, Esc), and each pick is saved at once;
a list field (Reviewers, Labels, Blocked by) toggles and stays open. The field then says Saved, or the server's
reason, for ten seconds. Type has no clear row: the bakers tools cannot empty
it. The Labels picker offers the workspace's labels and makes no new one. Epic offers the project's open epics, and
with a text typed any open ticket of it. Estimate is typed in its row: it reads 4 (hours), 4:30 or 8h 30m, an empty one
clears it, Enter or leaving the field saves, Esc drops. Runner changes in Move to..., Recipe in Edit...; the
other rows are only read. Blocked by... in cmd-K opens its picker too. Why a field was
not saved is a message that names the ticket when its row is not on screen, such as after a click on another ticket. Herdr's panel has no focus per row, so the tab moves a mark of its own with Up
and Down, and Enter opens the row, as in the tab Threads. Before a save the ticket is read again: when the field changed meanwhile,
nothing is written and the field says so, showing the new value. This is a read, then a write, not
one atomic step: a change landing between the two is still overwritten. Of a closed ticket only the
estimate can be changed, once it is done or cancelled, as the server takes it; its rows
say why they are read-only.

Every other difference, one line each (`tests/ticket/placement.test.ts` fails on one that is
missing here or no longer true):

- `canvas:sub-tickets` — the mod does not read sub-tickets
- `canvas:runs` — the runs are in the tab Run beside the ticket
- `canvas:documents` — the plan has a tab of its own in the middle; a spec, a test plan and a review are read under Comments
- `canvas:summary` — on the web the summary is the header band's; the mod gives it a tab of its own
- `documents:spec` — read under Comments
- `documents:test-plan` — read under Comments
- `documents:review` — read under Comments
- `inspector:reviews` — the inspector has no Reviews group: a review is read under Comments
- `inspector:ticket-overview-sidebar` — the web's addon slot; the mod draws no addons
- `inspector:billing` — the mod does not read billing
- `inspector:run` — what runs the ticket is a part of its own: Runner, Agent, Recipe, Frozen
- `inspector:interleaved` — the part Run stands before Code
- `properties:conductor-id` — the Runner is a row of the part Run
- `properties:recipe` — the Recipe is a row of the part Run
- `properties:parent-id` — the Epic, or another parent, is a row of Properties
- `properties:interleaved` — the Epic stands between Labels and Estimate
- `run:conductor-id` — see `properties:conductor-id`
- `run:agent` — the panel's own: the agent of the active run and since when it runs or needs somebody
- `run:recipe` — see `properties:recipe`
- `run:frozen` — the web has it in its header
- `relations:parent-id` — see `properties:parent-id`
- `relations:blocks` — the panel's own: the tickets this one blocks
- `relations:origin` — *Open origin* in cmd-K; it is set on the web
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
- `tabs:overview` — the ticket's text always stands in the middle; no tab leads to it
- `tabs:runs` — see `side:run`
- `tabs:markdown` — the mod draws Markdown itself; there is no source view
- `testing:ticket-testing-sidebar` — the web's addon slot on the Testing tab; the mod draws no addons
- `actions:addons` — the mod draws no addons
- `actions:copy-link` — the mod does not know the ticket's web address
- `actions:show-agent` — the panel's own: the live agent of the run
- `actions:change-state` — the panel's own: the web changes state from its state pill
- `actions:move-to` — the panel's own: another runner runs the ticket
- `actions:cancel-run` — the panel's own: cancels the active run only
- `actions:execute` — the panel's own: a shell beside the run
- `actions:large` — the panel's own: the run's terminal in an overlay
- `actions:blocked-by` — the panel's own: its relation has no row
- `actions:spaces` — the panel's own: opens the worktrees of the ticket's runs as Herdr spaces
- `edit:assignee` — the inspector's Assignee row sets it; the Edit... dialog has no user picker
- `edit:reviewers` — the inspector's Reviewers row sets them; the Edit... dialog has no user picker
- `edit:runner` — Move to... sets the runner
- `edit:spent` — the bakers tool writes no time spent
- `edit:labels` — the Labels row under Properties opens their picker

## Data

Reads go to the bakers JSON:API with your own sign-in: the mod asks `bakers auth token` (CLI
0.10.1-next.11 or later) for a short-lived token, keeps it in memory only and asks again
after a 401. With an older CLI it reads through `bakers dropsh` instead. Writes (comment,
edit, state, freeze, move, cancel, classify, labels, autostart) go through `bakers tools`. Starting
and stopping a runner runs `bakers runner start` or `stop` in its folder, on its machine.
The mod puts no ticket content into Herdr's shared state; an inspector save shares its outcome
(identifier, field, "Saved" or the server's reason) so the tab Properties shows it at the field.

Mine is the tickets assigned to you: the mod reads the signed-in user from the API. Only when
that fails is Mine disabled and shown with the "API" chip. Still shown with the chip: the
allowed transitions (the state menu lists every state; the server refuses what the workflow
forbids). Assignee, reviewers, the closing date, the runner list and the machine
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
- `bun run test:e2e [file] [-t "<name>"]` (CI job `e2e`; needs Docker, the bakers CLI and Herdr, not part of `check`):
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
