// project/detail: what the open project reads: the project and its environments, each on its own.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, fetched, flush, reset } from "../harness";

const { asDetail }: any = await import("../../mods/bakers/project/model.js");
const { ProjectDetails }: any = await import("../../mods/bakers/project/detail.js");
const { webUrl }: any = await import("../../mods/bakers/project/repository.js");
const state: any = await import("../../mods/bakers/project/state.js");

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
});

afterEach(() => setSystemTime());

const SHOP = {
  id: "p1",
  name: "acme-shop",
  key: "ACMESHOP",
  workspace: { id: "w1", name: "Acme Inc", slug: "acme" },
  description: "The shop",
  repository: { url: "git@git.example:acme/shop.git", default_branch: "next" },
  env_vars: [{ name: "SECRET_TOKEN", value: "hush" }],
};
const API = { id: "p2", name: "acme-api", key: "ACMEAPI", workspace: SHOP.workspace };
const ENVIRONMENTS = [
  { id: "e2", name: "stage", project: "p1", tier: "staging", branch: "next" },
  { id: "e1", name: "live", project: "p1", tier: "production", base_url: "https://shop.example" },
  { id: "e3", name: "api", project: "p2" },
];
const serve = (extra: any = {}) =>
  backend({ jsonapi: { projects: [SHOP, API], environments: ENVIRONMENTS, ...extra } });

/** Answers requests to this entity with `reply`, everything else as before. */
function intercept(entity: string, reply: (next: () => Promise<any>) => Promise<any>) {
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes(`/${entity}/`) ? reply(() => real(url, opts)) : real(url, opts);
}
const notFound = async () => new Response("{}", { status: 404 });

test("asDetail: an empty text is none, a field left out stays unknown, the branch defaults", () => {
  expect(
    asDetail({
      id: "p1",
      name: "a",
      key: "A",
      description: "",
      repository: { url: "git@x:a.git", default_branch: null },
    }),
  ).toMatchObject({ description: null, repository: { url: "git@x:a.git", branch: "main" } });
  const bare = asDetail({ id: "p1", name: "a", key: "A" });
  expect(bare.description).toBeUndefined();
  expect(bare.repository).toBeUndefined();
  expect(asDetail({ id: "p1", name: "a", key: "A", repository: null }).repository).toBeNull();
});

test("load reads the project and what belongs to it, its environments by name", async () => {
  serve();
  const d = new ProjectDetails();
  expect(d.get("p1")).toEqual({
    project: { data: null, error: null, loading: false },
    environments: { data: null, error: null, loading: false },
    figures: { data: null, error: null, loading: false },
    epics: { data: null, error: null, loading: false },
  });
  const reading = d.load("p1");
  expect(d.get("p1").project.loading).toBe(true);
  await reading;
  const { project, environments } = d.get("p1");
  expect(project).toEqual({
    data: {
      uuid: "p1",
      name: "acme-shop",
      key: "ACMESHOP",
      workspace: { uuid: "w1", name: "Acme Inc", slug: "acme" },
      group: null,
      description: "The shop",
      repository: { url: "git@git.example:acme/shop.git", branch: "next" },
    },
    error: null,
    loading: false,
  });
  expect(environments.data).toEqual([
    { uuid: "e1", name: "live", tier: "production", branch: null, url: "https://shop.example" },
    { uuid: "e2", name: "stage", tier: "staging", branch: "next", url: null },
  ]);
});

test("the environments fail alone, and the project fails alone", async () => {
  serve();
  intercept("bb_environment", notFound);
  const d = new ProjectDetails();
  await d.load("p1");
  expect(d.get("p1").project.data.name).toBe("acme-shop");
  expect(d.get("p1").project.error).toBeNull();
  expect(d.get("p1").environments.error).not.toBeNull();
  expect(d.get("p1").environments.data).toBeNull();
  serve();
  intercept("bb_project", notFound);
  await d.load("p2");
  expect(d.get("p2").project.error).not.toBeNull();
  expect(d.get("p2").environments.data.map((e: any) => e.name)).toEqual(["api"]);
});

test("a failed reload keeps what was read beside its error", async () => {
  serve();
  const d = new ProjectDetails();
  await d.load("p1");
  intercept("bb_environment", notFound);
  await d.load("p1");
  expect(d.get("p1").environments.error).not.toBeNull();
  expect(d.get("p1").environments.data).toHaveLength(2);
});

test("a late answer does not replace a newer read", async () => {
  const projects = [{ ...SHOP, description: "old" }];
  serve({ projects });
  let release = () => {};
  let first = true;
  intercept("bb_project", async (next) => {
    const answer = await next();
    if (first) {
      first = false;
      await new Promise<void>((ok) => {
        release = ok;
      });
    }
    return answer;
  });
  const d = new ProjectDetails();
  const old = d.load("p1");
  await flush(5);
  projects[0] = { ...SHOP, description: "new" };
  await d.load("p1");
  expect(d.get("p1").project.data.description).toBe("new");
  release();
  await old;
  expect(d.get("p1").project.data.description).toBe("new");
  expect(d.get("p1").project.loading).toBe(false);
});

test("a read without an answer fails after 30 s; the other part stays", async () => {
  serve();
  intercept("bb_environment", () => new Promise(() => {}));
  const d = new ProjectDetails();
  const start = Date.now();
  void d.load("p1");
  await flush(5);
  expect(d.expire(start + 1000)).toBe(false);
  expect(d.expire(Date.now() + 30000)).toBe(true);
  expect(d.expire(Date.now() + 30000)).toBe(false);
  const { project, environments } = d.get("p1");
  expect(project.data.name).toBe("acme-shop");
  expect(project.error).toBeNull();
  expect(environments.loading).toBe(false);
  expect(environments.error.offline).toBe(true);
  expect(environments.error.message).toBe(
    "bakers offline: the environments did not load within 30 s",
  );
});

test("webUrl: the project's page, null when a part of the address is not known", async () => {
  serve();
  const project = {
    uuid: "p1",
    name: "acme-shop",
    key: "ACMESHOP",
    workspace: { uuid: "w1", name: "Acme Inc", slug: "acme" },
  };
  expect(webUrl(project)).toBeNull(); // before the first read the server is not known
  await state.loadChoices();
  expect(webUrl(state.projectOf("p1"))).toBe("https://bakers.test/acme/project/acmeshop");
  expect(webUrl({ ...project, workspace: null })).toBeNull();
  expect(webUrl({ ...project, workspace: { ...project.workspace, slug: null } })).toBeNull();
  expect(webUrl({ ...project, key: "" })).toBeNull();
});

test("nothing kept holds env_vars", async () => {
  serve();
  await state.loadChoices();
  const d = new ProjectDetails();
  await d.load("p1");
  expect(fetched().some((u) => u.includes("/bb_project/bb_project/p1"))).toBe(true);
  const kept = JSON.stringify([state.projectChoices(), d.get("p1"), env.shared]);
  expect(kept).toContain("acme-shop");
  expect(kept).not.toContain("env_vars");
  expect(kept).not.toContain("hush");
});
