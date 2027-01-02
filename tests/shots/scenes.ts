// The views the shots of a UI change show, in the order they are opened, each before and after the
// change. A ticket adds the view or the state it changes here, and the entry stays
// (docs/screenshots.md). The world is that of the boards in design/redesign/ (tests/contract/shop.php), and a
// scene that shows a board names it. A place that is pressed is the one the board has it at.

export type SceneWindow = {
  /** Runs a command of Herdr or a mod (`herdr-app do`); throws when Herdr refuses it. */
  do(command: string, args?: object): void;
  /** The mods' shared state. */
  shared(): Record<string, unknown>;
  /** `herdr-app status`. */
  status(): any;
  /** The names of the open tabs. */
  tabs(): string[];
  /** Presses a key by its X name, e.g. "Return". An overlay takes keys; a list only after a click. */
  key(name: string): void;
  /** Presses this place of the window, 1440 x 900, for what no command or key opens. */
  click(x: number, y: number): void;
  /** Puts the pointer on this place and leaves it there, for what shows only under it. */
  point(x: number, y: number): void;
  /** Drags what is at this place to another x, as the line between two columns. */
  drag(x: number, y: number, to: number): Promise<void>;
  /** Polls until `probe` gives a value; fails the scene with `what` after a while. */
  wait<T>(probe: () => Promise<T | null>, what: string): Promise<T>;
  /** Starts a live terminal with these labels, as the runner does for a run or a thread, that prints
   *  the text and waits. One that is there already stays. */
  terminal(labels: Record<string, string>, text: string): void;
  /** The uuid of the project acme-shop. */
  project: string;
  /** Goes on to a step of the world (tests/contract/shop.php); gives the uuids it prints. */
  seed(step: "threads" | "states" | "done" | "failed" | "labels"): Record<string, string>;
};

export type Side = "before" | "after";

export type Scene = {
  /** Names the files: a-z, 0-9 and "-". */
  name: string;
  title: string;
  /** The board it shows, by the name its light and its dark one share. */
  board?: string;
  /** Where the board's overlay stands when that is not the middle of the window. */
  at?: { x: number; y: number };
  /** For a view the ticket adds ("after") or removes ("before"): it exists on that side only. For
   *  every other ticket the added view is on both sides and the removed one on neither. */
  only?: { ticket: string; side: Side };
  /** Opens the view and returns once its data is there. */
  show(w: SceneWindow): Promise<void>;
};

/** The scenes to shoot on one side of a ticket's change. */
export const scenesOf = (scenes: Scene[], side: Side, ticket: string): Scene[] =>
  scenes.filter(({ only }) => {
    if (!only) return true;
    return only.ticket === ticket ? only.side === side : only.side === "after";
  });

const ok = (yes: boolean) => (yes ? true : null);

const NEW = { ticket: "HERDRAPP-75", side: "after" } as const;
const THREADS = { ticket: "HERDRAPP-79", side: "after" } as const;
const SPACES = { ticket: "HERDRAPP-69", side: "after" } as const;

const ACTIVE = { ticket: "HERDRAPP-78", side: "after" } as const;

const TREE = { ticket: "HERDRAPP-81", side: "after" } as const;

const REFRESH = { ticket: "HERDRAPP-83", side: "after" } as const;

const BUG = "SHOP-41";

/** Herdr may refuse a command of the mod right after the install: it has not found its folder yet.
 *  Before the mod's first read there is nothing to open. */
async function opened(w: SceneWindow, command: string, there: () => boolean, what: string) {
  await w.wait(
    async () => ok(typeof (w.shared()["bakers.myRuns"] as any)?.updated === "number"),
    "bakers.myRuns.updated",
  );
  await w.wait(async () => {
    w.do(command);
    await Bun.sleep(500);
    return ok(there());
  }, what);
  await Bun.sleep(1500); // the panel has its width, and what it shows is read
}
const openProject = (w: SceneWindow) =>
  opened(
    w,
    `bakers.project:${w.project}`,
    () => w.shared()["bakers.project"] === w.project && w.shared()["bakers.detail"] === "project",
    "the project",
  );
const openTicket = (w: SceneWindow, id: string) =>
  opened(
    w,
    `bakers.open:${id}`,
    () => (w.shared()["bakers.panelTicket"] as any)?.id === id,
    `bakers.panelTicket to be ${id}`,
  );

