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
  /** Polls until `probe` gives a value; fails the scene with `what` after a while. */
  wait<T>(probe: () => Promise<T | null>, what: string): Promise<T>;
  /** The seeded project's open tickets: identifier → state. */
  tickets: Map<string, string>;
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

export const SCENES: Scene[] = [
  {
    name: "tickets",
    title: "Tickets",
    async show(w) {
      // Right after the install Herdr may not have found the mod's folder yet, and refuses.
      await w.wait(async () => {
        w.do("tab.new", { mod: "bakers", props: { view: "ticket.list" }, name: "Tickets" });
        return true;
      }, "Herdr to open a tab of the mod");
      await w.wait(async () => ok(w.tabs().includes("Tickets")), "the Tickets tab");
      await w.wait(
        async () => ok(w.tickets.has(String(w.shared()["bakers.selected"]))),
        "bakers.selected to be an open ticket",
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
    // The seeded project is selected from the start; the panel shows it, as Enter in the list does.
    async show(w) {
      w.do("layout.show", { id: "panel" });
      w.do("layout.select", { stack: "panel-body", child: "project" });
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
