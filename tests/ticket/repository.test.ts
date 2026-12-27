// ticket/repository over the fake JSON:API server: a refresh reads what the open lists need,
// not the project's history.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, read, resetMod } from "../fixtures/shop";
import { env, fetched, reset } from "../harness";

const repository: any = await import("../../mods/bakers/ticket/repository.js");
const { getStore, ready } = await import("../../mods/bakers/ticket/store.js");

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
  backend();
});

test("listOpen asks the server for open tickets only", async () => {
  const list = await repository.listOpen();
  expect(list.map((t: any) => t.identifier)).not.toContain("SHOP-49");
  expect(list.map((t: any) => t.identifier)).toContain("SHOP-41");
  const urls = fetched().filter((u) => u.includes("/bb_ticket/bb_ticket?"));
  expect(urls.length).toBe(1);
  expect(urls[0]).toContain(
    "filter[f0][condition][path]=closed&filter[f0][condition][operator]==&filter[f0][condition][value]=0",
  );
});

test("listOpen adds the tickets of open tabs, closed or not, by identifier", async () => {
  const list = await repository.listOpen(["SHOP-49", "SHOP-41"]);
  const ids = list.map((t: any) => t.identifier);
  expect(ids).toContain("SHOP-49");
  expect(ids.filter((id: string) => id === "SHOP-41").length).toBe(1);
  const inTabs =
    "filter[f0][condition][operator]=IN&filter[f0][condition][value][]=SHOP-49&filter[f0][condition][value][]=SHOP-41";
  expect(fetched().some((u) => u.includes(inTabs))).toBe(true);
});

test("planComments reads the plans of open tickets only", async () => {
  await repository.planComments();
  const urls = fetched().filter((u) => u.includes("/bb_comment/bb_comment?"));
  expect(urls.length).toBe(1);
  expect(urls[0]).toContain(
    "[condition][path]=ticket_id.closed&filter[f1][condition][operator]==&filter[f1][condition][value]=0",
  );
});

test("the store's refresh also reads the selected ticket, a closed one included", async () => {
  env.shared["bakers.selected"] = "SHOP-49";
  await ready();
  expect(getStore().byId("SHOP-49")?.closed).toBe(true);
});

test("the list carries each ticket's type, read with the list", async () => {
  const list = await repository.listOpen();
  expect(list.find((t: any) => t.identifier === "SHOP-41")?.type).toBe("bug");
  expect(list.find((t: any) => t.identifier === "SHOP-56")?.type).toBeNull();
  const url = fetched().find((u) => u.includes("/bb_ticket/bb_ticket?")) ?? "";
  expect(decodeURIComponent(url)).toContain("include=labels,ticket_type");
});