async function overlayOpen(w: SceneWindow, what = "the overlay") {
  await w.wait(async () => ok((w.status()?.overlays ?? []).includes("bakers")), what);
  await Bun.sleep(900); // it has the keyboard
}

/** Types into what has the keyboard. */
function type(w: SceneWindow, word: string) {
  for (const letter of word) w.key(letter === " " ? "space" : letter);
}

/** Chooses an action of cmd-K by its name. */
async function choose(w: SceneWindow, name: string) {
  w.do("bakers.actions");
  await overlayOpen(w, "cmd-K");
  type(w, name);
  await Bun.sleep(400);
  w.key("Return");
  await Bun.sleep(900);
}

/** The keyboard to the tree. */
async function toTree(w: SceneWindow) {
  w.do("bakers.tickets");
  await Bun.sleep(700);
}

/** Whether this side's tree has pins: the scene "ticket" sets two where it can. */
const hasPins = (w: SceneWindow) => Array.isArray(w.shared()["bakers.pins"]);

/** Has the tree show only the pinned projects, or all. */
async function onlyPinned(w: SceneWindow, on: boolean) {
  const is = () => w.shared()["bakers.pinnedOnly"] === true;
  if (is() === on) return;
  w.do("bakers.pinned");
  await w.wait(async () => ok(is() === on), "the switch of the pinned projects");
}

/** Pins acme-shop and customer-portal-frontend, as on the boards, with no other tab left open. */
async function pinBoth(w: SceneWindow) {
  const front = () => w.shared()["bakers.project"];
  const pin = async (count: number) => {
    w.do("bakers.menu");
    await overlayOpen(w, "the menu");
    for (const key of ["Up", "Up", "Return"]) w.key(key); // the last one is Open on the web
    const pins = () => (w.shared()["bakers.pins"] as string[]) ?? [];
    await w.wait(async () => ok(pins().length === count), `${count} pinned projects`);
  };
  await toTree(w);
  await w.wait(async () => {
    if (front() !== w.project) w.key("Down");
    await Bun.sleep(700);
    return ok(front() === w.project);
  }, "acme-shop in the dashed tab");
  await pin(1);
  await toTree(w);
  w.key("Down"); // the last project, in the same tab
  await w.wait(async () => ok(front() !== w.project), "the last project");
  await pin(2);
  await toTree(w);
  w.key("Up");
  await w.wait(async () => ok(front() === w.project), "acme-shop again");
}

/** The two filters of the boards: Label checkout, State working and review. */
async function filterBoth(w: SceneWindow) {
  const filter = () => w.shared()["bakers.filter"] as any;
  await openFilter(w);
  for (const key of ["Return", "Down", "Down", "Down", "Return", "Down", "Return"]) w.key(key);
  await w.wait(async () => ok(filter()?.states?.length === 2), "two states");
  w.key("Left");
  await Bun.sleep(300);
  for (const key of ["Down", "Return"]) w.key(key); // Label
  await Bun.sleep(300);
  type(w, "checkout");
  await Bun.sleep(300);
  w.key("Return");
  await w.wait(async () => ok(filter()?.label), "the label");
  await Bun.sleep(700);
}

/** Opens the filters that are on by their button. */
async function openActive(w: SceneWindow) {
  w.click(197, 120);
  await overlayOpen(w, "the filters that are on");
}

async function clearFilters(w: SceneWindow) {
  await openActive(w);
  for (const key of ["Up", "Return"]) w.key(key); // Clear all
  await w.wait(async () => ok(!(w.shared()["bakers.filter"] as any)?.label), "no filter");
  await Bun.sleep(700);
}

/** Presses a tab beside an object: where the boards have it. */
async function side(w: SceneWindow, kind: "project" | "ticket", tab: string, x: number) {
  w.click(x, 129);
  await w.wait(
    async () => ok((w.shared()["bakers.sideTab"] as any)?.[kind] === tab),
    `the tab ${tab}`,
  );
}
const PROJECT_TABS = { threads: 1102, runs: 1180, "project-properties": 1261 };
const TICKET_TABS = { properties: 942, comments: 1020 };
/** Beside a ticket without a live terminal. */
const RUN_TAB = 888;
async function openProjectAt(w: SceneWindow, tab: keyof typeof PROJECT_TABS) {
  await openProject(w);
  await side(w, "project", tab, PROJECT_TABS[tab]);
}
async function openTicketAt(w: SceneWindow, id: string, tab: keyof typeof TICKET_TABS) {
  await openTicket(w, id);
  await side(w, "ticket", tab, TICKET_TABS[tab]);
}

