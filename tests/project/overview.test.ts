// The overview of the open project: its statistics for a period and its epics (route project.context).
import { beforeEach, expect, test } from "bun:test";
import { bakersLayout } from "../../scripts/layout.js";
import { world } from "../fixtures/runners";
import { activeSpace, applies, live, resetMod } from "../fixtures/shop";
import {
  findText,
  click,
  env,
  fetched,
  find,
  fireTimers,
  flush,
  load,
  mount,
  reset,
  texts,
} from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { invalidate, serveAsked }: any = await import("../../mods/bakers/core/stale.js");
const state: any = await import("../../mods/bakers/project/state.js");
const tickets: any = await import("../../mods/bakers/ticket/store.js");
const main = await Bun.file(new URL("../fixtures/herdr-main.json", import.meta.url)).json();

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
  env.layout = bakersLayout(structuredClone(main));
});

const ticket = (id: string, extra: any = {}) => ({
  id: id.toLowerCase(),
  identifier: id,
  title: `Title ${id}`,
  state: "plan",
  closed: false,
  project: "p1",
  ...extra,
});
const epic = (id: string, changed: string, extra: any = {}) =>
  ticket(id, { type: "epic", changed: `2026-07-0${changed}T10:00:00+00:00`, ...extra });
const run = (id: string) => ({
  id,
  state: "running",
  agent: "claude",
  started_at: "2026-07-01T10:00:00+00:00",
  closed: false,
});
/** S-9: 2 of 3 closed, one of them cancelled; S-8 was changed later and has one; S-7 none. */
const TICKETS = [
  epic("S-9", "1"),
  epic("S-8", "2"),
  epic("S-7", "3"),
  epic("S-6", "4", { closed: true, state: "done" }),
  ticket("S-1", { parent: "s-9", runs: [run("r1")] }),
  ticket("S-2", { parent: "s-9", closed: true, state: "done" }),
  ticket("S-3", { parent: "s-9", closed: true, state: "cancelled" }),
  ticket("S-4", { parent: "s-8" }),
  ticket("A-1", { project: "p2" }),
];
const MONTH = { created_tickets: 9, closed_tickets: 12, runs_per_ticket: 1.4167, job_rating: 4.25 };

const PROJECTS = [
  { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "Acme" } },
  { id: "p2", name: "acme-api", key: "API", workspace: { id: "w1", name: "Acme" } },
];

async function show(id = "p1") {
  state.openProject(id);
  await applies();
  fireTimers(300);
  await flush();
}
/** The project open beside the tickets read, and its middle. */
async function opened(jsonapi: any = {}) {
  world({ jsonapi: { projects: PROJECTS, tickets: TICKETS, figures: () => MONTH, ...jsonapi } });
  await Promise.all([tickets.ready(), state.loadChoices()]);
  await flush();
  const copy = mount(await load("bakers/main.js"), { view: "project.context" });
  await flush();
  await show();
  return () => copy.render();
}
const part = (root: any, id: string) => texts(find(root, `project-${id}`));
const figureReads = () => fetched().filter((u) => u.includes("/bakers/statistics/"));
/** Answers the requests whose URL holds `text` with `reply`; returns how to stop. */
function intercept(text: string, reply: () => Promise<any>) {
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) => (url.includes(text) ? reply() : real(url, opts));
  return () => {
    env.fetch = real;
  };
}
const broken = async () => new Response("nope", { status: 500 });

test("the figures of this month, open tickets counted here without the epics", async () => {
  const root = await opened();
  expect(part(root(), "statistics")).toEqual([
    "Statistics",
    "This month",
    "Open tickets",
    "2",
    "New",
    "9",
    "Closed",
    "12",
    "Runs per closed ticket",
    "1.4",
    "Rating",
    "4.3",
    "of 5",
  ]);
  expect(figureReads()).toHaveLength(1);
  expect(figureReads()[0]).toContain("project_overview?project_id=p1&filter[period]=month");
});

test("the rating's unit stands on the figure's line, 2 px above its lower edge", async () => {
  const unit = findText((await opened())(), "of 5");
  expect(unit.calls.pb).toEqual([2]);
});

test("a figure without a value is a dash", async () => {
  const root = await opened({ figures: () => ({ created_tickets: 0 }) });
  expect(part(root(), "statistics").slice(4)).toEqual([
    "New",
    "0",
    "Closed",
    "–",
    "Runs per closed ticket",
    "–",
    "Rating",
    "–",
  ]);
});

test("who may not see the figures gets no Statistics and no error; the epics stand", async () => {
  const root = await opened({ figures: () => null });
  expect(find(root(), "project-statistics")).toBeUndefined();
  expect(texts(root())).not.toContain("Retry");
  expect(texts(root())).toContain("Epics");
});

test("figures that cannot be read say why with Retry; the epics stay", async () => {
  const root = await opened();
  const heal = intercept("/bakers/statistics/", broken);
  await show();
  expect(part(root(), "statistics")).toContain("Retry");
  expect(part(root(), "epics")).toContain("S-9");
  heal();
  click(find(find(root(), "project-statistics"), "retry"));
  await flush();
  expect(part(root(), "statistics")).toContain("9");
  expect(part(root(), "statistics")).not.toContain("Retry");
});

