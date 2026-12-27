// The mod's reads (core/api.js through the repositories) against the real bakers server,
// seeded with its e2e test world. Runs only from tests/contract/run.ts (bun run
// test:contract), which sets BAKERS_CONTRACT_*; a plain `bun test` skips it.
import { beforeAll, describe, expect, test } from "bun:test";

const URL = process.env.BAKERS_CONTRACT_URL ?? "";
const KEY = process.env.BAKERS_CONTRACT_KEY ?? "";
const PROJECT = process.env.BAKERS_CONTRACT_PROJECT ?? "";
const TICKET = process.env.BAKERS_CONTRACT_TICKET ?? "";

// The harness replaces the global fetch with a stub; keep the real one for the server.
const realFetch = globalThis.fetch;
const { env } = await import("../harness");
const api: any = await import("../../mods/bakers/core/api.js");
const tickets: any = await import("../../mods/bakers/ticket/repository.js");
const projects: any = await import("../../mods/bakers/project/repository.js");
const runners: any = await import("../../mods/bakers/runner/repository.js");
const machines: any = await import("../../mods/bakers/machine/repository.js");
const threads: any = await import("../../mods/bakers/thread/repository.js");
const { asDetail, asProject }: any = await import("../../mods/bakers/project/model.js");

/** What `bakers auth token` does: the key's client credentials for an access token. */
async function token() {
  const [id, secret] = [KEY.slice(0, KEY.indexOf(":")), KEY.slice(KEY.indexOf(":") + 1)];
  const r = await realFetch(`${URL}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: id,
      client_secret: secret,
    }),
  });
  if (!r.ok) throw new Error(`token: HTTP ${r.status}`);
  const t: any = await r.json();
  return { base_url: URL, token: t.access_token, token_type: "Bearer" };
}

/** What the stubbed `bakers --version` prints; null: the version cannot be read. */
let cliVersion: string | null = "0.36.0";

describe.skipIf(!URL)("contract with the bakers server", () => {
  beforeAll(() => {
    api._resetForTests();
    env.fetch = (url: string, opts?: any) => realFetch(url, opts);
    env.exec = async (_cmd: string, argv: string[]) => {
      if (argv[0] === "auth" && argv[1] === "token")
        return { code: 0, stdout: JSON.stringify(await token()), stderr: "" };
      if (argv[0] === "--version" && cliVersion)
        return { code: 0, stdout: `${cliVersion}\n`, stderr: "" };
      return { code: 1, stdout: "", stderr: `unexpected bakers ${argv.join(" ")}` };
    };
  });

  test("an unknown resource type gives the status and the resource, never the CLI hint", async () => {
    const readable = cliVersion;
    try {
      for (const version of [readable, null]) {
        cliVersion = version;
        api._resetForTests();
        const e: any = await api.search("bb_runner", "bb_runner").catch((x: any) => x);
        expect(e.code).toBe(404);
        expect(e.message).toBe("HTTP 404: bb_runner/bb_runner");
      }
    } finally {
      cliVersion = readable;
      api._resetForTests();
    }
  });

  test("a boolean filter is sent as 1/0, which the server applies", async () => {
    const open = await api.search("bb_ticket", "bb_ticket", {
      filter: [["closed", "=", false]],
      limit: 50,
    });
    const closed = await api.search("bb_ticket", "bb_ticket", {
      filter: [["closed", "=", true]],
      limit: 50,
    });
    expect(open.length).toBeGreaterThan(0);
    expect(closed.length).toBeGreaterThan(0);
    expect(open.every((t: any) => t.closed === false)).toBe(true);
    expect(closed.every((t: any) => t.closed === true)).toBe(true);
  });

  // HERDRAPP-52: Recently closed by machine and No machine
  test("an OR group finds what its two conditions find one by one", async () => {
    const machines = (await api.search("bb_machine", "bb_machine", { limit: 50 })).map(
      (m: any) => m.id,
    );
    expect(machines.length).toBeGreaterThan(0);
    const on = ["conductor_id.machine.id", "IN", machines];
    const without = ["conductor_id.id", "IS NULL"];
    const ids = async (q: any) =>
      (await api.search("bb_ticket", "bb_ticket", { ...q, sort: "id", limit: 50, all: true })).map(
        (t: any) => t.id,
      );
    const [one, two, either] = await Promise.all([
      ids({ filter: [on] }),
      ids({ filter: [without] }),
      ids({ any: [on, without] }),
    ]);
    process.stdout.write(`contract: ${one.length} on a machine, ${two.length} without a runner\n`);
    expect(two.length).toBeGreaterThan(0);
    expect(either.sort()).toEqual([...one, ...two].sort());
  });

  test("listOpen: the project's open tickets with runs and labels", async () => {
    const list = await tickets.listOpen();
    expect(list.length).toBeGreaterThan(0);
    for (const t of list) {
      expect(t.closed).toBe(false);
      expect(typeof t.identifier).toBe("string");
      expect(Array.isArray(t.labels)).toBe(true);
      expect(Array.isArray(t.runs)).toBe(true);
    }
  });

  test("listOpen keeps every label and the type the server relates to a ticket", async () => {
    const { token: bearer } = await token();
    const get = async (path: string) => {
      const r = await realFetch(`${URL}/jsonapi/${path}`, {
        headers: { Authorization: `Bearer ${bearer}`, Accept: "application/vnd.api+json" },
      });
      return { status: r.status, doc: (await r.json().catch(() => null)) as any };
    };
    const q = new URLSearchParams({
      "filter[p][condition][path]": "project_id.id",
      "filter[p][condition][value]": PROJECT,
      "filter[c][condition][path]": "closed",
      "filter[c][condition][value]": "0",
      include: "runs,labels,ticket_type",
      "page[limit]": "50",
    });
    const raw = await get(`bb_ticket/bb_ticket?${q}`);
    // The raw shape, for the record (HERDRAPP-23): omitted includes and the terms' fields.
    const included = raw.doc?.included ?? [];
    const terms = included.filter((r: any) => String(r.type).startsWith("bb_term"));
    console.log(
      "HERDRAPP-23 raw listOpen:",
      JSON.stringify({
        status: raw.status,
        meta: raw.doc?.meta ?? null,
        included: [...new Set(included.map((r: any) => r.type))],
        term: terms[0] ?? null,
        labelled: (raw.doc?.data ?? [])
          .filter((t: any) => t.relationships?.labels?.data?.length)
          .map((t: any) => ({
            identifier: t.attributes.identifier,
            labels: t.relationships.labels.data,
            ticket_type: t.relationships.ticket_type?.data ?? null,
          })),
      }),
    );
    for (const bundle of ["label", "type"]) {
      const one = await get(`bb_term/${bundle}?page[limit]=2`);
      console.log(
        `HERDRAPP-23 raw bb_term/${bundle}:`,
        JSON.stringify({ status: one.status, meta: one.doc?.meta ?? null, data: one.doc?.data }),
      );
    }

    const byId = new Map((raw.doc?.data ?? []).map((t: any) => [t.id, t]));
    const list = await tickets.listOpen();
    for (const t of list) {
      const rel = (byId.get(t.id) as any)?.relationships;
      if (!rel) continue;
      expect(t.labels).toHaveLength(rel.labels?.data?.length ?? 0);
      if (rel.ticket_type?.data) expect(typeof t.type).toBe("string");
    }
  });

  test("listCatalog: the labels and types of the project's workspace, each named by uuid", async () => {
    const workspace = asProject(await projects.readProject(PROJECT)).workspace?.uuid;
    expect(typeof workspace).toBe("string");
    const c = await tickets.listCatalog(workspace);
    expect(c.labels.length).toBeGreaterThan(0);
    expect(c.types.length).toBeGreaterThan(0);
    expect(c.labels).toEqual([...c.labels].sort());
    for (const name of [...c.labels, ...c.types]) expect(Object.values(c.names)).toContain(name);
    // every type an open ticket of the project carries is in its workspace's catalog
    for (const t of await tickets.listOpen())
      if (t.type && t.project === PROJECT) expect(c.types).toContain(t.type);
  });

  test("sort, limit and offset page through the tickets without overlap", async () => {
    const q = { sort: "-changed", limit: 2 };
    const first = await api.search("bb_ticket", "bb_ticket", { ...q, offset: 0 });
    const second = await api.search("bb_ticket", "bb_ticket", { ...q, offset: 2 });
    expect(first).toHaveLength(2);
    expect(second).toHaveLength(2);
    expect(first.map((t: any) => t.id)).not.toContain(second[0].id);
    expect(first[0].changed >= first[1].changed).toBe(true);
    const all = await api.search("bb_ticket", "bb_ticket", { limit: 20, all: true });
    expect(all.length).toBeGreaterThan(20);
  });

  test("readTicket by UUID and by identifier give the same ticket with its includes", async () => {
    const byUuid = await tickets.readTicket(TICKET);
    const byId = await tickets.readTicket(byUuid.identifier, false);
    expect(byId.id).toBe(byUuid.id);
    expect(byUuid.id).toBe(TICKET);
    expect(Array.isArray(byUuid.comments)).toBe(true);
    expect(typeof byUuid.type === "string" || byUuid.type === null).toBe(true);
  });

  test("an IN filter on identifiers finds exactly those tickets", async () => {
    const some = await api.search("bb_ticket", "bb_ticket", { limit: 2 });
    const ids = some.map((t: any) => t.identifier);
    const found = await api.search("bb_ticket", "bb_ticket", {
      filter: [["identifier", "IN", ids]],
    });
    expect(found.map((t: any) => t.identifier).sort()).toEqual([...ids].sort());
  });

  test("ticket search, plan comments and runners read without error", async () => {
    const detail = await tickets.readTicket(TICKET);
    const hits = await tickets.searchTickets(detail.identifier.slice(0, 3), [PROJECT]);
    expect(Array.isArray(hits)).toBe(true);
    const runners = await tickets.listRunners(PROJECT);
    expect(Array.isArray(runners)).toBe(true);
  });

  const byUuid = (a: any, b: any) => String(a.uuid ?? a.id).localeCompare(String(b.uuid ?? b.id));

  test("the sparse list keeps what the list reads, and listRuns equals include=runs", async () => {
    const list = await tickets.listOpen();
    expect(list.length).toBeGreaterThan(0);
    for (const t of list) {
      expect(typeof t.id).toBe("string");
      expect(typeof t.identifier).toBe("string");
      expect(typeof t.title).toBe("string");
      // every readable project's tickets: a ticket of another project may have no state yet
      expect(t.state === null || typeof t.state === "string").toBe(true);
      expect(t.closed).toBe(false);
      expect(typeof t.project).toBe("string");
      expect(typeof t.frozen).toBe("boolean");
      expect("changed" in t && "assignee" in t && "type" in t).toBe(true);
    }
    const some = list.slice(0, 25);
    const runs: Map<string, any[]> = await tickets.listRuns();
    const full = await api.search("bb_ticket", "bb_ticket", {
      filter: [["identifier", "IN", some.map((t: any) => t.identifier)]],
      include: ["runs", "runs.conductor_id"],
      limit: 50,
    });
    expect(full).toHaveLength(some.length);
    let withRuns = 0;
    for (const t of full) {
      const expected = (t.runs ?? [])
        .filter((r: any) => r.state)
        .map((r: any) => ({
          uuid: r.id,
          state: r.state,
          agent: r.agent ?? r.harness ?? null,
          started_at: r.started_at ?? null,
          closed: Boolean(r.closed),
          owner: r.conductor_id?.owner_user_id?.id ?? null,
          runner: r.conductor_id?.id ?? null,
          executor: null, // the list does not read it
        }))
        .sort(byUuid);
      if (expected.length) withRuns++;
      expect([...(runs.get(t.id) ?? [])].sort(byUuid)).toEqual(expected);
    }
    // The seeded world may hold no runs at all; then only the empty equivalence is proven.
    process.stdout.write(`contract: ${withRuns} of ${some.length} listed tickets have runs\n`);
  });

  test("the bb_run/ticket search by project, closed and identifier with a fieldset is accepted", async () => {
    const list = await tickets.listOpen();
    const ids = list.slice(0, 5).map((t: any) => t.identifier);
    const rows = await api.search("bb_run", "ticket", {
      filter: [
        ["ticket_id.project_id.id", "=", PROJECT],
        ["ticket_id.closed", "=", false],
        ["ticket_id.identifier", "IN", ids],
      ],
      fields: {
        "bb_run--ticket": [
          "state",
          "agent",
          "harness",
          "started_at",
          "closed",
          "ticket_id",
          "conductor_id",
        ],
        "bb_conductor--bb_conductor": ["owner_user_id"],
      },
      include: ["conductor_id"],
      limit: 50,
      all: true,
    });
    expect(Array.isArray(rows)).toBe(true);
    const wanted = new Set(list.slice(0, 5).map((t: any) => t.id));
    for (const r of rows) expect(wanted.has(r.ticket_id?.id)).toBe(true);
  });

  test("readTicket reads the comments apart and equal to include=comments", async () => {
    // The core requirement needs a ticket with older folded comments (two or more of one type
    // among plan, spec, summary): take the project's ticket with the most of them. Nothing in
    // this suite writes, so the seeded world must hold one; without it this fails, not passes.
    const FOLDED = ["plan", "spec", "summary"];
    const all = await api.search("bb_comment", "bb_comment", {
      filter: [["ticket_id.project_id.id", "=", PROJECT]],
      fields: { "bb_comment--bb_comment": ["bb_comment_type", "created", "ticket_id"] },
      limit: 50,
      all: true,
    });
    const perType = new Map<string, number>();
    for (const c of all) {
      if (!c.created || !c.ticket_id?.id || !FOLDED.includes(c.bb_comment_type)) continue;
      const k = `${c.ticket_id.id}|${c.bb_comment_type}`;
      perType.set(k, (perType.get(k) ?? 0) + 1);
    }
    const older = new Map<string, number>();
    for (const [k, n] of perType)
      older.set(k.split("|")[0], (older.get(k.split("|")[0]) ?? 0) + n - 1);
    const [best, olderCount] = [...older.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    if (!best || olderCount < 1)
      throw new Error(
        "the seeded world has no ticket with two or more plan, spec or summary comments of one " +
          "type, so the folded older comments (loaded: false, commentBody) cannot be proven; " +
          "seed one (scripts/e2e/seed-test-world.sh of the server) or write it in tests/contract/run.ts",
      );
    process.stdout.write(`contract: ${olderCount} older folded comments on one ticket\n`);

    const full = await api.read("bb_ticket", "bb_ticket", best, ["comments"]);
    const part = await tickets.readTicket(full.identifier);
    const expected = (full.comments ?? []).filter((c: any) => c.created);
    expect(part.comments.map((c: any) => c.id).sort()).toEqual(
      expected.map((c: any) => c.id).sort(),
    );
    const sorted = part.comments.map((c: any) => String(c.created));
    expect(sorted).toEqual([...sorted].sort());
    const raw = new Map<string, any>(expected.map((c: any) => [c.id, c]));
    let unloaded = 0;
    for (const c of part.comments) {
      const r = raw.get(c.id);
      expect(c.type).toBe(r.bb_comment_type ?? "comment");
      expect(c.created).toBe(r.created);
      expect(c.author).toBe(r.author_name ?? "");
      if (c.loaded) expect(c.body).toBe(r.body ?? "");
      else {
        unloaded++;
        expect(c.body).toBe("");
        expect(FOLDED).toContain(c.type);
        expect(await tickets.commentBody(c.id)).toBe(r.body ?? "");
      }
    }
    expect(unloaded).toBe(olderCount);
    expect(unloaded).toBeGreaterThan(0);
    // Per folded type exactly the newest is loaded, the older ones are not.
    for (const type of FOLDED) {
      const ofType = part.comments.filter((c: any) => c.type === type);
      if (!ofType.length) continue;
      expect(ofType.filter((c: any) => c.loaded).length).toBe(1);
      expect(ofType.at(-1).loaded).toBe(true);
      for (const c of ofType.slice(0, -1)) expect(c.loaded).toBe(false);
    }
    for (const c of part.comments.filter((c: any) => !FOLDED.includes(c.type)))
      expect(c.loaded).toBe(true);
  });

  test("planComments with its fieldset returns created and the ticket relation", async () => {
    const plans: Map<string, any[]> = await tickets.planComments();
    expect(plans instanceof Map).toBe(true);
    const direct = await api.search("bb_comment", "bb_comment", {
      filter: [
        ["bb_comment_type", "=", "plan"],
        ["ticket_id.closed", "=", false],
      ],
      limit: 50,
      all: true,
    });
    expect([...plans.values()].flat()).toHaveLength(
      direct.filter((c: any) => c.ticket_id?.id).length,
    );
    for (const [ticket, list] of plans) {
      expect(ticket).toMatch(/^[0-9a-f-]{36}$/);
      for (const c of list) {
        expect(c.type).toBe("plan");
        expect(typeof c.created).toBe("string");
      }
    }
  });

  test("activity by the ticket's identifier equals the search by its uuid", async () => {
    const detail = await tickets.readTicket(TICKET);
    const activity = await tickets.listActivity(detail.identifier);
    const direct = await api.search("bb_activity", "bb_activity", {
      filter: [["ticket_id.id", "=", TICKET]],
      include: ["actor"],
      sort: "-created",
      limit: 20,
    });
    const key = (a: any) => `${a.created}|${a.kind}`;
    expect(activity.map(key).sort()).toEqual(direct.map(key).sort());
    process.stdout.write(`contract: the fixture ticket has ${direct.length} activity rows\n`);
    const created = activity.map((a: any) => String(a.created));
    expect(created).toEqual([...created].sort().reverse());
  });

  test("me names the signed-in user, whom currentUser reads", async () => {
    const uuid = await api.me();
    expect(typeof uuid).toBe("string");
    const user = await tickets.currentUser();
    expect(user?.uuid).toBe(uuid);
    expect(typeof user?.name).toBe("string");
    // Mine matches the list's assignee_name against the user's names: the seeded world assigns
    // tickets to the contract user (fixture-agent), found by the assignee reference.
    const account = await api.read("user", "user", uuid);
    expect(user.names).toContain(account.name);
    const assigned = await api.search("bb_ticket", "bb_ticket", {
      filter: [["assignee_user_id.id", "=", uuid]],
      limit: 50,
    });
    expect(assigned.length).toBeGreaterThan(0);
    for (const t of assigned) expect(user.names).toContain(t.assignee_name);
    const { applyFilter, DEFAULT_FILTER } = await import("../../mods/bakers/ticket/filter.js");
    const mine = applyFilter(
      assigned.map((t: any) => ({ id: t.identifier, assignee: t.assignee_name, why: null })),
      { ...DEFAULT_FILTER, mine: true },
      { user },
    );
    expect(mine).toHaveLength(assigned.length);
  });

  test("projects: the list and one project", async () => {
    const list = await projects.listProjects();
    expect(list.map((p: any) => p.id)).toContain(PROJECT);
    expect((await projects.readProject(PROJECT)).id).toBe(PROJECT);
  });

  test("listProjects: each project carries its workspace uuid and name", async () => {
    const list = (await projects.listProjects()).map(asProject);
    expect(list.length).toBeGreaterThan(0);
    for (const p of list) {
      expect(p.workspace).not.toBeNull();
      expect(p.workspace.uuid).toBeString();
      expect(p.workspace.uuid).not.toBe("");
      expect(p.workspace.name).toBeString();
      expect(p.workspace.name).not.toBe("");
    }
  });

  test("listLogins: the workspaces' login servers are readable", async () => {
    const logins = await machines.listLogins();
    expect(Array.isArray(logins)).toBe(true);
    for (const l of logins) expect(l.login).toMatch(/^https?:\/\//);
    // Whether the server serves the field at all, for the record.
    const [one] = await api.search("bb_workspace", "bb_workspace", { limit: 1 });
    console.log("contract: bb_workspace fields:", JSON.stringify(one ? Object.keys(one) : null));
  });

  test("listProjects: each project carries its key and its workspace's slug", async () => {
    const list = (await projects.listProjects()).map(asProject);
    expect(list.length).toBeGreaterThan(0);
    for (const p of list) {
      expect(p.key).toMatch(/^[A-Z][A-Z0-9]{1,9}$/);
      expect(p.workspace?.slug).toBeString();
      expect(projects.webUrl(p)).toBe(`${URL}/${p.workspace.slug}/project/${p.key.toLowerCase()}`);
    }
  });

  test("a project's description, repository and environments, for every listed project", async () => {
    const list = (await projects.listProjects()).map(asProject);
    for (const { uuid } of list) {
      const p = asDetail(await projects.readProject(uuid));
      expect(p.description === null || typeof p.description === "string").toBe(true);
      if (p.repository !== null) {
        expect(p.repository.url).toBeString();
        expect(p.repository.branch).toBeString();
      }
      if (p.key === "GLE2E") expect(p.description).toBeString();
      for (const e of await projects.listEnvironments(uuid)) {
        expect(e.uuid).toBeString();
        expect(e.name).toBeString();
        for (const v of [e.tier, e.branch, e.url])
          expect(v === null || typeof v === "string").toBe(true);
      }
    }
  });

  test("listThreads: the seeded thread with its runner, owner and run", async () => {
    const t = (await threads.listThreads(PROJECT)).find((t: any) => t.title === "Contract thread");
    expect(t).toMatchObject({
      state: "running",
      owner: { uuid: await api.me() },
      run: { state: "running", executor: "herdr-core", runtime: "host" },
    });
    expect(t.created).toBeString();
    const runner = (await runners.listRunners()).find((r: any) => r.uuid === t.runner);
    expect(runner).toMatchObject({ executor: "herdr-core", label: t.runnerLabel });
  });

  test("listLabels: only the workspace's agent and runtime labels", async () => {
    const workspace = asProject(await projects.readProject(PROJECT)).workspace?.uuid;
    const labels = await threads.listLabels(workspace);
    expect(labels).toContain("agent:contract");
    for (const l of labels) expect(l).toMatch(/^(agent|runtime):/);
  });

  test("listRunners and listMachines: the server takes both reads, includes and filters", async () => {
    const found = await runners.listRunners();
    for (const r of found) {
      expect(r.uuid).toBeString();
      expect(r.label).toBeString();
      expect(typeof r.online).toBe("boolean");
      expect(Array.isArray(await runners.activeRuns(r.uuid))).toBe(true);
    }
    const all = await machines.listMachines();
    for (const m of all) {
      expect(m.uuid).toBeString();
      expect(m.name).toBeString();
    }
    // The field names the server serves, for the record: names only, no values.
    for (const type of ["bb_conductor", "bb_machine"]) {
      const [one] = await api.search(type, type, { limit: 1 });
      console.log(`HERDRAPP-53 ${type} fields:`, JSON.stringify(one ? Object.keys(one) : null));
    }
  });
});