/** Opens both groups of the tab Threads and puts the keyboard `down` lines below the heading Active threads:
 *  two threads, the heading Resolved threads, two more. */
async function atThread(w: SceneWindow, down: number) {
  await openProjectAt(w, "threads");
  const open = () => (w.shared()["bakers.threadGroups"] as any) ?? {};
  w.click(1200, 171); // the heading: closes its group and has the keyboard
  await w.wait(async () => ok(open().active === false), "the group Active threads to close");
  w.key("Right");
  await w.wait(async () => ok(open().active === true), "the group Active threads to open");
  for (const _ of [1, 2, 3]) w.key("Down");
  w.key("Right");
  await w.wait(async () => ok(open().resolved === true), "the group Resolved threads to open");
  for (let at = 3; at !== down; at += Math.sign(down - at)) w.key(at < down ? "Down" : "Up");
  await Bun.sleep(400);
}
/** Opens the menu of the thread on that line. */
async function threadMenu(w: SceneWindow, down: number) {
  await atThread(w, down);
  w.key("period");
  await overlayOpen(w, "the thread's menu");
}

/** What an agent tells Herdr of itself. */
const says = (app: string, state: string, title: string) =>
  `\x1b]7501;state=${state}:app=${app}\x07\x1b]2;${title}\x07`;

/** The live terminals of the boards' two runs. */
function runs(w: SceneWindow) {
  const run = (id: string, text: string) => w.terminal({ "bakers.ticket": id }, text);
  run(BUG, says("claude-code", "blocked:kind=question", BUG) + RUN);
  run("SHOP-56", `${says("claude-code", "working", "SHOP-56")}> Plan SHOP-56\n`);
}

/** Goes on to the project with a conversation, and starts its terminals. */
async function converse(w: SceneWindow) {
  const { thread, build } = w.seed("threads");
  w.terminal({ "bakers.thread": thread }, CONVERSATION);
  w.terminal({ "bakers.thread": build }, says("codex", "idle", "Fix the build"));
  w.do("bakers.refresh");
  await Bun.sleep(63_000); // the runners are read once a minute
}

/** Opens the dialog New ticket over the ticket's comments. */
async function create(w: SceneWindow) {
  await openTicket(w, BUG);
  w.do("bakers.new");
  await overlayOpen(w, "the dialog");
}

async function edit(w: SceneWindow) {
  await openTicket(w, BUG);
  await choose(w, "edit");
}

async function openSpaces(w: SceneWindow) {
  await openProject(w);
  await choose(w, "spaces");
  await Bun.sleep(1500); // its rows are read
}

/** Opens the dropdown of the tree's filter, which then has the keyboard. */
async function openFilter(w: SceneWindow) {
  w.do("bakers.filter");
  await overlayOpen(w, "the filter");
}

