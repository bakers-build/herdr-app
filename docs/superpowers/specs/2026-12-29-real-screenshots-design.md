# Real screenshots of a UI change for the review (HERDRAPP-63)

Status: proposal, 2026-12-29. Points the ticket left open are decided here; each is marked **Call**.
Nothing here has been run: installing and running needs cw's approval first.

## Intent

A reviewer sees what a change looks like without installing the branch. The run that changes the UI
takes the shots, looks at them, corrects what is wrong and hands over one link.

## Acceptance criteria

AC1 to AC11 of the ticket's qualification comment `18c0031b-c635-43d0-9e53-8e2129772635`; that comment decides.

## Non-goals

Comparing pixels automatically, or CI failing on a difference; clicks anywhere in the window as a test
method; using the app live in the browser.

## Anti-goals

- A failure that reads like "nothing to show".
- Shots of an older state passed off as the current one.
- A picture or a page in git; a user's ticket or sign-in in a picture.

## What was found out

Read in this repository at `3eb6bf2` and in the installed bakers CLI 0.36.0; only network reachability was tried.

| Question of the ticket | Answer |
|---|---|
| 1. `herdr-app shot` under `xvfb` | **Open.** Task 1 of the plan tries it before anything is built on it |
| 2. Can the website be shared? | Yes, by configuration. `@bakers-build/addon-ports` takes `services: [{ key, match }]` in the project config and claims the listening process whose command line contains `match` and whose folder is in the worktree |
| 3. Does the runner's machine have what is needed? | Docker and Node: yes. Bun, `xvfb`, Herdr, a Vulkan driver: no. The VM may not reach `releases.herdr.dev`, `bun.sh`, `ghcr.io` or `deb.debian.org`; `registry.npmjs.org` answers |
| What keeps the website running? | A ticket has one microVM, which stays up after a run ("so its links stay up while the ticket holds its place"), is stopped by a freeze and removed when the ticket closes. `assets-ai/` survives the next run: its checkout cleans with `git clean -ffdq`, which keeps ignored files |
| What brings it back? | `hooks.links` in the project config. bakers gives the ticket a permanent address `<ticket url>/link/<key>`; opening it runs the command in the worktree, shares the service it prints and leads there. It has 25 s |

**Where the config counts:** the runner reads `.bakers/project.config.js` from its own checkout, never from a
ticket's worktree. On this branch the change has no effect before the merge, unless cw puts it into the runner's
checkout first. A changed host list replaces the ticket's VM at its next run.

**Before the work starts, cw** puts the config block of the plan's Task 5 into the runner's checkout and, where the
machine's `runtime.allow` does not list `network`, its five hosts into the machine's `allowHosts`. Without this no shot can
be taken and the link cannot be proven: the ticket stays in `working`. It also keeps the new rule from blocking
other tickets, because the hosts are open before the rule is merged. Which branch the runner's checkout follows is not known
here; the merged config counts once that checkout has it.

## Design

```
npm run shots                      scripts/shots/take.js, plain Node on the runner's machine
  before = merge base with origin/next, exported to a temporary folder; after = HEAD
  docker build tests/shots         Ubuntu 24.04 with the libraries of CI's e2e job, Bun, Node, bakers CLI
  docker run  tests/shots/run.ts   under xvfb-run: one seeded bakers server, then per side one Herdr window
  assets-ai/<TICKET>/shots/site/   index.html, <scene>-before.png, <scene>-after.png, shots.json

<ticket url>/link/shots            hooks.links.shots → scripts/shots/serve.js
  starts the website if it is down, prints its address; bakers shares it through the tunnel
```

### The shots

- **Call: a container.** Everything a window needs is in one image like CI's, so the runner's machine needs only
  Docker and Node. The container uses the host's network and Docker socket to start the seeded server, as the e2e run does.
- The setup of `tests/e2e/run.ts` moves into `tests/e2e/session.ts`; the e2e run and the shots share it.
- Both sides use the same server with the same seed. Scenes only read, so the data stays the same. Each side has its own
  Herdr home and installs the mod with its own `scripts/install.ts`.
- Window: 1440 x 900 on an `xvfb` screen of that size, zoom 1.
- **Call: "before" is the merge base with `origin/next`**, the state of `next` the branch is built on. The tip of `next`
  would also show other tickets' changes. The website names both commits.
- Refused with uncommitted changes in the UI paths: the shots belong to a commit.
  UI paths: `mods/`, `scripts/install.ts`, `scripts/layout.js`, `types/herdr-version.json`.
- A scene waits for its signal (`shared.json`, `status`), then shoots until two pictures in a row are equal, at most 15 s.
  Still changing after that: the last one counts and the command names the scene.
- **If `herdr-app shot` gives no usable picture**, the X screen is captured instead (`import -window root`): the same
  window, without a frame, as it fills the screen. If that fails too, the work stops and is reported.

### Scenes

`tests/shots/scenes.ts` is a list. It starts with `tickets`, `ticket`, `projects`, `project` and `manage`. A ticket adds
its view or state as an entry, which stays. An entry may say `only: "after"` (new view) or `only: "before"` (removed
view); the website then says so on the empty side. Any other scene that fails on either side fails the command.

**Call: how far a scene reaches.** It runs the mod's commands and presses keys. Data it lacks is added to the seed
(`tests/contract/*.php`), which both sides use. For a state it cannot reach that way (a hover, a server error), the ticket
shoots the view the state belongs to and names the missing state in the handoff; the reviewer decides whether that is enough.

### The website

- One static page: ticket, both commits, the time, the window size, then per scene before and after side by side. A click
  opens the picture at full size. No script, no outside resource.
- New shots are written beside the old ones and replace them only when complete.
- `serve.js` binds to 127.0.0.1 and answers only `/` and the pictures named in `shots.json`; all else is 404. It sends
  `X-Robots-Tag: noindex`.
- It refuses to start, and says why, when there are no shots or when the UI paths changed since the shot commit.
- **Call: everybody with the tunnel address may look.** The pictures hold only the seeded test data. The permanent
  address on the ticket needs a bakers sign-in.
- It works while the runner's machine is on. When the ticket closes, bakers removes the VM and with it the server; the
  hook `after_done` stops the server on a runner without a VM and takes the tunnel down.

### The rule in `WORKFLOW.md`

**Call:** the introduction limits only the deployment parts to deployments. A new section `## bb-phase-validate` and a
new section `## bb-phase-outtake` hold the rule for every ticket type. The exact text is in the plan.

A run decides by the diff: nothing changed in the UI paths, or nothing visible, is one line in the handoff. Otherwise
it takes the shots after its last commit, opens every picture, corrects, repeats, and puts the link in the handoff.
Shots that cannot be taken or shared are named as a problem with the reason, and the ticket does not go to `review`.

## Left to the builder

Look of the website, wording of messages, the split of helpers inside a file.