const TWO_PROJECTS = {
  projects: [
    { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
    { id: "p2", name: "acme-api", key: "ACMEAPI", workspace: { id: "w2", name: "beta" } },
  ],
  tickets: [
    { id: "a1", identifier: "SHOP-1", title: "One", state: "working", labels: [], project: "p1" },
    { id: "b1", identifier: "API-1", title: "Two", state: "plan", labels: [], project: "p2" },
  ],
};

const TICKET_FIELDS =
  "fields[bb_ticket--bb_ticket]=identifier,title,state,labels,frozen,frozen_at,closed,closed_date,changed,assignee_name,ticket_type,claim_machine,conductor_id,project_id,blocked_by";
const RUN_FIELDS =
  "fields[bb_run--ticket]=state,agent,harness,started_at,closed,ticket_id,conductor_id";

test("the list asks for a sparse fieldset and leaves the runs to a search of their own", async () => {
  await repository.listOpen(["SHOP-49"]);
  const urls = fetched().map((u) => decodeURIComponent(u));
  const tickets = urls.filter((u) => u.includes("/bb_ticket/bb_ticket?"));
  expect(tickets.length).toBe(2);
  for (const u of tickets) {
    expect(u).toContain(TICKET_FIELDS);
    expect(u).toContain("include=labels,ticket_type");
    expect(u).not.toMatch(/include=[^&]*runs/);
  }
});

test("listRuns searches the runs of the open tickets and of the tabs, sparse", async () => {
  await repository.listRuns(["SHOP-49"]);
  const urls = fetched()
    .map((u) => decodeURIComponent(u))
    .filter((u) => u.includes("/bb_run/ticket?"));
  expect(urls.length).toBe(2);
  for (const u of urls) {
    expect(u).toContain(RUN_FIELDS);
    expect(u).not.toContain("project_id");
    expect(u).toContain("include=conductor_id");
    expect(u).toContain("fields[bb_conductor--bb_conductor]=owner_user_id");
  }
  expect(urls[0]).toContain("[condition][path]=ticket_id.closed");
  expect(urls[1]).toContain("[condition][path]=ticket_id.identifier");
  expect(urls[1]).toContain("[operator]=IN&filter[f0][condition][value][]=SHOP-49");
});

test("listRuns skips the tab search without tabs", async () => {
  await repository.listRuns();
  const urls = fetched().filter((u) => u.includes("/bb_run/ticket?"));
  expect(urls.length).toBe(1);
});

test("listRuns maps each ticket's runs by the ticket's uuid", async () => {
  const runs = await repository.listRuns(["SHOP-41"]);
  expect(runs.get("u41")).toEqual([
    expect.objectContaining({ uuid: "r1", state: "running", agent: "claude", closed: false }),
  ]);
  expect(runs.get("u56")).toBeUndefined();
});

/** One ticket on runner c2 with one open run, on the given runner. */
const oneRun = (runner: string | null, runners: any[]) => ({
  tickets: [
    {
      id: "a1",
      identifier: "SHOP-1",
      title: "One",
      state: "working",
      labels: [],
      runner: "c2",
      runs: [
        { id: "ra", state: "running", agent: "claude", started_at: null, closed: false, runner },
      ],
    },
  ],
  runners,
});
const MINE = { id: "c1", label: "mine", owner: "u-me" };
const THEIRS = { id: "c2", label: "theirs", owner: "u-pg" };

test("listRuns gives each run the owner of its own conductor, not of the ticket's", async () => {
  backend({ jsonapi: oneRun("c1", [MINE, THEIRS]) });
  expect((await repository.listRuns()).get("a1")?.[0].owner).toBe("u-me");
  backend({ jsonapi: oneRun("c2", [MINE, THEIRS]) });
  expect((await repository.listRuns()).get("a1")?.[0].owner).toBe("u-pg");
});

test("a run whose conductor or owner cannot be read has no owner and still lists", async () => {
  const owner = async (jsonapi: any) => {
    backend({ jsonapi });
    return (await repository.listRuns()).get("a1")?.[0].owner;
  };
  const omit = ["bb_conductor--bb_conductor"];
  expect(await owner({ ...oneRun("c1", [MINE, THEIRS]), omit })).toBeNull();
  expect(await owner(oneRun(null, [MINE, THEIRS]))).toBeNull();
  expect(await owner(oneRun("c1", [{ id: "c1", label: "nobody's" }]))).toBeNull();
});

test("plan comments and the closed list ask for sparse fields too", async () => {
  await repository.planComments();
  await repository.query({ filter: [["closed", "=", true]] });
  const urls = fetched().map((u) => decodeURIComponent(u));
  expect(urls.find((u) => u.includes("/bb_comment/bb_comment?"))).toContain(
    "fields[bb_comment--bb_comment]=created,ticket_id",
  );
  const closed = urls.filter((u) => u.includes("/bb_ticket/bb_ticket?")).pop();
  expect(closed).toContain(TICKET_FIELDS);
  expect(closed).toContain("include=labels,ticket_type");
});

test("the store sees the runs of each ticket as the include gave them", async () => {
  await ready();
  const runs = (id: string) => getStore().tickets.find((t: any) => t.identifier === id)?.runs;
  expect(runs("SHOP-41")).toEqual([
    {
      uuid: "r1",
      state: "running",
      agent: "claude",
      started_at: expect.anything(),
      closed: false,
      owner: "u-me",
      runner: "c1",
      executor: null,
    },
  ]);
  expect(getStore().byId("SHOP-41")?.run?.uuid).toBe("r1");
  expect(runs("SHOP-56")).toEqual([]);
});

test("currentUser reads the signed-in user's uuid and display name", async () => {
  expect(await repository.currentUser()).toEqual({
    uuid: "u-me",
    name: "Pascal Glass",
    names: ["Pascal Glass"],
  });
});

test("currentUser keeps the display name for showing and both names for matching", async () => {
  backend({ jsonapi: { users: [{ id: "u-me", display_name: "Pascal Glass", name: "pg" }] } });
  expect(await repository.currentUser()).toEqual({
    uuid: "u-me",
    name: "Pascal Glass",
    names: ["Pascal Glass", "pg"],
  });
});

test("currentUser is null when the user cannot be read", async () => {
  backend({ jsonapi: { users: [] } });
  expect(await repository.currentUser()).toBeNull();
});

/** SHOP-56 with an older plan, a spec and an older summary besides its plan, restored afterwards. */
async function withFoldedComments(fn: () => Promise<any>) {
  const before = read.u56.comments;
  read.u56.comments = [
    {
      id: "p0",
      type: "plan",
      author: "Claude Code",
      created: "2026-01-01T10:00:00Z",
      body: "Old plan",
    },
    {
      id: "s0",
      type: "summary",
      author: "Claude Code",
      created: "2026-01-01T11:00:00Z",
      body: "Old summary",
    },
    {
      id: "s1",
      type: "summary",
      author: "Claude Code",
      created: "2026-01-02T11:00:00Z",
      body: "New summary",
    },
    {
      id: "sp",
      type: "spec",
      author: "Claude Code",
      created: "2026-01-02T12:00:00Z",
      body: "The spec",
    },
    { id: "k1", type: "comment", author: "You", created: "2026-01-03T09:00:00Z", body: "Go ahead" },
    ...before,
  ];
  try {
    return await fn();
  } finally {
    read.u56.comments = before;
  }
}

test("the detail does not include its comments and reads them with sparse fields", async () => {
  await withFoldedComments(() => repository.readTicket("SHOP-56"));
  const urls = fetched().map((u) => decodeURIComponent(u));
  const detail = urls.find((u) => u.includes("/bb_ticket/bb_ticket?")) ?? "";
  expect(detail).not.toMatch(/include=[^&]*comments/);
  const comments = urls.filter((u) => u.includes("/bb_comment/bb_comment?"));
  expect(comments.length).toBe(4);
  for (const u of comments) expect(u).toContain("fields[bb_comment--bb_comment]=");
  const untyped = comments.find((u) => u.includes("operator]=IS NULL")) ?? "";
  expect(untyped).toContain(
    "fields[bb_comment--bb_comment]=bb_comment_type,author_name,created,body",
  );
  const others = comments.find((u) => u.includes("operator]=NOT IN")) ?? "";
  expect(others).toContain(
    "fields[bb_comment--bb_comment]=bb_comment_type,author_name,created,body",
  );
  const meta =
    comments.find((u) => u.includes("operator]=IN&") && u.includes("bb_comment_type")) ?? "";
  expect(meta).toContain("fields[bb_comment--bb_comment]=bb_comment_type,author_name,created");
  expect(meta).not.toContain("created,body");
  const bodies = comments.find((u) => u.includes("path]=id")) ?? "";
  expect(bodies).toContain("fields[bb_comment--bb_comment]=body");
  expect(bodies).toContain("operator]=IN");
});

test("the detail's comments: others with body, the newest plan, spec and summary with body, older ones without", async () => {
  const d = await withFoldedComments(() => repository.readTicket("SHOP-56"));
  const by = (id: string) => d.comments.find((c: any) => c.id === id);
  expect(d.comments.map((c: any) => c.id)).toEqual(["p0", "s0", "s1", "sp", "k1", "p1"]);
  expect(by("k1")).toMatchObject({
    type: "comment",
    author: "You",
    body: "Go ahead",
    loaded: true,
  });
  expect(by("p1")).toMatchObject({
    type: "plan",
    author: "Claude Code",
    body: "## Plan\n\nShow the date.",
    loaded: true,
  });
  expect(by("s1")).toMatchObject({ body: "New summary", loaded: true });
  expect(by("sp")).toMatchObject({ body: "The spec", loaded: true });
  expect(by("p0")).toMatchObject({ type: "plan", author: "Claude Code", body: "", loaded: false });
  expect(by("s0")).toMatchObject({ type: "summary", body: "", loaded: false });
  // The newest bodies come in one request, by id.
  const urls = fetched().map((u) => decodeURIComponent(u));
  const bodies = urls.find((u) => u.includes("fields[bb_comment--bb_comment]=body")) ?? "";
  expect(bodies).toMatch(/\]\[\]=p1/);
  expect(bodies).toMatch(/\]\[\]=s1/);
  expect(bodies).toMatch(/\]\[\]=sp/);
  expect(bodies).not.toMatch(/\]\[\]=(p0|s0)/);
});

