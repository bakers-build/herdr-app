# herdr-app — WORKFLOW

Invoke `bakers:bb-workflow` and follow it for the ticket's current state.

The table and the parts marked *For tickets of type `deployment`* apply **only to those tickets**
(recipe `bb-recipe-deploy-and-release`). They record what herdr-app uses instead of the recipe's parts
that assume a deployed server, an npm package or GitLab. herdr-app ships the bakers mod as a GitHub
release: a ZIP of `mods/bakers` and its installer. The rules on window tests and on
screenshots apply to every ticket type.

| Recipe | herdr-app |
|---|---|
| `pnpm --dir bakers-cli run release:version <SHA> --notes -` | `bun run release:version <SHA> --notes -` |
| integration branch `develop` | `next` |
| `min_client_version` check on breaking server commits | none: there is no server |
| deploy watch and HTTP 200 from `<base_url>/user/login` | none: nothing is deployed. Instead, the `release` job on the merge SHA is green (`forge_checks`) and its log (`forge_job_log`) shows `released v<x.y.z>` and `asset: herdr-bakers-<x.y.z>.zip` |
| GitLab release in `links` | the GitHub release URL from the job log, in `links` |
| `npm view` at review | the GitHub release `v<x.y.z>` (not a pre-release) carries `herdr-bakers-<x.y.z>.zip`, and the tag points at the frozen SHA (`forge_fetch`, then `git rev-parse v<x.y.z>^{commit}`) |

## bb-phase-work

*For tickets of type `deployment`*: freeze a SHA of `next` and run the dry run
`bun run release:version <SHA> --notes -` on it. Never pass `--pre` in a deployment dry run: `--pre`
is only for the `-next.N` pre-releases the `release` job publishes on pushes to `next`. Empty
output means there is nothing to release; stop and report it. There is no `min_client_version`
check.

## bb-phase-validate

**The check, for every ticket type.** In the ticket's VM run `bun install --frozen-lockfile`, then `bun run check`, without a
container. A failure there is a real one. Bun, `zip`, `unzip` and `ssh` come from the kit `.bakers/kits/toolchain` (its README
says when a change of it takes effect). A VM without `bun` is older than the kit: run the check in the container of the shots
(below), where the package test and two tests on remote machines fail for lack of `zip` and `ssh`, and say so in the handoff.

**Window tests, for every ticket type.** Select locally, run all in CI. The window tests (`tests/e2e/`) take
minutes and share one server and one screen, so they cannot run side by side.

- **Locally**, run only the window tests that fit the change. For a change to who gets the keyboard
  (`core/front.js`, `core/overlays.js`, `ui/keyboard.js`) choose generously: all tests on overlays, the search and a
  terminal's keyboard, since nearly every window test depends on it.
- **The full suite** runs in the CI job `e2e` on every push. Do not repeat it locally on the same commit.
- **Before the ticket goes to `review`**, the job `e2e` is green on the commit handed over. A red, missing or skipped job
  is no pass.
- To select: `bun run test:e2e <file> -t "<name>"`, for example `bun run test:e2e layout -t "the arrow unfolds"`. The file and a
  part of the test's name also work alone. Every test passes when selected alone, but those of `try`: they are one
  sequence, so that file runs as a whole.
- On a machine without a screen or Bun, run it in the container of the shots:
  `docker build -t herdr-shots tests/shots`, then `docker run --rm --init --network host -u "$(id -u):$(id -g)" --group-add "$(stat -c %g /var/run/docker.sock)" -e HOME=/tmp -v /var/run/docker.sock:/var/run/docker.sock -v "$HOME/.cache/herdr-bakers:/builds" -e HERDR_BUILDS=/builds -v "$PWD:$PWD" -w "$PWD" herdr-shots xvfb-run -a bun run test:e2e <file> -t "<name>"`.
  Without `--init` `xvfb-run` hangs. Create `~/.cache/herdr-bakers` first, or Docker makes it as root. In an agent's VM both
  commands also need its certificate authority, as `authority()` in `scripts/shots/take.js` adds it.
- The first run on a machine installs and seeds the server, about a minute; the next ones reuse it (`docs/conventions.md`, *Contract
  test*).
- `bun run check` always runs in full.

**Screenshots, for every ticket type.** Compare the branch with its merge base with `origin/next` in `mods/`,
`scripts/install.ts`, `scripts/layout.js` and `types/herdr-version.json`.

- Nothing changed there, or nothing a user can see: no shots. The handoff says so in one line, with the reason.
- Else, in `working`, after the last commit: add the changed view or state to `tests/shots/scenes.ts` when no scene
  shows it, run `npm run shots`, open **every** picture, correct what is wrong, commit and repeat.
  Then run `npm run shots:serve` and the tool `ports_up` with `shots`. A state no scene can reach (a hover, a server error):
  shoot the view it belongs to and name the missing state in the handoff.
- In `review`: first `npm run shots:serve` and the tool `ports_up` with `shots`, as the server ends with its VM (a cancelled run,
  a freeze). Then open the pictures of the commit under review: missing or older than the UI, and the review
  does not pass. Directly before the handoff run both again.
- Shots that cannot be taken or shared are a problem with a reason, never "nothing to show". The ticket stays in `working`.

## bb-phase-deliver

*For tickets of type `deployment`*: one MR from the frozen SHA into `main`, titled
`chore(release): <x.y.z>`, merged as a merge commit (source kept). The `release` job on `main`
tags `HEAD^2` of that merge (the frozen `next` SHA) as `v<x.y.z>` and creates the GitHub release.
There is no environment deploy and no `<base_url>/user/login` check: success is the green `release`
job, read with `forge_checks`, and its log, read with `forge_job_log`, showing `released v<x.y.z>`
and `asset: herdr-bakers-<x.y.z>.zip`. Put the GitHub release URL from that log in the ticket's
`links` instead of a GitLab release.

## bb-phase-outtake

**Screenshots, for every ticket type.** *Manual review* holds one of these lines:

- `Screenshots: <ticket url>/link/shots`, with the commit it shows, and the command that brings it back, with this ticket's
  worktree and VM (`hostname`) filled in. After it the same link works again:
  `msb exec --no-stdin -u node -w <worktree> <vm> -- node scripts/shots/serve.js && (cd <worktree> && bakers ports up shots)`.
- `Screenshots: no visible change, <reason>`.
- `Screenshots: missing, <reason>`, which is also listed under *Problems*.

## bb-phase-transition

*For tickets of type `deployment`*, at review: instead of `npm view`, check that the GitHub release
`v<x.y.z>` exists, is not a pre-release and carries `herdr-bakers-<x.y.z>.zip`, and that the tag
points at the frozen SHA (`forge_fetch`, then `git rev-parse v<x.y.z>^{commit}`).

**Screenshots, for every ticket type.** Directly before the transition to `done` or `cancelled`:
`npm run shots:serve -- --stop`, then the tool `ports_down` with `shots`. No website running is fine.
