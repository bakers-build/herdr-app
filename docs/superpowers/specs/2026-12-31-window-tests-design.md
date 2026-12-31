# Window tests: a prepared server and a selection (HERDRAPP-73, part 1)

## Why

One window test waits more than a minute, since every run installs and seeds a bakers server. Measured on 2026-12-30:
2:24 min for about 70 s of tests. What the tests check stays; the way to their start gets short.

## The prepared server

`startServer` (`tests/server/bakers-server.ts`) serves the window tests, the contract tests and the shots. It gets two halves:

1. **Prepare** (`tests/server/prepare.ts`): start the server image, install, seed, add the plan comments and the thread,
   then `docker commit` the container as `herdr-bakers-server:prepared`. The commit is the last step, so a preparation
   that broke off leaves no image.
2. **Start**, every time: a new container from that image. What a run writes ends with its container, so every run starts
   from the same data. The first run also starts from the image, not from the container that made it.

The image carries two labels: the ID of the server image and a SHA-256 over what seeds it (`prepare.ts`,
`settings.sqlite.php`, `comments.php`, `threads.php`). `startServer` pulls the server image as today, compares both and logs one of:

- `reusing the prepared server`
- `preparing the server: none yet` / `the server image changed` / `the seed changed`

A new preparation replaces the old image. **One image serves all three users:** the server image has no volume, and the
seed writes `BASE_URL` only into `fixtures.json` and `env`, whose address nobody here reads (read in the image
`4fe23230df16`, 2026-12-31, without starting it).

**What ages** is renewed at every start, before the server answers:

| What | Why | How |
|---|---|---|
| API key | valid for 1 h (`key.php`) | a new one, as today |
| leases of claimed and running runs | the seed gives them 1 h | `tests/contract/refresh.php`, only runs that have a lease |
| relative dates ("today") | follow the calendar | the server's own `seed-test-world.sh --dates-only`; an older image without that option keeps its dates, and the log says so |

The salt stays the prepared container's: `docker commit` keeps its environment.

To discard it: `docker image rm herdr-bakers-server:prepared`.

## Herdr once

`download` and `downloadCore` (`scripts/check/herdr-check.ts`) keep the **tarball** in
`$HERDR_BUILDS`, else `${XDG_CACHE_HOME:-~/.cache}/herdr-bakers`, named by tool, version and target. Every run checks the kept tarball against the pinned
checksum and unpacks it into a fresh temp directory. So a new pin is another file, a damaged copy fails its checksum and is downloaded again, and
nothing unpacked can go stale. It is written under a temporary name and renamed. `npm run shots` mounts the folder into its container.

## Selection

`bun run test:e2e [file] [-t "<name>"]`

- `file`: `layout`, `layout.e2e.test.ts` or its path. An unknown one ends the run before the server starts and lists the files.
- `-t`: a part of the test's name, taken literally: names hold brackets and dots, and Bun reads a pattern.
- A name that matches nothing: exit 1 and `no test ran for ...`. It shows after the start, since only Bun knows the names.
- Any other option is an error.
- The log tells after how many seconds the tests start.

**A selected test must pass alone.** Today some need what an earlier test of their file left, such as the unfolded project in
`layout.e2e.test.ts` or the ticket list in `app.e2e.test.ts`. Such a test gets a step that brings the window there and does
nothing when it is there already. No assertion goes or gets weaker. `try.e2e.test.ts` is one sequence (open, replace, close) and runs
as a file only; `WORKFLOW.md` says so.

## Calls made here

- Docker's own image store holds the prepared server; no own cache format.
- One prepared image, not one per seed: two branches with different seeds take turns preparing.
- CI does not change and prepares every time.
- 30 s (AC6) is not measured. The build measures first. If renewing takes too long, it goes into one PHP call; if 30 s still cannot be
  reached, cw decides the figure.

## Limits

"Once" is per Docker store and cache folder. An agent run's cache folder is its own, so there Herdr may be downloaded once per run.
