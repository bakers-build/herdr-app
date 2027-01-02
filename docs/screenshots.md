# Screenshots of a UI change

Every ticket that changes what the app shows hands over real screenshots of the running Herdr, before
and after the change and beside the [boards](#the-boards) it was drawn on, behind one link: `<ticket url>/link/shots`. When a run has to take them, and
what it writes into its handoff, is in [WORKFLOW.md](../WORKFLOW.md) (`bb-phase-validate`,
`bb-phase-outtake`, `bb-phase-transition`).

## Taking them

```sh
npm run shots          # takes them, about 15 minutes
npm run shots:serve    # serves them on 127.0.0.1:18090; -- --stop ends it
```

`npm run shots` needs Docker, Node, Git and tar, no screen and no person; Bun and Herdr are in the
image it builds (`tests/shots/Dockerfile`). In a container it starts for each side a bakers server with
the boards' world (`tests/server/bakers-server.ts`, `tests/contract/shop.php`) and a real Herdr window (`tests/e2e/session.ts`, as
the E2E run does), 1440 x 900, with that side's mod, installer and pinned Herdr:

- **before** is the merge base with `origin/next`, so other tickets' changes do not show;
- **after** is `HEAD`. Uncommitted changes of the UI or of `tests/shots` are refused: the shots belong to a
  commit.

Every scene is shot twice: in light mode, then as it stands in dark mode (`<scene>-dark`), which the window
switches to without opening the view again.

The UI is `mods/`, `scripts/install.ts`, `scripts/layout.js` and `types/herdr-version.json`.

Every scene is taken each time, also those the ticket does not mean to touch, so an unwanted change shows
too. The page puts the views that **look different** first, marked *Changed*, *New* or *Removed*; the others
are folded below them. The command names the changed ones as well.

Open **every** picture before you hand them over. A view you changed that is not marked, or a marked one you
did not touch, needs a look. The data is the same on both sides; only an age
("1m", "2m") may differ and mark a view. A blinking text cursor and the growing ring of a working run do not.

## The files

`assets-ai/<TICKET>/shots/site/`, which Git ignores: `index.html`, `<scene>-board.png`,
`<scene>-before.png`, `<scene>-after.png` and `shots.json` (ticket, both commits, time, scenes and whether each changed). New shots replace the old ones
only when all of them are taken.

## Adding a view or a state

A scene is an entry of `tests/shots/scenes.ts`; it stays there for later tickets.

```ts
{
  name: "goto",                // the file name
  title: "Go to ticket",
  board: "goto",               // the board that shows it, if one does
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
- Scenes use commands and keys (`w.key("Down")`, by the X name), and `w.click(x, y)` only for what neither
  reaches: it presses a place, which moves with the layout, so wait for what the press does. An overlay takes keys, and so
  does the tree once a project or ticket opened or after `bakers.tickets`. Missing data goes into
  `tests/contract/shop.php`.
- What shows only under the pointer: `w.point(x, y)` leaves the pointer there; `w.click` takes it away again.
- A live run or thread is a terminal with the runner's labels: `w.terminal({ "bakers.ticket": id }, text)`
  or `{ "bakers.thread": id }`. It stays for the later scenes, so shoot the state without it first.
- The world has steps. In the first the user has no runner for a conversation; `w.seed("threads")` goes on
  to the second, with the conversation. The scenes before and after that call stand in this order. Two more steps
  follow: `w.seed("states")` starts three more runs, and `w.seed("done")` ends every run of the user's tickets.
- A state no scene can reach (a server error): shoot the view it belongs to and name the missing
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

## The boards

`design/redesign/` holds the boards the app is drawn on, each light and dark: their HTML (`html/`), their
pictures (`png/`) and their sizes (`html/canvas.json`). Every board but `Tokens` has one scene, which names it
(`tests/shots-scenes.test.ts`). The page then shows the board and the window side by side, above before and
after. A board of an overlay shows only that, so the window is cut to the same place: the middle, or where the
scene says (`at`).

The colors, text styles and radii the boards are drawn with are those of the app: `tests/tokens/boards.test.ts`.
Spacing and heights are the [design tokens](design-tokens.md).

### Known differences

What looks different from its board, and stays so:

| Where | Difference | Reason |
|---|---|---|
| Small icons | the lines look a little stronger | the same shape, size and color; Herdr smooths edges in another way |
| Everywhere | letters are some tenths of a pixel wider or narrower | Herdr draws its text itself; the boards are a browser's |
| Top left | *Search or run* instead of the macOS buttons | the shots are taken on Linux; Herdr places them |
| Below the tree | *Active runs* instead of Herdr's list of agents | the list replaced it after the boards were drawn |
| Tab `1`, status bar | Herdr's own content | these blocks are Herdr's |
| Terminals | another font, left edge and line height; the prompt stands in the text, not in a box | Herdr's terminal, by the user's own setting; the box is the agent's own |
| The dot of a working run | its ring grows and comes back; on the board it starts again small | Herdr's loop swings a value there and back |
| Preview tab | not slanted; its dashes are shorter and finer, in dark hard to see | the font has no italic; Herdr sets the length of a dash |
| Status bar | no *My runs* | it is only a filter now, as agreed |
| Project picture | always letters | Herdr draws no picture from outside the app |
| Lists in Markdown, inline code | smaller dots, paler numbers, a ground behind code that covers only the lower part of its text and a gap after it, some pixels between lines | Herdr's own Markdown view |
| New ticket | 29 px lower | Herdr puts a dialog in the middle of the window |
| Placeholders | a little darker in light, clearly lighter in dark | Herdr's text field takes the muted color, the boards the browser's gray |
| Edit... | Parent holds SHOP-40, on the board nothing | SHOP-41 belongs to that epic on every other board |
| Labels | those the ticket has are semibold with a tick, not *No labels* | the ticket has two labels, on the board of its properties too |
| Go to ticket | many more rows than the seven drawn: the epics and the twelve tickets of the portal project; so it is 622 px high, not 272, and its last row is cut (the page of pairs shows only the top of it) | the search finds epics as well, and every board gives the portal project 12 open tickets |
| SHOP-59 | a 1 at Comments, and more tabs of tickets | its summary is a comment; the scenes before opened the others |
| Ticket, tab Summary | only when there is a summary | as agreed: a tab without text is none |
| Ticket, Testing | a tab of the main area, over the ticket's text; the boards have it on the right, also in their other ticket tabs | as asked in HERDRAPP-77, after the boards were drawn |
| Project, Threads | two groups with headings, *Resolved threads* closed; the board has one list | as asked in HERDRAPP-79, after the boards were drawn |
| The question before a thread is resolved | *Resolve*, not *End*, and it can be reopened | the same |
| Comments, the plan's row | its first line | the board of the comments joins the plan to one sentence, that of the tab Plan has a list; the data follows the list |
| Branch and Target | SHOP-59 has both, SHOP-41's target is the epic's branch | the server names them when a ticket is made |
| *Spent* | None | the server does not give it to an API client |
| Comments | the writer's name, also for your own | the same name as on the web |
| Spaces | one machine in the shots, two on the board | a second machine needs a second Herdr |
| Palette | more actions than drawn, so the last row in sight is cut | every action that was there stays; the list scrolls |
| Windows | the line between the columns, *Actions* and *Filter* 1 px further left, tabs 1 px higher, titles 1 px lower | not established; seen only side by side |
