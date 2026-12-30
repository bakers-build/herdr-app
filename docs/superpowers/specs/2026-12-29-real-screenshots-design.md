# Real screenshots of a UI change for the review (HERDRAPP-63)

Status: proposal, third version, 2026-12-30. Points the ticket left open are decided here; each is marked **Call**.
Of all this only the way to the website has been tried, with a throwaway server that answers one word.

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
| 1. `herdr-app shot` under `xvfb` | **Yes**, tried on 2026-12-30 in the image of `tests/shots/Dockerfile`: 1440 x 900, readable, the same picture as `import -window root` of the X screen. The shots use `herdr-app shot`, as it needs no X tool and names Herdr's own window |
| 2. Can the website be shared? | Yes, tried. `@bakers-build/addon-ports` claims the listening process whose command line contains `scripts/shots/serve.js` and whose folder is in the worktree; `hooks.links.shots` gives the ticket the permanent address `<ticket url>/link/shots` |
| 3. Does the runner's machine have what is needed? | Docker and Node: yes. Bun, `xvfb`, Herdr, a Vulkan driver: no. A VM may reach the hosts Herdr's checks need since `e61f4fc`; a VM started before that does not, and gets them only when it is replaced |
| What keeps the website running? | A ticket has one microVM, which stays up after a run ("so its links stay up while the ticket holds its place"), is stopped by a freeze and removed when the ticket closes. `assets-ai/` survives the next run: its checkout cleans with `git clean -ffdq`, which keeps ignored files |
| What brings it back? | One command on the runner's machine (below), then the same link |

**What the link may do.** As soon as the machine also offers a runtime that works on the host, bakers 0.36.0 accepts a hook
command only when it starts with a script under `.bakers`. A script there that calls code of the worktree would let a run's code
reach the host. So `.bakers/links/shots.sh` only prints `http://127.0.0.1:18090/`; bakers finds the tunnel of that address and
leads there. The link therefore cannot start a server that is down. `after_done` is refused too, so the runs clean up.

**Tried** on 2026-12-30, in this ticket's VM and with the config now in `next` (`448f73b`):

| Tried | Seen |
|---|---|
| a detached server on 127.0.0.1:18090 in the VM, then the tool `ports_up shots` | shared at `https://herdrapp-63-shots-<suffix>.bakers.run` |
| cw opens `<ticket url>/link/shots`, signed in | the page; the request is in the server's log |
| cw opens the tunnel address directly, before the link existed | 404, and no request reached the server. So the handoff names only the ticket's link |
| kill the server, start it on the same port | the same relay in the VM still leads to it |
| `ports_down shots`, then `ports_up shots` | the same address again |
| restart of the runner | server and link live on |
| the server after the run has ended; the link while nothing is shared | **not seen** yet |

**Where the config counts:** the runner reads `.bakers/project.config.js` from its own checkout, never from a ticket's
worktree. Hosts, service and link are in `next` and active; this ticket changes nothing there.

## Design

```
npm run shots                      scripts/shots/take.js, plain Node on the runner's machine
  before = merge base with origin/next, exported to a temporary folder; after = HEAD
  docker build tests/shots         Ubuntu 24.04 with the libraries of CI's e2e job, Bun, Node, bakers CLI
  docker run  tests/shots/run.ts   under xvfb-run: one seeded bakers server, then per side one Herdr window
  assets-ai/<TICKET>/shots/site/   index.html, <scene>-before.png, <scene>-after.png, shots.json

npm run shots:serve                scripts/shots/serve.js: starts the website in the VM, 127.0.0.1:18090
ports_up shots                     the run shares it
<ticket url>/link/shots            leads there; this link goes into the handoff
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

**Found while building:** Herdr's first-run welcome and its update notice lie over the window and hold the keyboard, so the
shots start Herdr as already known (`startWindow`, `known`). A list takes keys only after a click, so the scene `project`
shows the project with the layout command the mod itself uses, with the seeded project selected from the start.

**Call: how far a scene reaches.** It runs the mod's commands and presses keys. Data it lacks is added to the seed
(`tests/contract/*.php`), which both sides use. For a state it cannot reach that way (a hover, a server error), the ticket
shoots the view the state belongs to and names the missing state in the handoff; the reviewer decides whether that is enough.

### The website

- One static page: ticket, both commits, the time, the window size, then per scene before and after side by side. A click
  opens the picture at full size. No script, no outside resource.
- The views that look different come first, marked *Changed*, *New* or *Removed*; the others are folded below (cw, 2026-12-30).
  All are always taken, so an unwanted change shows too. Two sides are the same when they share a picture among several shots
  within 1.2 s, so a blinking text cursor does not count.
- New shots are written beside the old ones and replace them only when complete.
- `serve.js` binds to 127.0.0.1 and answers only `/` and the pictures named in `shots.json`; all else is 404. It sends
  `X-Robots-Tag: noindex`.
- It refuses to start, and says why, when there are no shots or when the UI paths changed since the shot commit. A running
  server checks the same at each request and then answers 410 with the reason instead of old pictures.
- **Call: port 18090, always.** Each ticket has its own VM, so the port is free, and a restarted server is found again
  without sharing anew.
- **The link** is `<ticket url>/link/shots`. The handoff holds it.
- **When it is down**, one command on the runner's machine, named in the handoff with this ticket's values. It should start a
  stopped VM too; the server runs in the VM, never on the host. Then the same link works again:

  ```
  msb exec --no-stdin -u node -w <worktree> <vm> -- node scripts/shots/serve.js && (cd <worktree> && bakers ports up shots)
  ```

  `<vm>` is the VM's host name, e.g. `bb-7675b1e8-herdrapp-63`. `msb` exists only on the host, so this is not tried yet. If the
  VM was replaced (for example after a changed host list), the pictures are gone with it and a run takes them again.
- **Call: whoever may open the ticket's link may look.** The pictures hold only the seeded test data.
- It works while the runner's machine is on and the ticket is not frozen.
- **At the end:** the run that brings the ticket to `done` stops the server and takes the tunnel down. When a person closes the
  ticket, bakers removes the VM and the server with it; the tunnel's entry goes at the next `ports_up` of any ticket, or at
  once with `bakers ports reap`.

### The rule in `WORKFLOW.md`

**Call:** the introduction limits only the deployment parts to deployments. A new section `## bb-phase-validate` and a
new section `## bb-phase-outtake` hold the rule for every ticket type; `## bb-phase-transition` gets the clean-up. The exact text is in the plan.

A run decides by the diff: nothing changed in the UI paths, or nothing visible, is one line in the handoff. Otherwise
it takes the shots after its last commit, opens every picture, corrects, repeats, and puts the link in the handoff.
Shots that cannot be taken or shared are named as a problem with the reason, and the ticket does not go to `review`.

## Left to the builder

Look of the website, wording of messages, the split of helpers inside a file.