test("when summaries tie on created, the one the panel reads as newest is the one loaded", async () => {
  const before = read.u56.comments;
  read.u56.comments = [
    {
      id: "t1",
      type: "summary",
      author: "Claude Code",
      created: "2026-01-02T11:00:00Z",
      body: "First post",
    },
    {
      id: "t2",
      type: "summary",
      author: "Claude Code",
      created: "2026-01-02T11:00:00Z",
      body: "Reposted",
    },
    ...before,
  ];
  try {
    const d = await repository.readTicket("SHOP-56");
    const summaries = d.comments.filter((c: any) => c.type === "summary");
    expect(summaries.at(-1)).toMatchObject({ id: "t2", body: "Reposted", loaded: true });
    expect(summaries.find((c: any) => c.id === "t1")).toMatchObject({ loaded: false });
  } finally {
    read.u56.comments = before;
  }
});

test("a ticket without plan, spec or summary needs no request for newest bodies", async () => {
  await repository.readTicket("SHOP-41");
  const comments = fetched().filter((u) => u.includes("/bb_comment/bb_comment?"));
  expect(comments.length).toBe(3);
});

test("commentBody reads one comment's body and nothing else", async () => {
  let before = 0;
  await withFoldedComments(async () => {
    await repository.commentBody("p0"); // the first read also asks for a token
    before = fetched().length;
    expect(await repository.commentBody("p0")).toBe("Old plan");
  });
  const urls = fetched()
    .slice(before)
    .map((u) => decodeURIComponent(u));
  expect(urls.length).toBe(1);
  expect(urls[0]).toContain("fields[bb_comment--bb_comment]=body");
});

