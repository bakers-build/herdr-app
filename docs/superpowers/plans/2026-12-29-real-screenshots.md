# Real Screenshots for the Review: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command takes before/after shots of the running Herdr with the mod, and one link on the ticket shows them.

**Architecture:** `scripts/shots/take.js` (plain Node) builds and runs a container like CI's e2e job; in it `tests/shots/run.ts` drives a real Herdr window per side through the setup shared with the e2e run. `scripts/shots/serve.js` serves the result inside the ticket's VM; the run shares it with `ports_up shots`, and `<ticket url>/link/shots` leads there. Service and link are already configured in `next` (`448f73b`).

**Tech Stack:** Node 24 (runner's machine), Docker, Bun 1.4.4 (container, tests), Xvfb, xdotool, ImageMagick, Herdr as pinned.

**Spec:** `docs/superpowers/specs/2026-12-29-real-screenshots-design.md`. Read it before any task.

## Global Constraints

- No new npm dependency. `scripts/shots/*.js` imports only `node:` modules, uses no Bun API and starts with `node`.
- Everything produced goes to `assets-ai/<TICKET>/shots/`; `<TICKET>` comes from the branch (`feat/herdrapp-63-…` → `HERDRAPP-63`).
- UI paths, exactly: `mods`, `scripts/install.ts`, `scripts/layout.js`, `types/herdr-version.json`.
- Window 1440 x 900. Server container `herdr-shots`, port 18082 (contract 18080, e2e 18081).
- `bun run check` passes after every task; the coverage floor is not lowered. Where Bun is missing: `npm install -g bun@1.4.4`.
- The runner's config is ready and in this branch: hosts, service `shots`, link `shots`. Change nothing under `.bakers`. The hosts count only in a VM started after `e61f4fc`; if one is still refused, report the live checks as blocked and do not go to `review`.
- `.bakers/links/shots.sh` only prints the address. No script under `.bakers` ever calls code of the worktree.

## Review Focus

1. **The command fails half way** (server, Herdr, one scene): exit code not 0, the reason as last line, the old shots untouched. Task 4: `a failed run keeps the old site`.
2. **The UI changed after the shots, also while the server runs:** the link says so instead of showing old pictures. Task 3: `refuses shots older than the UI`, `answers 410 once the UI changed`.
3. **A request outside the site** (`/../server.json`, `/%2e%2e/`, `/shots.json`): 404. Task 3: `serves only the page and its pictures`.
4. **`serve.js` called twice, or after the server died:** the same address, or a new server; never two. Task 3: `starts once and again after a crash`.
5. **Ticket text with markup in a scene title:** shown as text. Task 2: `escapes titles`.

---

### Task 1: Try what nobody has tried

Decides whether the rest is built. Nothing but the Dockerfile is kept.

**Files:** Create `tests/shots/Dockerfile`; throwaway probes in `assets-ai/HERDRAPP-63/shell/`.

- [ ] **Step 1: Write the Dockerfile.** `FROM ubuntu:24.04`; the apt packages of CI's job `e2e` ("Herdr runtime libraries") plus `ca-certificates imagemagick`; `bun` copied from `oven/bun:1.4.4`; Node and npm from `node:24-bookworm-slim`; the `docker` client from `docker:cli`; `npm install -g @bakers-build/bakers@next`.
- [ ] **Step 2: Build it and run the unchanged e2e test in it:** `docker run --rm --network host -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD:$PWD" -w "$PWD" <image> xvfb-run -a bun run test:e2e`. Expected: all tests pass, as in CI.
- [ ] **Step 3: With `KEEP=1` and a screen of 1440x900x24, open the Tickets tab, then `herdr-app shot <file>.png` and `import -window root <file>.png`.** Open both pictures. Usable: 1440 x 900, text readable, not black. Take `herdr-app shot` if usable, else `import`; write the choice and the reason into the spec.
- [ ] **Step 4: Check the lifetime.** Sharing and the ticket's link work (spec). Open: does the server live on after the run? The probe of the plan run (port 18090, pid in `ss -ltnp`) answers that if the VM was not replaced: `curl http://127.0.0.1:18090/` says `probe`. Then end it, call `ports_down shots` and delete `assets-ai/HERDRAPP-63/shell/probe/`. A probe that is gone although the VM is the same (`uptime -s` before the plan run ended): stop and report, as AC5 then has no base. In a new VM the question stays open until F7 of the test plan.
- [ ] **Step 5: If Step 2 fails, or neither picture is usable, stop:** publish the output in the ticket and build nothing further.
- [ ] **Step 6: Commit** `test(shots): image with what a Herdr window needs`.

### Task 2: The website

**Files:** Create `scripts/shots/site.js`; test `tests/shots-site.test.ts`.

**Interfaces, produces:**
- `UI_PATHS: string[]`
- `ticketOf(branch: string): string`, throws `no ticket in branch <branch>`
- `shotsDir(root: string, ticket: string): string`
- Manifest `shots.json`: `{ ticket: string, before: string, after: string, taken: string /* ISO */, width: 1440, height: 900, scenes: { name: string, title: string, before: string | null, after: string | null }[] }`; `before`/`after` of a scene are file names, `null` when the view does not exist on that side
- `renderSite(m: Manifest): string`

- [ ] **Step 1: Failing tests.**
  - `ticketOf("feat/herdrapp-63-real-screensh")` → `"HERDRAPP-63"`; `ticketOf("next")` throws.
  - The page holds the ticket, both commits in full, the time, `1440 x 900` and per scene two links `<a href="tickets-before.png">` around `<img src="tickets-before.png"`.
  - A scene with `before: null` says `This view does not exist before the change.`, with `after: null` `This view does not exist after the change.`
  - `escapes titles`: the title `<b>x</b>` appears as `&lt;b&gt;x&lt;/b&gt;`.
  - The page contains neither `<script` nor `http://` nor `https://`.
- [ ] **Step 2: Run `bun test tests/shots-site.test.ts`.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement**, side by side from 900 px width, light and dark by `prefers-color-scheme`.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shots): page with before and after side by side`.

### Task 3: Serving it

**Files:** Create `scripts/shots/serve.js`; modify `package.json` (`"shots:serve": "node scripts/shots/serve.js"`); test `tests/shots-serve.test.ts`.

**Interfaces:**
- Consumes: `UI_PATHS`, `ticketOf`, `shotsDir`, the manifest.
- Produces: `handler(root: string, site: string): import("node:http").RequestListener`; `staleReason(root: string, site: string): string | null`; the CLI `serve.js` (start or find, prints `http://127.0.0.1:<port>/` as last line), `--listen` (the server itself on 127.0.0.1:18090, writes `{ pid, port }` to `shots/server.json`; the tests set the port with `SHOTS_PORT`), `--stop`.

