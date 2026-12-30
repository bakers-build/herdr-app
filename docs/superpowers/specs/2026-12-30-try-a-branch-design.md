# Try a branch in a second Herdr (HERDRAPP-67)

Status: approved by the plan run under the label `human-review`. cw decided the idea in the ticket. What the ticket left
open is decided here, each marked **Call**, for cw to check at the verdict.

## Intent

A developer sees a branch's UI in a real window before it is merged, without giving up the everyday Herdr:

```sh
bun run try HERDRAPP-66            # a ticket
bun run try feat/some-branch       # a branch
bun run try --close HERDRAPP-66    # close the test window and remove its folders
```

## Acceptance criteria

AC1 to AC10 of the qualification comment `ef6cb445-e613-4955-95c9-8a82e96bf5d2`; that comment decides.

## Non-goals

The local checkout or uncommitted changes; per-branch ZIPs in CI; agent runs on the Mac; the planned layout change; a
change of the installer, the layout or the mod; Windows.

## Anti-goals

- The everyday Herdr, its herdr-core, or a run in it stops or changes.
- A test window mistaken for the everyday one.
- Half a test window left behind, with no word about what to do.

## What Herdr does

Read in herdr-app `v0.1.21` (`4e6c8b3b`) and herdr-core `v0.1.23` (`d2148434`). Not tried on a Mac.

| Fact | Where | Consequence |
|---|---|---|
| One window per home: a launch raises a window only when `$HERDR_APP_HOME/herdr-app.sock` answers. No exception for macOS | app `src/control.rs`, `src/main.rs` | A second home gives a second window |
| `HC_SESSION` names a core of its own, but `HC_SOCKET`, else `socket` in herdr-core's config, picks the socket whatever the session | core `src/paths.rs` | Set both, or a developer with that config shares, and `--close` stops, the everyday core |
| `hc server stop` ends every terminal of the core it reaches | core `src/cli/server.rs` | Only ever called with both variables set |
| On macOS the core starts through launchd with the caller's environment | core `src/platform/macos_launchd.rs` | The variables survive |
| Herdr writes `layouts/main.json` on its first start only | `src/window.rs`; ticket | A new home needs one start before the installer |
| Without `frame.welcomed` in `shared.json` the welcome covers the window | `src/window.rs` | Seed it |
| `app.quit` exists on macOS only; on Linux `window.close` quits | `src/commands.rs` | As `scripts/install.ts` does |
| A mod can set the window's title: `setWindowTitle` | `defaults/herdr.d.ts` | The title names the branch, too |
| Unix socket paths hold at most 103 bytes on macOS | core `src/platform/unix.rs` | Short folder names, checked before writing |

## Where things live

`~/.herdr-try/<key>/`, where `<key>` is the branch in lower case with every other character as `-`, cut to 16
characters, then `-` and the first 6 hex digits of the branch's SHA-256. A ticket and its branch name give the same key.

| Path | Holds |
|---|---|
| `try.json` | `branch`, `commit`; marks the folder as made by `try` |
| `code/` | the branch's files, without `.git` |
| `home/` | `HERDR_APP_HOME` |
| `hc.sock` | `HC_SOCKET` |
| `bin/bakers` | the wrapper around the bakers CLI (below) |
| `herdr.log` | the window's output |

Outside it: herdr-core's state `${XDG_STATE_HOME:-~/.local/state}/herdr-core/try-<6 hex>`, and the ref
`refs/herdr-try/<key>` in the checkout. `--close` removes these, too.

**Call:** not `~/.cache`, which cleaners empty and which makes the socket path longer.

## The command

1. **Find the branch.** `git ls-remote --heads origin`, run in the checkout that holds the script. An argument that is
   exactly a branch's name takes that branch. Else, if it reads as a ticket identifier, it takes the branches that carry
   it, whatever the case, with no letter or digit directly before or after. None or several: exit 1, naming the argument
   or the candidates.
2. **Check what is needed**, before anything is written: `herdr-app` (`$HERDR_APP`, PATH, `~/.local/bin`), herdr-core
   (`core` in the everyday `settings.json`, then PATH and the folders of `usual_dirs` in Herdr's `src/core_bin.rs`, as
   `herdr-core` or `hc`; it counts when `--version` starts with `hc `), a signed-in CLI
   (`bakers auth token` succeeds), and socket paths of at most 103 bytes. Each has its own message with the way out.
3. **Fetch** the branch into `refs/herdr-try/<key>`, forced, without tags and without writing `FETCH_HEAD`, and unpack
   `git archive` of it into `code.new`. A branch without `scripts/install.ts` ends here. The old window still runs.