test("the searches that page through everything sort by a unique key", async () => {
  await repository.listRuns(["SHOP-49"]);
  await repository.planComments();
  await withFoldedComments(() => repository.readTicket("SHOP-56"));
  const paged = fetched()
    .map((u) => decodeURIComponent(u))
    .filter(
      (u) => /\/bb_(run\/ticket|comment\/bb_comment)\?/.test(u) && u.includes("page[limit]=50"),
    );
  // two run searches, the plan comments, the three comment searches of the detail
  expect(paged.length).toBe(6);
  for (const u of paged) expect(u).toMatch(/[?&]sort=id(&|$)/);
});

// HERDRAPP-23: the workspace catalog, read through JSON:API.
test("listCatalog reads every label and type of the project's workspace, sorted", async () => {
  const many = Array.from({ length: 60 }, (_, i) => `l${String(i).padStart(2, "0")}`);
  backend({
    jsonapi: {
      catalog: { labels: ["idea", ...many], types: ["chore"] },
      foreign: { labels: ["elsewhere"], types: ["epic"] },
    },
  });
  const c = await repository.listCatalog("w1");
  expect(c.labels).toEqual(["Question", "checkout", "idea", ...many].sort());
  expect(c.types).toEqual(["bug", "chore"]);
  const urls = fetched()
    .filter((u) => u.includes("/bb_term/label?"))
    .map(decodeURIComponent);
  expect(urls.length).toBe(2);
  expect(urls[0]).toContain("[condition][path]=workspace_id.id");
  expect(urls[0]).toContain("[condition][value]=w1");
});

test("listCatalog maps each term's uuid to its name", async () => {
  const c = await repository.listCatalog("w1");
  expect(c.names["label-checkout"]).toBe("checkout");
  expect(c.names["type-bug"]).toBe("bug");
});

test("listCatalog reads the terms of the workspace it is given, not a project's", async () => {
  backend({
    jsonapi: {
      projects: TWO_PROJECTS.projects,
      foreign: { labels: ["elsewhere"], types: ["epic"] },
    },
  });
  const c = await repository.listCatalog("w2");
  expect(c.labels).toEqual(["elsewhere"]);
  expect(c.types).toEqual(["epic"]);
  expect(fetched().some((u) => u.includes("/bb_project/"))).toBe(false);
});

test("a ticket whose terms the server leaves out of `included` gets their names from the catalog", async () => {
  backend({ jsonapi: { omit: ["bb_term--label", "bb_term--type"] } });
  const bare = await repository.listOpen();
  expect(bare.find((t: any) => t.identifier === "SHOP-41")?.labels).toEqual([]);
  await ready();
  await getStore().catalogRead;
  const row = getStore().byId("SHOP-41");
  expect(row?.labels).toEqual(["Question", "checkout"]);
  expect(row?.type).toBe("bug");
});