- [ ] **Step 1: Failing tests** in a temporary Git repository (`tests/git-fixture.ts`) with a site.
  - `serves only the page and its pictures`: `/` gives 200 `text/html` with `X-Robots-Tag: noindex`; a picture of the manifest 200 `image/png`; `/shots.json`, `/../server.json`, `/%2e%2e/server.json` and a PNG not in the manifest 404; `POST /` 405.
  - `refuses shots older than the UI`: a commit in `mods/` after `after` → exit 1 and `the UI changed since the shots (<short sha>): run npm run shots`; a commit only in `docs/` → starts.
  - `answers 410 once the UI changed`: with the server running, a commit in `mods/` → `/` and the pictures give 410 with the same reason; a commit in `docs/` → 200.
  - `says when there are no shots` → exit 1 and `no shots for <TICKET>: run npm run shots`.
  - `starts once and again after a crash`: two calls print the same address; after killing the process the third starts a new one that answers.
  - `--stop` ends it; a second `--stop` exits 0.
- [ ] **Step 2: Run `bun test tests/shots-serve.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The child is spawned detached with the repository as its folder (the ports addon matches by folder and command line). A pid counts as ours only when its port answers with the header `X-Shots: <TICKET>`. A port held by another process: exit 1 and name it. Give up after 10 s.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shots): serve the shots of the branch`.

### Task 4: Taking the shots

