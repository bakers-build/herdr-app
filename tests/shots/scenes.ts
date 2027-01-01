// The views the shots of a UI change show, in the order they are opened, each before and after the
// change. A ticket adds the view or the state it changes here, and the entry stays
// (docs/screenshots.md). Scenes only read: both sides use the same seeded server.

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
  /** Polls until `probe` gives a value; fails the scene with `what` after a while. */
  wait<T>(probe: () => Promise<T | null>, what: string): Promise<T>;
  /** Starts a live terminal with these labels, as the runner does for a run or a thread, that prints
   *  the text and waits. One that is there already stays. */
  terminal(labels: Record<string, string>, text: string): void;
  /** The seeded project's uuid. */
  project: string;
  /** Its open tickets: identifier → state. */
  tickets: Map<string, string>;
  /** Its running threads, the main one first. */
  threads: string[];
};

export type Side = "before" | "after";

export type Scene = {
  /** Names the files: a-z, 0-9 and "-". */
  name: string;
  title: string;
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

/** A project of the seed with open tickets and a runner of the user, but no thread
 *  (tests/contract/threads.php). */
const EMPTY = "dbf00000-0000-4000-8000-000000000001";
/** A ticket of it with ended runs, labels, comments and ready-to-test. */
const FULL = "BB-142";
const AFTER = { ticket: "HERDRAPP-68", side: "after" } as const;
const BEFORE = { ticket: "HERDRAPP-68", side: "before" } as const;
const SPACES = { ticket: "HERDRAPP-69", side: "after" } as const;

/** Herdr may refuse a command of the mod right after the install: it has not found its folder yet.
 *  Before the mod's first read there is nothing to open. */
async function opened(w: SceneWindow, command: string, there: () => boolean, what: string) {
  await w.wait(
    async () => ok(typeof (w.shared()["bakers.myRuns"] as any)?.updated === "number"),
    "bakers.myRuns.updated",
  );
  await w.wait(async () => {
    if (there()) return true;
    w.do(command);
    await Bun.sleep(500);
    return ok(there());
  }, what);
}
const openProject = (w: SceneWindow, uuid: string) =>
  opened(
    w,
    `bakers.project:${uuid}`,
    () => w.shared()["bakers.project"] === uuid && w.shared()["bakers.detail"] === "project",
    `the project ${uuid}`,
  );
const openTicket = (w: SceneWindow, id: string) =>
  opened(
    w,
    `bakers.open:${id}`,
    () => (w.shared()["bakers.panelTicket"] as any)?.id === id,
    `bakers.panelTicket to be ${id}`,
  );

/** Opens the dropdown of the tree's filter, which then has the keyboard. */
async function openFilter(w: SceneWindow) {
  w.click(125, 98); // the button Filter
  await w.wait(async () => ok((w.status()?.overlays ?? []).includes("bakers")), "the dropdown");
  await Bun.sleep(900);
}

const overlayOpen = (w: SceneWindow, what = "the overlay") =>
  w.wait(async () => ok((w.status()?.overlays ?? []).includes("bakers")), what);

/** Opens the modal Spaces of the seeded project. */
async function openSpaces(w: SceneWindow) {
  await openProject(w, w.project);
  await Bun.sleep(1500); // the panel has its width
  w.click(1022, 63); // the header's "..."
  await overlayOpen(w);
  await Bun.sleep(900);
  w.key("Return"); // Spaces...
}

/** Opens the ticket FULL and presses this tab of its sidebar. */
async function openSide(w: SceneWindow, tab: string, x: number) {
  await openTicket(w, FULL);
  await Bun.sleep(1500); // the panel has its width
  w.click(x, 58);
  await w.wait(
    async () => ok((w.shared()["bakers.sideTab"] as any)?.ticket === tab),
    `the tab ${tab}`,
  );
}

export const SCENES: Scene[] = [
  {
    name: "tickets",
    title: "Tickets",
    only: BEFORE,
    async show(w) {
      // Right after the install Herdr may not have found the mod's folder yet, and refuses.
      await w.wait(async () => {
        w.do("tab.new", { mod: "bakers", props: { view: "ticket.list" }, name: "Tickets" });
        return true;
      }, "Herdr to open a tab of the mod");
      await w.wait(async () => ok(w.tabs().includes("Tickets")), "the Tickets tab");
      await w.wait(
        async () => ok(Boolean(w.shared()["bakers.selected"])),
        "bakers.selected to be a ticket",
      );
      await w.wait(
        async () => ok(typeof (w.shared()["bakers.myRuns"] as any)?.updated === "number"),
        "bakers.myRuns.updated",
      );
    },
  },
  {
    name: "ticket",
    title: "An open ticket",
    only: BEFORE,
    async show(w) {
      const [id] = [...w.tickets.keys()].sort();
      w.do(`bakers.open:${id}`);
      await w.wait(
        async () => ok((w.shared()["bakers.panelTicket"] as any)?.id === id),
        `bakers.panelTicket to be ${id}`,
      );
    },
  },
  {
    name: "projects",
    title: "Projects",
    only: BEFORE,
    async show(w) {
      w.do("tab.new", { mod: "bakers", props: { view: "project.list" }, name: "Projects" });
      await w.wait(async () => ok(w.tabs().includes("Projects")), "the Projects tab");
      await w.wait(
        async () => ok(/^[0-9a-f-]{36}$/.test(String(w.shared()["bakers.project"]))),
        "bakers.project to be a project's uuid",
      );
    },
  },
  {
    name: "project",
    title: "An open project",
    only: BEFORE,
    async show(w) {
      w.do(`bakers.project:${w.project}`);
      await w.wait(async () => ok(w.shared()["bakers.project"] === w.project), "the project");
    },
  },
  {
    name: "project-thread",
    title: "A project with its main thread",
    only: AFTER,
    async show(w) {
      w.terminal(
        { "bakers.thread": w.threads[0] },
        "> What is open in this project?\n\nSix tickets are open. Two of them wait for a review.\n\n> ",
      );
      await openProject(w, w.project);
      w.key("Right"); // the tree has the keyboard: unfolds the project
      await w.wait(
        async () => ok(((w.shared()["bakers.unfolded"] as string[]) ?? []).includes(w.project)),
        "the project to be unfolded",
      );
    },
  },
  {
    name: "project-empty",
    title: "A project without a main thread",
    only: AFTER,
    show: (w) => openProject(w, EMPTY),
  },
  {
    name: "project-properties",
    title: "A project's Properties",
    only: AFTER,
    async show(w) {
      await openProject(w, EMPTY);
      await Bun.sleep(1500); // the panel has its width
      w.click(1200, 62); // the sidebar's tab Properties
      await w.wait(
        async () => ok((w.shared()["bakers.sideTab"] as any)?.project === "project-properties"),
        "the tab Properties",
      );
    },
  },
  {
    name: "project-spaces",
    title: "The modal Spaces of a project",
    only: SPACES,
    show: openSpaces,
  },
  {
    name: "project-spaces-settings",
    title: "The modal Spaces of a project, a runner's settings unfolded",
    only: SPACES,
    async show(w) {
      await openSpaces(w);
      await Bun.sleep(1500); // the modal is there, with its rows
      w.click(550, 505); // the name of the second runner
    },
  },
  {
    name: "ticket-spaces",
    title: "The modal Spaces of a ticket",
    only: SPACES,
    async show(w) {
      await openTicket(w, FULL);
      await Bun.sleep(1500); // its runs are read
      w.do("bakers.actions");
      await overlayOpen(w);
      await Bun.sleep(900);
      for (const letter of "spaces") w.key(letter);
      await Bun.sleep(400);
      w.key("Return");
    },
  },
  {
    name: "ticket-idle",
    title: "A ticket without a live run",
    only: AFTER,
    show: (w) => openTicket(w, FULL),
  },
  {
    name: "ticket-review",
    title: "A ticket in review",
    async show(w) {
      const id = [...w.tickets].find(([, state]) => state === "review")?.[0];
      if (!id) throw new Error("the seed has no ticket in review");
      await openTicket(w, id);
    },
  },
  {
    name: "ticket-run",
    title: "A ticket with a live run",
    only: AFTER,
    async show(w) {
      w.terminal(
        { "bakers.ticket": FULL, "bakers.run": "12" },
        "> Working on BB-142\n\n  Read the ticket and its spec.\n  Writing the first test.\n\n> ",
      );
      await openTicket(w, FULL);
    },
  },
  {
    name: "open-tabs",
    title: "Several open tabs and the preview",
    only: AFTER,
    async show(w) {
      for (const id of [...w.tickets.keys()].sort().slice(0, 3)) await openTicket(w, id);
      await openProject(w, w.project);
      w.do("bakers.tickets"); // the keyboard to the tree
      await Bun.sleep(700);
      w.key("Up"); // the project above, which has no tab
      await w.wait(
        async () => ok((w.shared()["bakers.openTabs"] as any[])?.some((o) => o.preview)),
        "the preview",
      );
    },
  },
  {
    name: "tree-filter",
    title: "The tree's filter, open, with what is on",
    only: AFTER,
    async show(w) {
      const chosen = (part: string) =>
        w.wait(
          async () => ok((w.shared()["bakers.filter"] as any)?.[part] === "feature"),
          `the ${part}`,
        );
      await openFilter(w);
      for (const key of ["Down", "Down", "Return"]) w.key(key); // Type
      await Bun.sleep(300);
      for (const letter of "feat") w.key(letter);
      w.key("Return");
      await chosen("type");
      await Bun.sleep(500);
      await openFilter(w);
      w.key("Return"); // State and its values
    },
  },
  {
    name: "tree-filter-project",
    title: "The tree's filter at its projects, one of them on",
    only: AFTER,
    async show(w) {
      const projects = async () => {
        await openFilter(w);
        for (const key of ["Down", "Down", "Down", "Down", "Return"]) w.key(key); // Project
        await Bun.sleep(300);
      };
      await projects();
      for (const letter of "platform") w.key(letter);
      w.key("Return");
      await w.wait(
        async () => ok(Boolean((w.shared()["bakers.filter"] as any)?.project)),
        "the project",
      );
      await Bun.sleep(500);
      await projects();
    },
  },
  {
    name: "tree-filtered",
    title: "The tree narrowed by a search",
    only: AFTER,
    async show(w) {
      w.do("bakers.tickets"); // the keyboard to the tree
      await Bun.sleep(700);
      w.key("slash");
      for (const letter of "pager") w.key(letter);
    },
  },
  // These leave the sidebar on another tab, and the last one the form open.
  {
    name: "ticket-properties",
    title: "A ticket's Properties",
    show: (w) => openSide(w, "properties", 944),
  },
  {
    name: "ticket-comments",
    title: "A ticket's Comments",
    show: (w) => openSide(w, "comments", 1030),
  },
  {
    name: "ticket-actions",
    title: "The actions of a ticket",
    async show(w) {
      w.do("bakers.actions");
      await overlayOpen(w, "the actions");
    },
  },
  {
    name: "ticket-new",
    title: "The dialog for a new ticket",
    async show(w) {
      w.do("bakers.new");
      await overlayOpen(w, "the dialog");
    },
  },
  {
    name: "ticket-edit",
    title: "The dialog that edits a ticket",
    async show(w) {
      w.click(787, 95); // the header's Edit...
      await overlayOpen(w, "the dialog");
    },
  },
  {
    name: "ticket-edit-text",
    title: "A ticket's title and description, edited in place",
    async show(w) {
      w.click(500, 131); // the title
      await Bun.sleep(700);
    },
  },
  {
    name: "manage",
    title: "Manage bakers",
    only: { ticket: "HERDRAPP-64", side: "before" },
    async show(w) {
      w.do("bakers.manage");
      await w.wait(
        async () => ok((w.status()?.overlays ?? []).includes("bakers")),
        "bakers among the overlays",
      );
    },
  },
];