4. **Close** this branch's window if it is open, and put `code.new` in the place of `code`.
5. **Prepare a new home**: copy `settings.json` and `keys.json` of the everyday home, if they exist, and write
   `frame.welcomed: "skipped"` to `shared.json` and `{last_run: <version>, presented: []}` to `update-notes.json`, with the
   version `herdr-app --version` prints, else Herdr may take the start for an update and open *What's new*. Start Herdr, wait for `layouts/main.json`, close it.
6. **Install** with the branch's own `code/scripts/install.ts`, as a program of its own. No window is open then, so the
   installer neither quits nor starts one.
7. **Label** the window (below), start Herdr detached, switch to the layout `bakers`, and check that `herdr-app status`
   names it. When no space exists, make one in the developer's home folder: tabs need one.
8. Print the branch, the commit, the command that closes it, and that its tickets are real.

A second run keeps `home/` and the test core, so the selected project, the settings and open shells stay. **Call:** only
the code and the window are replaced.

A failure after step 3 names the step, the log and the `--close` command, and leaves the folder for a look.

**Call:** `git archive`, not `git worktree`: a worktree registers itself in the checkout and blocks the branch there. The
installer needs no `node_modules`; the release ZIP runs it the same way.

## The environment of the test window

The developer's own, so that the `bakers` login, ssh and git work, with these changes:

- Every inherited `HC_*`, `HERDR_APP_HOME` and `HERDR_APP_ID` is dropped: `try` may be started in a terminal of the
  everyday Herdr, which sets them.
- `HERDR_APP_HOME`, `HC_SESSION=try-<6 hex>`, `HC_SOCKET`.
- `HERDR_APP_NO_UPDATE=1`: the app is shared, and a test window must not replace it.
- `HERDR_APP_ID=herdr-app-try`: its own entry in a Linux dock.
- `PATH` starts with `bin/`, then the folders of the `herdr-app` and the herdr-core found in step 2, for the installer, the
  mod and Herdr itself.

`bin/bakers` calls the real CLI with the `HC_SESSION` and `HC_SOCKET` that `try` was started with, or none. **Call:** a
runner started from the test window so belongs to the everyday core, as its runs do, and outlives the test window. With
the test core's variables an idle runner would start its next run in a hidden core after `--close`.

Herdr is started as a program, never with macOS `open`, which would raise the everyday window.

## The label

A mod of its own, `bakers-try`, comes from the checkout that runs `try`, so branches older than this ticket get it, too.
It draws an amber bar, 24 px high, with white text:

```
TEST WINDOW   feat/herdrapp-66-some-branch   a1b2c3d   real tickets: changes are real
```

and sets the window's title to `Herdr try: <branch> @ <commit>`. The commit has 7 digits. `try` adds the bar to the
installed `layouts/bakers.json` as the last child of the column `work`; without such a column it wraps the root in a new
one. **Call:** at the foot, since the head holds the macOS window buttons and the drag area. In `work`, since a new root
would nest the tree deeper than a mod's `layout.set` takes in some branches.

Another layout has no bar; the title stays.

## Closing

`bun run try --close <ticket|branch>` looks at the folders under `~/.herdr-try` that hold a `try.json`, not at `origin`: a
merged branch is gone there. The argument matches as in step 1. No match names the test windows that exist.

It closes the window, stops the test core, then removes the core's state, the ref and the folder. It refuses, and
changes nothing:

- in a terminal of that same test window, which it would end half way;
- while the test core holds a terminal with a label `bakers.ticket`: an agent's run. It names the tickets. Only a
  runner started by hand in a shell of the test window can put one there.

A window that does not close within 15 seconds is an error that asks to quit it by hand; nothing is killed or removed.

## Limits, said in the README

- Tickets, runners and `~/.ssh/bakers-machines` are the real ones.
- The test window has its own herdr-core: it does not show terminals of the everyday Herdr, nor its machines. A machine
  is added there as in any new Herdr.
- Do not start a runner in a shell of the test window; the button *Start runner* is fine.
- Closing ends the shells opened in the test window.

## Proof

- Linux: an E2E test with two real windows, in the CI job `e2e`.
- macOS: cw, with the steps in the coding handoff (AC9). Until then unverified. The build does not wait for it, since the
  source shows no obstacle; the plan's summary holds a two-minute check cw can make earlier. If two windows do not run
  side by side there, cw is asked before any other way is built.
- Screenshots of `WORKFLOW.md`: none are due, as `mods/`, `scripts/install.ts`, `scripts/layout.js` and
  `types/herdr-version.json` do not change.

## Left to the builder

Wording of messages, and how the code is split beyond the plan's files.