**Files:**
- Create: `tests/e2e/session.ts`, `tests/shots/run.ts`, `tests/shots/scenes.ts`, `tests/shots/capture.ts`, `scripts/shots/take.js`
- Modify: `tests/e2e/run.ts` (uses `session.ts`), `tests/e2e/app.e2e.test.ts` (its `openTickets` moves to `session.ts`), `tests/server/bakers-server.ts` (`SHOTS_SERVER = { name: "herdr-shots", port: 18082 }`), `package.json` (`"shots": "node scripts/shots/take.js"`)
- Test: `tests/shots-capture.test.ts`, `tests/shots-take.test.ts`

**Interfaces, produces:**
- `session.ts`: `startWindow(o: { server: Server; tree: string; log(line: string): void }): Promise<HerdrWindow>`, `HerdrWindow = { bin: string; env: Record<string, string>; home: string; core: string; stop(): Promise<void>; dump(): void }`; `tree` is the checkout whose mod, installer and Herdr pin are used; `openTickets(server: { url: string; key: string; project: string }): Promise<Map<string, string>>`
- `scenes.ts`: `type Scene = { name: string; title: string; only?: "before" | "after"; show(w: SceneWindow): Promise<void> }`; `SceneWindow = { do(command: string, args?: object): void; shared(): Record<string, unknown>; status(): any; key(name: string): void; wait<T>(probe: () => Promise<T | null>, what: string): Promise<T>; tickets: Map<string, string> }`; `SCENES: Scene[]`
- `capture.ts`: `steady(shoot: () => Promise<Uint8Array>, o?: { everyMs?: number; maxMs?: number }): Promise<{ png: Uint8Array; steady: boolean }>`, defaults 500 and 15000
- `take.js`: `take(o: { root: string; run: (cmd: string, args: string[], opts?: object) => { code: number; out: string }; now: () => Date }): string` returns the site folder

- [ ] **Step 1: Move the setup into `session.ts`** without a change of behaviour. Run `bun run check`, then the e2e test in the image of Task 1. Expected: PASS. Commit `refactor(e2e): setup of the Herdr window in a module of its own`.
- [ ] **Step 2: Failing tests.**
  - `steady` returns the first picture that equals the one before it, `steady: true`; with ever-changing pictures the last one after `maxMs`, `steady: false`.
  - `SCENES` names are unique, match `^[a-z0-9-]+$` and include `tickets`, `ticket`, `projects`, `project`, `manage`.
  - `take` with a recorded `run`: refuses uncommitted changes in a UI path (`commit the UI first: <files>`); exports `git merge-base origin/next HEAD`; writes `shots.json` with both commits; removes the exported tree.
  - `a failed run keeps the old site`: `docker run` with code 1 → throws with the container's last line, the old `site/` is unchanged and no `site.next/` is left.
- [ ] **Step 3: Implement `scenes.ts`.**

  | Scene | Opens with | Ready when |
  |---|---|---|
  | `tickets` | `tab.new` with `view: "ticket.list"`, name `Tickets` | `bakers.selected` is an open ticket and `bakers.myRuns.updated` is a number |
  | `ticket` | `bakers.open:<first identifier in sorted order>` | `bakers.panelTicket.id` is that ticket |
  | `projects` | `tab.new` with `view: "project.list"`, name `Projects` | `bakers.project` is a UUID |
  | `project` | key `Return` in the Projects tab | `bakers.projectAt` is a number |
  | `manage` | `bakers.manage` | `status().overlays` contains `bakers` |

  Before each scene: `overlay.close`. After each: `status().errors` is empty, else the scene fails with them.
- [ ] **Step 4: Implement `capture.ts` and `run.ts`.** `run.ts <before-tree> <after-tree> <out>` starts the server once, then per side a window, sets it to 0,0 and 1440 x 900 with `xdotool`, runs the scenes in order and shoots with the choice of Task 1. A scene with `only` is skipped on the other side. Any failure: `dump()`, exit 1, last line `shots: <side>/<scene>: <reason>`. Window and server are stopped in every case.
- [ ] **Step 5: Implement `take.js`.** `docker run` with `--network host`, the Docker socket and the repository mounted at the same path, the user's uid and gid and the socket's group, so that no file belongs to root. Prints the picture paths, unsteady scenes and the next step `npm run shots:serve`.
- [ ] **Step 6: Run `bun run check`.** Expected: PASS.
- [ ] **Step 7: Run `npm run shots` for real and open all ten pictures.** Expected: each shows its scene, 1440 x 900, only seeded data. Both sides are equal here, as this branch changes no view. `git status --porcelain` stays empty.
- [ ] **Step 8: Commit** `feat(shots): one command takes real before and after shots`.