test("Refresh reads the open project's figures and epics again", async () => {
  const root = await opened();
  const before = figureReads().length;
  env.timers = []; // only the Refresh may read
  invalidate();
  await serveAsked();
  await flush();
  expect(figureReads()).toHaveLength(before + 1);
  expect(part(root(), "epics")).toContain("S-9");
});

test("a period is chosen from a menu and read once; an older answer landing later is dropped", async () => {
  const answers: Record<string, any> = { month: MONTH, week: { created_tickets: 3 } };
  const root = await opened({ figures: (q: any) => answers[q.get("filter[period]")] ?? {} });
  env.calls.length = 0;
  click(find(root(), "project-period"));
  const [menu]: any = env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0]);
  expect(menu.props.items.map((i: any) => i.label)).toEqual([
    "Today",
    "This week",
    "This month",
    "This quarter",
    "This year",
    "All time",
  ]);
  expect(menu.props.items.find((i: any) => i.current).label).toBe("This month");

  // the quarter's answer hangs, the week's comes
  let late: () => void = () => {};
  const real = env.fetch;
  env.fetch = async (url: string, opts?: any) => {
    if (decodeURIComponent(url).includes("=quarter"))
      await new Promise<void>((ok) => {
        late = ok;
      });
    return real(url, opts);
  };
  const quarter = perform(menu.props.items[3].action);
  await flush();
  expect(part(root(), "statistics").slice(0, 6)).toEqual([
    "Statistics",
    "This quarter",
    "Open tickets",
    "2",
    "New",
    "…",
  ]);
  void perform(menu.props.items[1].action);
  await flush();
  expect(part(root(), "statistics").slice(1, 6)).toEqual([
    "This week",
    "Open tickets",
    "2",
    "New",
    "3",
  ]);
  late();
  await quarter;
  await flush();
  expect(part(root(), "statistics")[5]).toBe("3");
  expect(figureReads()).toHaveLength(2);
});

test("the open epics, the last changed first, with their closed children out of all", async () => {
  const root = await opened();
  expect(part(root(), "epics")).toEqual([
    "Epics",
    "S-7",
    "Title S-7",
    "No tickets yet",
    "S-8",
    "Title S-8",
    "0 of 1 done",
    "S-9",
    "Title S-9",
    "2 of 3 done",
  ]);
  const bar = (id: string) => find(find(root(), `epic-${id}`), "epic-bar");
  expect(bar("S-7")).toBeUndefined();
  expect(bar("S-9")).toBeDefined();
});

test("an epic's dot is the most urgent one of its open tickets, with that one's words", async () => {
  const S5 = ticket("S-5", { parent: "s-9", runs: [run("r5")] });
  const root = await opened({ tickets: [...TICKETS, S5] });
  const dot = (kind: string) => find(find(root(), "epic-S-9"), `run-dot-${kind}`);
  const s5 = live("t8", "S-5", { status: "working" });
  env.terminals = [live("t7", "S-1", { status: "working" }), s5];
  expect(dot("working").calls.tooltip).toEqual(["Working"]);
  expect(texts(find(root(), "epic-S-8"))).toContain("0 of 1 done");
  for (const kind of ["working", "unknown"])
    expect(find(find(root(), "epic-S-8"), `run-dot-${kind}`)).toBeUndefined();
  env.agents = [{ address: "t7", since: Date.now() - 12 * 60_000 }];
  env.terminals = [live("t7", "S-1", { status: "idle" }), s5];
  expect(dot("waiting").calls.tooltip).toEqual(["Waiting · idle for 12m"]);
  const asks = { status: "blocked", report: { kind: "question" } };
  env.terminals = [env.terminals[0], live("t8", "S-5", asks)];
  expect(dot("blocked").calls.tooltip).toEqual(["Blocked · Asked a question"]);
  expect(dot("waiting")).toBeUndefined();
});

test("a click on an epic opens it", async () => {
  const root = await opened();
  click(find(root(), "epic-S-9"));
  await flush();
  expect(env.shared["bakers.selected"]).toBe("S-9");
});

test("a project without open epics shows none; epics that cannot be read say why", async () => {
  const root = await opened({ tickets: [ticket("S-1")] });
  expect(find(root(), "project-epics")).toBeUndefined();
  intercept("ticket_type.name", broken);
  intercept("ticket_type", broken);
  await show();
  expect(part(root(), "epics")).toContain("Retry");
  expect(part(root(), "statistics")).toContain("9");
});

test("nothing of it is read while no project is open", async () => {
  world({ jsonapi: { projects: PROJECTS, tickets: TICKETS, figures: () => MONTH } });
  await Promise.all([tickets.ready(), state.loadChoices()]);
  mount(await load("bakers/main.js"), { view: "project.context" });
  await flush();
  fireTimers(300);
  await flush();
  expect(figureReads()).toEqual([]);
  expect(fetched().filter((u) => u.includes("parent_id"))).toEqual([]);
});
