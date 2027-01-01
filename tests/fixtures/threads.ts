// Threads of the project p1 as the signed-in user u-me sees them, on the machines and runners of
// fixtures/runners.ts: c2 is mine and online on this computer, c1 mine and offline, c3 is pg's.
import { bakersLayout } from "../../scripts/layout.js";
import { env, flush } from "../harness";
import { RUNNERS, world } from "./runners";
import { activeSpace, applies } from "./shop";

const project: any = await import("../../mods/bakers/project/state.js");
const runners: any = await import("../../mods/bakers/runner/store.js");
const tickets: any = await import("../../mods/bakers/ticket/store.js");
const store: any = await import("../../mods/bakers/thread/store.js");
const stale: any = await import("../../mods/bakers/core/stale.js");
const main = await Bun.file(new URL("herdr-main.json", import.meta.url)).json();

export const CORE = RUNNERS.map((r) => ({ ...r, executor: "herdr-core" }));
const PROJECTS = [
  { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
  { id: "p2", name: "acme-api", key: "API", workspace: { id: "w1", name: "acme" } },
];

/** A thread on my online runner c2 with one run in herdr-core on the host. */
export const thread = (id: string, state = "running", o: any = {}) => ({
  id,
  title: `Title ${id}`,
  state,
  runner: "c2",
  runs:
    state === "new"
      ? []
      : [{ id: `r-${id}`, n: 1, state, executor: "herdr-core", runtime: "host" }],
  ...o,
});

/** A live terminal of a thread, as herdr-core labels it. */
export const terminalOf = (id: string, address = "t7", extra: any = {}) => ({
  address,
  state: "live",
  labels: { "bakers.thread": id },
  ...extra,
});

/** Serves the threads (the array may change between reads) and opens the project p1 in the panel,
 *  with the runners, machines, projects and tickets read. */
export async function opened(threads: any[], extra: any = {}, o: { runners?: boolean } = {}) {
  const { jsonapi, ...tools } = extra;
  activeSpace();
  env.layout = bakersLayout(structuredClone(main));
  const w = world({
    ...tools,
    jsonapi: { projects: PROJECTS, runners: CORE, tickets: [], threads, ...jsonapi },
  });
  await Promise.all([
    project.loadChoices().catch(() => null),
    ...(o.runners === false ? [] : [runners.load(), tickets.ready()]),
  ]);
  await flush();
  project.openProject("p1");
  await applies();
  return w;
}

/** The same, with the threads read. */
export async function read(threads: any[], extra: any = {}) {
  const w = await opened(threads, extra);
  await reread();
  await flush();
  return w;
}

/** The open project's threads read as after a change here. */
export async function reread() {
  store.requestThreads();
  await stale.serveAsked();
  await flush(2);
}

/** Answers the requests whose URL holds `part` with `reply`; returns how to stop. */
export function intercept(part: string, reply: () => Promise<any>) {
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) => (url.includes(part) ? reply() : real(url, opts));
  return () => {
    env.fetch = real;
  };
}
export const broken = async () => new Response("nope", { status: 500 });