### Task 5: Link, rule and guide

**Files:** Modify `WORKFLOW.md`, `docs/screenshots.md`, `docs/conventions.md` (row "Screenshots"), `README.md` (Checks; the sentence on screenshots); test `tests/shots-config.test.ts`.

- [ ] **Step 1: Write the test.**
  - The config claims `{ key: "shots", match: "scripts/shots/serve.js" }`, `hooks.links.shots.command` is `sh .bakers/links/shots.sh`, and `hooks` has no other key.
  - `sh .bakers/links/shots.sh` prints exactly `http://127.0.0.1:18090/`, the address `serve.js` uses without `SHOTS_PORT`.
  - `WORKFLOW.md` has `## bb-phase-validate` and `## bb-phase-outtake`, both naming `shots`, the latter also `/link/shots`; `## bb-phase-transition` names `ports_down`.
- [ ] **Step 2: Run `bun test tests/shots-config.test.ts`.** Expected: the two config tests pass (they guard what is in `next`), the one on `WORKFLOW.md` fails.
- [ ] **Step 3: Change `WORKFLOW.md`.** The introduction becomes: "The table and the parts marked *For tickets of type `deployment`* apply only to those tickets (recipe `bb-recipe-deploy-and-release`). The rule on screenshots applies to every ticket type." Then the exact text:

```markdown
## bb-phase-validate

**Screenshots, for every ticket type.** Compare the branch with its merge base with `origin/next` in `mods/`,
`scripts/install.ts`, `scripts/layout.js` and `types/herdr-version.json`.

- Nothing changed there, or nothing a user can see: no shots. The handoff says so in one line, with the reason.
- Else, in `working`, after the last commit: add the changed view or state to `tests/shots/scenes.ts` when no scene
  shows it, run `npm run shots`, open **every** picture, correct what is wrong, commit and repeat.
  Then run `npm run shots:serve` and the tool `ports_up` with `shots`. A state no scene can reach (a hover, a server error):
  shoot the view it belongs to and name the missing state in the handoff.
- In `review`: open the pictures of the commit under review. Missing or older than the UI: the review does not pass.
- Shots that cannot be taken or shared are a problem with a reason, never "nothing to show". The ticket stays in `working`.

## bb-phase-outtake

**Screenshots, for every ticket type.** *Manual review* holds one of these lines:

- `Screenshots: <ticket url>/link/shots`, with the commit it shows, and the command that brings it back, with this ticket's
  worktree and VM (`hostname`) filled in. After it the same link works again:
  `msb exec --no-stdin -u node -w <worktree> <vm> -- node scripts/shots/serve.js && (cd <worktree> && bakers ports up shots)`.
- `Screenshots: no visible change, <reason>`.
- `Screenshots: missing, <reason>`, which is also listed under *Problems*.
```

  To the existing `## bb-phase-transition` add:

```markdown
**Screenshots, for every ticket type.** Directly before the transition to `done` or `cancelled`:
`npm run shots:serve -- --stop`, then the tool `ports_down` with `shots`. No website running is fine.
```

- [ ] **Step 4: Rewrite `docs/screenshots.md`:** what the shots are, `npm run shots`, adding a scene (with `only`), where the files are, the link and what brings it back, what it needs, what to do when it fails. The comparison with the wireframe frames R2-4 and R2-3 stays as a last section, without the instructions to shoot by hand.
- [ ] **Step 5: Run `bun run check`.** Expected: PASS. Commit `feat(shots): every UI change is linked with its screenshots`.
- [ ] **Step 6: Prove it live:** `ports_up shots`; kill the server, start it again, `ports_status` shows the same address; `curl` on 127.0.0.1:18090 gives the page, 404 for `/shots.json`. The VM does not resolve `bakers.run`, so cw opens `<ticket url>/link/shots`, clicks a picture and runs the command from the handoff once after the run has ended.

## After the merge

Close of this ticket: the link no longer shows the website and `bakers ports status` lists no tunnel (AC8); when a person closed it, after `bakers ports reap`. The next ticket that changes the UI is the first real use.