test("the panel's ticket gets the names of terms the server leaves out of `included`", async () => {
  backend({ jsonapi: { omit: ["bb_term--label", "bb_term--type"] } });
  await ready();
  await getStore().catalogRead;
  const detail = await getStore().ticket("SHOP-41");
  expect(detail.ticket.labels).toEqual(["Question", "checkout"]);
  expect(detail.ticket.type).toBe("bug");
});

test("a catalog read tells every copy of the mod, so the menus redraw", async () => {
  await ready();
  await getStore().catalogRead;
  expect(env.shared["bakers.catalog"]).toMatchObject({ workspace: "w1" });
});

// SQL's NOT IN never matches NULL: a comment with no type is read on its own and shows as "comment".
test("the detail keeps a comment with no type", async () => {
  const before = read.u56.comments;
  read.u56.comments = [
    { id: "n0", type: null, author: "You", created: "2026-01-03T08:00:00Z", body: "Untyped" },
    ...before,
  ];
  try {
    const d = await repository.readTicket("SHOP-56");
    expect(d.comments.find((c: any) => c.id === "n0")).toMatchObject({
      type: "comment",
      body: "Untyped",
      loaded: true,
    });
  } finally {
    read.u56.comments = before;
  }
});

// HERDRAPP-51: the list reads every readable project; the project choice filters on the client.
test("listOpen reads the open tickets of every readable project, each with its project", async () => {
  backend({ jsonapi: TWO_PROJECTS });
  const list = await repository.listOpen();
  expect(list.map((t: any) => [t.identifier, t.project])).toEqual(
    expect.arrayContaining([
      ["SHOP-1", "p1"],
      ["API-1", "p2"],
    ]),
  );
  for (const u of fetched().filter((u) => u.includes("/bb_ticket/bb_ticket?")))
    expect(decodeURIComponent(u)).not.toContain("[condition][path]=project_id.id");
});

test("listRuns and planComments carry no project condition", async () => {
  await repository.listRuns(["SHOP-49"]);
  await repository.planComments();
  const urls = fetched()
    .map((u) => decodeURIComponent(u))
    .filter((u) => /\/bb_(run\/ticket|comment\/bb_comment)\?/.test(u));
  expect(urls.length).toBe(3);
  for (const u of urls) expect(u).not.toContain("project_id");
});

test("searchTickets searches the chosen projects with IN", async () => {
  backend({ jsonapi: TWO_PROJECTS });
  const hits = await repository.searchTickets("o", ["p1", "p2"]);
  expect(hits.map((h: any) => h.identifier).sort()).toEqual(["API-1", "SHOP-1"]);
  const urls = fetched()
    .map((u) => decodeURIComponent(u))
    .filter((u) => u.includes("/bb_ticket/bb_ticket?"));
  for (const u of urls)
    expect(u).toContain(
      "[condition][path]=project_id.id&filter[f0][condition][operator]=IN&filter[f0][condition][value][]=p1&filter[f0][condition][value][]=p2",
    );
});

test("searchTickets with no project chosen searches every readable project", async () => {
  backend({ jsonapi: TWO_PROJECTS });
  const hits = await repository.searchTickets("o", []);
  expect(hits.map((h: any) => h.identifier).sort()).toEqual(["API-1", "SHOP-1"]);
  for (const u of fetched().filter((u) => u.includes("/bb_ticket/bb_ticket?")))
    expect(decodeURIComponent(u)).not.toContain("project_id");
});

// HERDRAPP-51 review N6: a ticket changed between two pages comes on both.
test("listOpen keeps a ticket once when two pages hold it", async () => {
  const serve = env.fetch;
  env.fetch = async (url: string, o?: any) => {
    const res = await serve(url, o);
    if (!url.includes("/bb_ticket/bb_ticket")) return res;
    const body = await res.json();
    return new Response(JSON.stringify({ ...body, data: [...body.data, body.data[0]] })) as any;
  };
  const ids = (await repository.listOpen()).map((t: any) => t.id);
  expect(ids.length).toBeGreaterThan(1);
  expect(new Set(ids).size).toBe(ids.length);
});

test("a ticket's detail carries each run's executor, null while unknown", async () => {
  const ticket = {
    id: "t1",
    identifier: "SHOP-1",
    title: "x",
    state: "working",
    runs: [
      { id: "r1", state: "done", closed: true },
      { id: "r2", state: "running", closed: false, executor: "orca" },
    ],
  };
  backend({ jsonapi: { tickets: [ticket] } });
  const t = await repository.readTicket("SHOP-1");
  expect(t.runs.map((r: any) => r.executor)).toEqual([null, "orca"]);
});