const DIM = "\x1b[2m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const PLAIN = "\x1b[0m";
const RUN = [
  `● I can reproduce it: POST /checkout with an empty cart returns 500.`,
  "",
  `● Read(src/checkout/total.ts)`,
  `  ${DIM}└  Read 84 lines${PLAIN}`,
  "",
  `● Update(src/checkout/total.ts)`,
  `  ${DIM}└${PLAIN}  ${GREEN}Added 3 lines${PLAIN}`,
  "",
  `● Should an empty cart show an error or go back to the cart page?`,
  "",
  `${YELLOW}❯ 1. Go back to the cart page${PLAIN}`,
  `${DIM}  2. Show an error${PLAIN}`,
  `${DIM}  3. Type something${PLAIN}`,
].join("\n");
const CONVERSATION = [
  `${DIM}❯ What is open before the release on Friday?${PLAIN}`,
  "",
  `● Six tickets are open. Two of them have a run:`,
  "",
  "  SHOP-41  Checkout fails with an empty cart        waits for your answer",
  "  SHOP-56  Show delivery date on the product page   plan is running",
  "",
  "  Checkout without an account (SHOP-40) is at 5 of 7. I would answer SHOP-41 first,",
  "  it blocks the checkout.",
  "",
  `${DIM}❯ What is left in SHOP-40 after that?${PLAIN}`,
  "",
  `● One ticket without a run:`,
  "",
  "  SHOP-59  Remember the cart for signed-in customers   in review",
  "",
  "❯ ",
].join("\n");

/** Everything from here on is in one window, in this order: what a scene opened stays open, and the tab a
 *  sidebar was left on is the one the next object has. */
export const SCENES: Scene[] = [
  {
    name: "tree-pinned-none",
    title: "The tree shows only pinned projects, and none is",
    only: TREE,
    async show(w) {
      await w.wait(
        async () => ok(typeof (w.shared()["bakers.myRuns"] as any)?.updated === "number"),
        "bakers.myRuns.updated",
      );
      await w.wait(async () => {
        w.do("bakers.pinned"); // throws until Herdr has found the mod
        return true;
      }, "the switch");
    },
  },
  {
    name: "ticket",
    title: "A ticket",
    async show(w) {
      runs(w);
      if (w.shared()["bakers.pinnedOnly"] === true) {
        await onlyPinned(w, false);
        await pinBoth(w);
      }
      await openProject(w); // its tab is the first one, as on the boards
      await openTicket(w, BUG);
    },
  },
  {
    name: "project",
    title: "A project",
    show: openProject,
  },
  // The first step of the world: nobody to hold a conversation with.
  {
    name: "project-runs",
    title: "Project, Runs",
    board: "p1-runs",
    only: NEW,
    async show(w) {
      await toTree(w);
      w.key("Right"); // unfolds the project
      await w.wait(
        async () => ok(((w.shared()["bakers.unfolded"] as string[]) ?? []).includes(w.project)),
        "the project to be unfolded",
      );
      for (const _ of [1, 2, 3]) w.key("Down"); // SHOP-56, which no one opened: the preview
      await w.wait(
        async () => ok((w.shared()["bakers.openTabs"] as any[])?.some((o) => o.preview)),
        "the preview",
      );
      await openProjectAt(w, "runs");
      if (hasPins(w)) await onlyPinned(w, true);
    },
  },
  {
    name: "project-threads",
    title: "Project, Threads",
    board: "p1-threads",
    only: NEW,
    async show(w) {
      if (hasPins(w)) await onlyPinned(w, false);
      await converse(w);
      await openProjectAt(w, "threads");
    },
  },
  {
    name: "project-actions",
    title: "Project, its Actions",
    board: "open-project-actions",
    only: NEW,
    async show(w) {
      await openProject(w);
      w.do("bakers.menu");
      await overlayOpen(w, "the menu");
    },
  },
  {
    name: "thread-new",
    title: "New thread",
    board: "dialog-thread-create",
    only: NEW,
    async show(w) {
      await openProject(w);
      w.do("bakers.menu");
      await overlayOpen(w, "the menu");
      for (const key of ["Down", "Return"]) w.key(key);
      await Bun.sleep(900);
    },
  },
  {
    name: "project-threads-resolved",
    title: "Project, Threads, both groups open",
    only: THREADS,
    async show(w) {
      await atThread(w, 1);
      await side(w, "project", "runs", PROJECT_TABS.runs); // the keyboard's mark goes with the tab
      await Bun.sleep(700);
      await side(w, "project", "threads", PROJECT_TABS.threads);
    },
  },
  {
    name: "thread-menu-active",
    title: "The menu of an active thread",
    only: THREADS,
    show: (w) => threadMenu(w, 1),
  },
  {
    name: "thread-menu-resolved",
    title: "The menu of a resolved thread",
    only: THREADS,
    show: (w) => threadMenu(w, 4),
  },
  {
    name: "thread-resolve",
    title: "Resolve a thread",
    board: "dialog-thread-end", // drawn when it was called End
    only: THREADS,
    async show(w) {
      await threadMenu(w, 1);
      w.key("Return");
      await Bun.sleep(900);
    },
  },
  {
    name: "thread-delete",
    title: "Delete a thread",
    only: THREADS,
    async show(w) {
      await threadMenu(w, 4);
      for (const key of ["Down", "Return"]) w.key(key);
      await Bun.sleep(900);
    },
  },
  {
    name: "project-overview",
    title: "Project, Overview and Properties",
    board: "p1-project-properties",
    only: NEW,
    async show(w) {
      await openProjectAt(w, "project-properties");
      w.click(417, 129); // Overview
      await Bun.sleep(1500);
    },
  },
  {
    name: "project-spaces",
    title: "The modal Spaces of a project, from cmd-K",
    board: "spaces",
    at: { x: 440, y: 372 }, // one machine, not two
    only: NEW,
    show: openSpaces,
  },
  {
    name: "ticket-run",
    title: "Ticket, Run",
    board: "SHOP-41-run",
    only: NEW,
    show: (w) => openTicket(w, BUG),
  },
  {
    name: "ticket-properties",
    title: "Ticket, Properties and Plan",
    board: "SHOP-41-properties",
    only: NEW,
    async show(w) {
      await openTicketAt(w, BUG, "properties");
      w.click(393, 129); // Plan
      await Bun.sleep(500);
    },
  },
  {
    name: "ticket-labels",
    title: "Choosing a ticket's labels",
    board: "picker-labels",
    at: { x: 1165, y: 315 },
    only: NEW,
    async show(w) {
      await openTicketAt(w, BUG, "properties");
      w.click(1165, 315); // the + behind them
      await overlayOpen(w, "the list");
    },
  },
  {
    name: "ticket-relations",
    title: "What blocks a ticket and what it blocks, and choosing one more",
    only: TREE,
    async show(w) {
      await openTicketAt(w, BUG, "properties");
      w.click(995, 571); // the + under the two that block it
      await overlayOpen(w, "the list");
    },
  },
  {
    name: "ticket-testing",
    title: "Ticket, Testing",
    board: "SHOP-41-testing",
    only: { ticket: "HERDRAPP-77", side: "after" },
    async show(w) {
      await openTicket(w, BUG);
      w.click(450, 129); // the last tab over its text; the board has it beside the ticket
      await w.wait(
        async () => ok((w.shared()["bakers.leftTab"] as any)?.ticket === "testing"),
        "the tab Testing",
      );
      if (hasPins(w)) await filterBoth(w);
      await Bun.sleep(500);
    },
  },
  {
    name: "ticket-comments",
    title: "Ticket, Comments",
    board: "SHOP-41-comments",
    only: NEW,
    async show(w) {
      if (hasPins(w)) await clearFilters(w);
      await openTicketAt(w, BUG, "comments");
      w.click(328, 129); // Description: a scene before chose another tab
      await Bun.sleep(500);
    },
  },
  {
    name: "ticket-menu",
    title: "Ticket, its Actions",
    board: "open-palette",
    only: NEW,
    async show(w) {
      await openTicket(w, BUG);
      w.do("bakers.menu");
      await overlayOpen(w, "the menu");
    },
  },
  {
    name: "ticket-new-window",
    title: "New ticket over the window",
    board: "open-dialog-create",
    only: NEW,
    show: create,
  },
  {
    name: "ticket-new",
    title: "New ticket",
    board: "dialog-create",
    show: create,
  },
  {
    name: "ticket-actions",
    title: "cmd-K",
    board: "palette",
    at: { x: 481, y: 140 },
    async show(w) {
      await openTicket(w, BUG);
      w.do("bakers.actions");
      await overlayOpen(w, "cmd-K");
    },
  },
  {
    name: "goto",
    title: "Go to ticket",
    board: "goto",
    at: { x: 481, y: 140 }, // the list is longer than the board's
    async show(w) {
      w.do("bakers.goto");
      await overlayOpen(w, "Go to ticket");
    },
  },
  {
    name: "ticket-edit",
    title: "Edit a ticket",
    board: "dialog-edit",
    only: NEW,
    show: edit,
  },
  {
    name: "ticket-edit-type",
    title: "Edit a ticket, Type open",
    board: "dialog-edit-type",
    at: { x: 490, y: 295 },
    only: NEW,
    async show(w) {
      await edit(w);
      w.click(612, 522);
      await Bun.sleep(500);
    },
  },
  {
    name: "ticket-state",
    title: "Change a ticket's state",
    board: "dialog-state",
    only: NEW,
    async show(w) {
      await openTicket(w, BUG);
      await choose(w, "change state");
      type(w, "review");
      await Bun.sleep(400);
      w.key("Return");
      await Bun.sleep(900);
    },
  },
  {
    name: "ticket-cancel-run",
    title: "Cancel a run",
    board: "dialog-cancel",
    only: NEW,
    async show(w) {
      await openTicket(w, BUG);
      await choose(w, "cancel run");
    },
  },
  {
    name: "ticket-freeze",
    title: "Freeze a ticket",
    board: "dialog-freeze",
    only: NEW,
    async show(w) {
      await openTicket(w, BUG);
      await choose(w, "freeze");
    },
  },
  {
    name: "ticket-review",
    title: "A ticket in review, Properties",
    board: "SHOP-59-properties",
    only: NEW,
    async show(w) {
      await openTicketAt(w, "SHOP-59", "properties");
      if (!hasPins(w)) return;
      await filterBoth(w);
      await openActive(w);
    },
  },
  // No board shows these.
  {
    name: "ticket-spaces",
    title: "The modal Spaces of a ticket",
    only: SPACES,
    async show(w) {
      if (hasPins(w)) await clearFilters(w);
      await openTicket(w, BUG);
      await choose(w, "spaces");
    },
  },
  {
    name: "run-states",
    title: "Runs: blocked, idle, starting, unknown and working",
    async show(w) {
      w.seed("states"); // SHOP-58 is only claimed, and SHOP-59 has no terminal
      w.terminal({ "bakers.ticket": "SHOP-57" }, says("claude-code", "idle", "SHOP-57"));
      w.do("bakers.refresh");
      await openProjectAt(w, "runs");
      await Bun.sleep(2000); // the new runs are read
    },
  },
  {
    name: "active-runs",
    title: "Your active runs: blocked, one without a terminal, and the others",
    async show(w) {
      await openProject(w);
      await Bun.sleep(1500);
    },
  },
  {
    name: "active-run-open",
    title: "An active run in the overlay, which Esc closes",
    only: ACTIVE,
    async show(w) {
      w.click(150, 666); // the first row: SHOP-41
      await w.wait(async () => ok((w.status()?.overlays ?? []).includes("layout")), "the overlay");
      await Bun.sleep(900);
    },
  },
  {
    name: "tree-my-runs",
    title: "The green dot of a project on: only the tickets with your active runs",
    only: TREE,
    async show(w) {
      await openProject(w);
      await toTree(w);
      w.key("m");
    },
  },
  {
    name: "tree-filter",
    title: "The tree's filter",
    board: "filter",
    at: { x: 197, y: 90 },
    only: NEW,
    async show(w) {
      if (hasPins(w)) {
        await toTree(w);
        w.key("m"); // all tickets again
        await Bun.sleep(500);
      }
      await openFilter(w);
    },
  },
  {
    name: "tree-filter-values",
    title: "The tree's filter, a value of Type on and its values shown",
    only: NEW,
    async show(w) {
      const values = async () => {
        await openFilter(w);
        for (const key of ["Down", "Down", "Return"]) w.key(key); // Type
        await Bun.sleep(300);
      };
      await values();
      type(w, "feat");
      w.key("Return");
      await w.wait(
        async () => ok((w.shared()["bakers.filter"] as any)?.type === "feature"),
        "the type",
      );
      await Bun.sleep(500);
      await values();
    },
  },
  {
    name: "tree-filtered",
    title: "The tree narrowed by a filter and a search",
    only: NEW,
    async show(w) {
      w.do("bakers.tickets"); // the keyboard to the tree
      await Bun.sleep(700);
      w.key("slash");
      type(w, "cart");
    },
  },
  {
    name: "active-runs-none",
    title: "No active runs",
    async show(w) {
      w.seed("done");
      w.do("bakers.tickets"); // the keyboard to the tree
      w.do("bakers.refresh");
      await openProject(w);
      await w.wait(
        async () => ok((w.shared()["bakers.myRuns"] as any)?.count === 0),
        "no run to be active",
      );
    },
  },
  {
    name: "sidebar-rail",
    title: "The sidebar as a rail: Herdr's two buttons at its foot, without the refresh",
    only: REFRESH,
    async show(w) {
      w.do("layout.resize", { id: "sidebar", px: 44 });
      await Bun.sleep(1500);
    },
  },
  // Near the end: no scene before it has this ticket's tab.
  {
    name: "run-failed",
    title: "A ticket whose newest run failed, its error log",
    async show(w) {
      w.do("layout.resize", { id: "sidebar", px: 280 }); // the scene before made it a rail
      w.seed("failed");
      w.key("Escape"); // the tree's search
      await openTicket(w, "SHOP-60");
      await side(w, "ticket", "run", RUN_TAB);
      await Bun.sleep(1500); // the log is read
    },
  },
  {
    name: "ticket-labels-many",
    title: "A ticket with many and long labels in a narrow column",
    only: TREE,
    async show(w) {
      w.seed("labels");
      w.do("bakers.refresh");
      await openTicketAt(w, "API-12", "properties");
      await Bun.sleep(2200); // a width is taken for the user's once its command has landed
      await w.drag(857, 500, 1140);
    },
  },
];
