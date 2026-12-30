# Screenshots of a UI change

Every ticket that changes what the app shows hands over real screenshots of the running Herdr, before
and after the change, behind one link: `<ticket url>/link/shots`. When a run has to take them, and
what it writes into its handoff, is in [WORKFLOW.md](../WORKFLOW.md) (`bb-phase-validate`,
`bb-phase-outtake`, `bb-phase-transition`).

## Taking them

```sh
npm run shots          # takes them, about 2 minutes
npm run shots:serve    # serves them on 127.0.0.1:18090; -- --stop ends it
```

`npm run shots` needs Docker, Node, Git and tar, no screen and no person; Bun and Herdr are in the
image it builds (`tests/shots/Dockerfile`). In a container it starts one seeded bakers server
(`tests/server/bakers-server.ts`), then for each side a real Herdr window (`tests/e2e/session.ts`, as
the E2E run does), 1440 x 900, with that side's mod, installer and pinned Herdr:

- **before** is the merge base with `origin/next`, so other tickets' changes do not show;
- **after** is `HEAD`. Uncommitted changes of the UI or of `tests/shots` are refused: the shots belong to a
  commit.

The UI is `mods/`, `scripts/install.ts`, `scripts/layout.js` and `types/herdr-version.json`.

Every scene is taken each time, also those the ticket does not mean to touch, so an unwanted change shows
too. The page puts the views that **look different** first, marked *Changed*, *New* or *Removed*; the others
are folded below them. The command names the changed ones as well.

Open **every** picture before you hand them over. A view you changed that is not marked, or a marked one you
did not touch, needs a look. The data is the server's test world, the same on both sides; only an age
("1m", "2m") may differ and mark a view. A blinking text cursor does not.

## The files

`assets-ai/<TICKET>/shots/site/`, which Git ignores: `index.html`, `<scene>-before.png`,
`<scene>-after.png` and `shots.json` (ticket, both commits, time, scenes and whether each changed). New shots replace the old ones
only when all of them are taken.

## Adding a view or a state

A scene is an entry of `tests/shots/scenes.ts`; it stays there for later tickets.

```ts
{
  name: "goto",                // the file name
  title: "Go to ticket",
  only: { ticket: "HERDRAPP-7", side: "after" }, // your ticket's new view; "before" for a removed one
  async show(w) {
    w.do("bakers.goto");       // a command of Herdr or the mod, as `herdr-app do`
    // A signal that this view is there; no other overlay is open when a scene starts.
    await w.wait(async () => (w.status()?.overlays ?? []).includes("bakers") || null, "the popup");
  },
}
```

- Scenes run in order in one window; before each, Escape closes the open overlays. After `show` the
  window has 2 s to read its data, and is shot until two pictures in a row are equal, at most 15 s.
- Wait for a signal of the view itself (`w.status()`, `w.shared()`, `w.tabs()`), then open the picture:
  only it shows that the scene reached the view.
- Scenes use commands and keys (`w.key("Down")`, by the X name), no clicks. An overlay takes keys; a
  list does only after a click, so use a command there. Missing data goes into the seed (`tests/contract/*.php`).
- A state no scene can reach (a hover, a server error): shoot the view it belongs to and name the missing
  state in the handoff.
- `only` counts for the ticket it names, so it can stay: for every other ticket the new view is shot on both
  sides and the removed one on neither. Without it, a scene that fails on either side fails the command.

## The link

`scripts/shots/serve.js` runs in the ticket's VM and answers only the page and its pictures. The run
shares it with the tool `ports_up` (`shots`), and `<ticket url>/link/shots` leads there; service and link
are configured in `.bakers/project.config.js`. The page outlives the run that started it, but
ends with its VM: when a run is cancelled, the ticket is frozen or the runner's machine restarts. So a
review run starts and shares it again before it looks, and once more before its handoff.

When it is down, one command on the runner's machine brings it back under the same link; the handoff holds
it with the values filled in:

```sh
msb exec --no-stdin -u node -w <worktree> <vm> -- node scripts/shots/serve.js && (cd <worktree> && bakers ports up shots)
```

Once the UI changed after the shots, the page answers with that reason instead of old pictures (410).

## When it fails

The last line names the reason, for a scene as `shots: <side>/<scene>: <reason>`; above it is what the window
showed. The old shots stay as they were.

| Reason | What to do |
|---|---|
| `commit the UI first: …` | commit, then again |
| `docker build failed` | Docker does not run, or a host is not reachable: `archive.ubuntu.com`, `security.ubuntu.com`, the npm registry |
| `<side>: https://releases.herdr.dev/…` | that host is not reachable |
| `…: waited 60000 ms for …` | the view did not open or load: see what the window showed |
| `port 18090 is taken by …` | another process holds the port of the page: end it |

A bakers CLI too old for the newest server: `docker build --no-cache -t herdr-shots tests/shots`.

Shots that cannot be taken or shared are a problem with a reason in the handoff, never "nothing to show".

## Comparing with the wireframes

The first version was built after the frames R2-4 (the Tickets tab, with the "..." menu, the "Go to ticket"
popup and a toast drawn open) and R2-3 (a ticket with a question in the panel) of the canvas "bakers in
Herdr - Ticketbearbeitung (Wireframes)".

### What to compare

| Item | Frame value |
|---|---|
| Rail | 56 px wide; bakers button 36 x 36, 10 px semibold |
| Sidebar | 220 px; Herdr's Spaces and Agents only, no bakers box |
| Tab bar | 40 px; tabs 26 px high, 10 px padding, 12 px text, 6 px apart |
| Status bar | 28 px; 11 px text; "My runs 2" semibold in the blocked color |
| List header | 10/12 px padding; buttons 28 px; filter 220 px, narrower when the list is |
| List cards | 8 px apart; 10/12 px padding, 6 px corners, 2 px border; identifier monospace 12 px; title 13 px semibold, at most two lines; selected card accent border on the selected color |
| Go to ticket | 480 px wide, 120 px from the top, 10 px padding, field 32 px with a 2 px accent border |
| Document | at most 760 px; padding 20/24 px; 16 px between blocks; title 22 px semibold |
| Panel | 70 % of the work area, the list 30 % (min 280 px); header 40 px; body 12 px padding, 14 px between sections; small buttons 24 px, 11 px |

The annotations in the frames (region numbers, "sidebar hidden", "italic = preview tab ...",
"popup, drawn open", "toast, Herdr", "follows the focused tab" and the like) are notes for
the reader and are not built. Colors follow the Herdr theme, not the wireframe's grays.

### Known differences

- Herdr draws a pane header on every pane of the main area, so the Tickets tab has one too
  (R2-4 draws the list without it).
- Only the allowed states keep the "API" chip (Mine too, when the signed-in user is
  unknown). Assignee, Reviewers and Recently closed show data from JSON:API, where the frames
  draw "-" and the chip.
- The mod draws no Needs-you card and posts no toast for a waiting run: the panel's header and the
  list's card say it, and Herdr posts its own toast.
- The header has a Refresh button before "...", which the frames do not have.
- The agent line in the list names the claiming machine ("needs you, studio-mac"); in the
  ticket header and the panel the machine comes from the run's terminal when Herdr shows it.
