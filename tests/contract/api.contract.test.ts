// The mod's reads (core/api.js through the repositories) against the real bakers server,
// seeded with its e2e test world. Runs only from tests/contract/run.ts (bun run
// test:contract), which sets BAKERS_CONTRACT_*; a plain `bun test` skips it.
import { beforeAll, describe, expect, test } from "bun:test";
import { CONTRACT_SERVER } from "../server/bakers-server";
import { drushScript } from "../server/prepare";

const URL = process.env.BAKERS_CONTRACT_URL ?? "";
const KEY = process.env.BAKERS_CONTRACT_KEY ?? "";
const PROJECT = process.env.BAKERS_CONTRACT_PROJECT ?? "";
const TICKET = process.env.BAKERS_CONTRACT_TICKET ?? "";
/** An open ticket whose only run is expired and not closed. */
const EXPIRED = process.env.BAKERS_CONTRACT_EXPIRED ?? "";

// The harness replaces the global fetch with a stub; keep the real one for the server.
const realFetch = globalThis.fetch;
const { env } = await import("../harness");
const list: any = await import("../../mods/bakers/core/changes.js");
const api: any = await import("../../mods/bakers/core/api.js");
const tickets: any = await import("../../mods/bakers/ticket/repository.js");
const commands: any = await import("../../mods/bakers/ticket/commands.js");
const runLogs: any = await import("../../mods/bakers/run/repository.js");
const projects: any = await import("../../mods/bakers/project/repository.js");
const runners: any = await import("../../mods/bakers/runner/repository.js");
const machines: any = await import("../../mods/bakers/machine/repository.js");
const { sameRow }: any = await import("../../mods/bakers/ticket/changes.js");
const threads: any = await import("../../mods/bakers/thread/repository.js");
const { PERIODS }: any = await import("../../mods/bakers/project/presenter/overview.js");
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

/** What `bakers tools <tool> --data <json>` does: a session at the server's MCP endpoint and one call. */
async function tool(name: string, json: string) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${(await token()).token}`,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  const post = async (method: string, params: any) => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    const r = await realFetch(`${URL}/mcp`, { method: "POST", headers, body });
    headers["Mcp-Session-Id"] ??= r.headers.get("Mcp-Session-Id") ?? "";
    return (await r.json()) as any;
  };
  const clientInfo = { name: "contract", version: "1" };
  await post("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo });
  const params = { name: `tool_api__${name}`, arguments: JSON.parse(json) };
  const { result, error } = await post("tools/call", params);
  if (error || result.isError)
    return { code: 4, stdout: "", stderr: JSON.stringify({ error: error ?? result.content[0] }) };
  return { code: 0, stdout: JSON.stringify(result.structuredContent), stderr: "" };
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
      if (argv[0] === "tools") return tool(argv[1], argv[3]);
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

  test("a ticket names what blocks it, and the one that blocks is found to do so", async () => {
    const mine = await tickets.readTicket(TICKET);
    const other = (await tickets.listOpen()).find(
      (t: any) => t.project === mine.project && t.id !== TICKET,
    );
    expect(other).toBeDefined();
    const named = async () => ({
      blockedBy: (await tickets.readTicket(TICKET)).blockedBy,
      blocks: await tickets.readBlocks(other.id),
    });
    const before = await named();
    const shown = ({ id, identifier, title, state }: any) => ({
      uuid: id,
      identifier,
      title,
      state,
    });
    await commands.setFields(mine.identifier, { blocked_by_add: [other.identifier] });
    try {
      const { blockedBy, blocks } = await named();
      expect(blockedBy).toContainEqual(shown(other));
      expect(blocks).toContainEqual(shown(mine));
      expect(blocks).toHaveLength(before.blocks.length + 1);
    } finally {
      await commands.setFields(mine.identifier, { blocked_by_remove: [other.identifier] });
    }
    expect(await named()).toEqual(before);
  });

  test("an estimate is written in seconds, and 0 takes it away", async () => {
    const { identifier, time_estimate } = await tickets.readTicket(TICKET);
    const now = async () => (await tickets.readTicket(TICKET)).time_estimate || null;
    await commands.setFields(identifier, { time_estimate: 23400 });
    expect(await now()).toBe(23400);
    await commands.setFields(identifier, { time_estimate: 0 });
    expect(await now()).toBe(null);
    await commands.setFields(identifier, { time_estimate: time_estimate ?? 0 });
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

  const ACTIVE = ["claimed", "running"];
  const byUuid = (a: any, b: any) => String(a.uuid ?? a.id).localeCompare(String(b.uuid ?? b.id));

  test("the sparse list keeps what the list reads, and listRuns equals the active ones of include=runs", async () => {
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
        .filter((r: any) => ACTIVE.includes(r.state))
        .map((r: any) => ({
          uuid: r.id,
          state: r.state,
          agent: r.agent ?? r.harness ?? null,
          number: r.drupal_internal__id,
          step: r.state_at_start ?? null,
          started_at: r.started_at ?? null,
          ended_at: r.closed_date ?? null,
          closed: Boolean(r.closed),
          owner: r.conductor_id?.owner_user_id?.id ?? null,
          executor: null, // the list does not read it, nor the next two and the machine
          folder: null,
          runtime: null,
          runner: r.conductor_id?.id ?? null,
          machine: null,
          error_bytes: null,
        }))
        .sort(byUuid);
      if (expected.length) withRuns++;
      expect([...(runs.get(t.id) ?? [])].sort(byUuid)).toEqual(expected);
    }
    // The seeded world may hold no runs at all; then only the empty equivalence is proven.
    process.stdout.write(`contract: ${withRuns} of ${some.length} listed tickets have runs\n`);
  });

  test("readTicket gives a ticket the active runs listRuns gives it, owners included", async () => {
    const facts = (runs: any[]) =>
      runs
        .filter((r) => ACTIVE.includes(r.state))
        .map(({ uuid, state, closed, owner }: any) => ({ uuid, state, closed, owner }))
        .sort(byUuid);
    const listed: Map<string, any[]> = await tickets.listRuns();
    const owned = (runs: any[]) => runs.some((r) => r.owner);
    // Tickets with an owned run first: without one among the compared, no owner is compared.
    const compared = [...listed]
      .sort(([, a], [, b]) => Number(owned(b)) - Number(owned(a)))
      .slice(0, 10);
    expect(compared.some(([, runs]) => owned(runs))).toBe(true);
    for (const [ticket, runs] of compared)
      expect(facts((await tickets.readTicket(ticket)).runs)).toEqual(facts(runs));
  });

  test("an expired run that is not closed comes with the ticket's own read, not with the list", async () => {
    const { runs } = await tickets.readTicket(EXPIRED);
    expect(runs).toMatchObject([{ state: "expired", closed: false }]);
    expect((await tickets.listRuns()).has(EXPIRED)).toBe(false);
    const { tickets: rows, ended } = await tickets.changedTickets({ tickets: 0, runs: 0 });
    const { uuid, state, closed, ended_at, error_bytes } = runs[0];
    expect(error_bytes).toBe(0);
    expect(ended.get(EXPIRED)).toEqual([{ uuid, state, closed, ended_at, error_bytes }]);
    expect(rows.find((t: any) => t.id === EXPIRED).runs).toEqual([]);
  });

  test("a failed run's error log: its size comes with the ticket and a round, its text on its own route", async () => {
    const failed = (what: string, ago: number) =>
      drushScript(CONTRACT_SERVER.name, "failed.php", `${TICKET} ${what} ${ago}`, "a failed run");
    const [without, long] = [failed("none", 2), failed("line", 1)];
    const { runs } = await tickets.readTicket(TICKET);
    const size = (its: any[], id: string) => its.find((r) => r.uuid === id)?.error_bytes;
    expect([size(runs, without), size(runs, long)]).toEqual([0, 100_000]);
    const { ended } = await tickets.changedTickets({ tickets: 0, runs: 0 });
    expect([size(ended.get(TICKET), without), size(ended.get(TICKET), long)]).toEqual([0, 100_000]);
    expect(await runLogs.errorLog(without)).toBe("");
    expect(await runLogs.errorLog(long)).toBe("0123456789".repeat(10_000));
    // what the mod takes for an expired token, for which it asks the CLI for a new one
    const r = await realFetch(`${URL}/_bakers-api/run/${long}/log/error_log`, {
      headers: { Authorization: "Bearer expired" },
    });
    expect(r.status).toBe(401);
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

  test("a ticket's runs tell their number, step and end", async () => {
    const rows = await api.search("bb_run", "ticket", {
      filter: [["ticket_id.project_id.id", "=", PROJECT]],
      fields: {
        "bb_run--ticket": ["drupal_internal__id", "state_at_start", "closed_date", "ticket_id"],
      },
      include: ["ticket_id"],
      limit: 50,
      all: true,
    });
    expect(rows.length).toBeGreaterThan(0);
    // The seeded runs began in no step and have not ended: the fields are there, empty.
    for (const r of rows) {
      expect(Number(r.drupal_internal__id)).toBeGreaterThan(0);
      for (const field of ["state_at_start", "closed_date"]) expect(field in r).toBe(true);
    }
    // the ticket's own read brings the same, as the tab Run takes it
    const one = rows[0];
    const { runs } = await tickets.readTicket(one.ticket_id.identifier);
    expect(runs.find((r: any) => r.uuid === one.id)).toMatchObject({
      number: Number(one.drupal_internal__id),
      step: one.state_at_start,
      ended_at: one.closed_date,
    });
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
      assigned.map((t: any) => ({ id: t.identifier, assignee: t.assignee_name })),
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

  test("readFigures: a project's figures in every period, null without a value", async () => {
    for (const period of Object.keys(PERIODS)) {
      const figures = await projects.readFigures(PROJECT, period);
      expect(Object.keys(figures)).toEqual([
        "created",
        "closed",
        "runsPerTicket",
        "rating",
        "scale",
      ]);
      expect(figures.created).toBeNumber();
      expect(figures.closed).toBeNumber();
      for (const v of [figures.runsPerTicket, figures.rating])
        expect(v === null || typeof v === "number").toBe(true);
      expect(figures.scale).toBe("of 5");
    }
  });

  test("listEpics: an epic with its children, a cancelled one counted as done", async () => {
    const create = async (fields: any) => {
      const before = new Set((await tickets.listOpen()).map((t: any) => t.id));
      const all = { project: PROJECT, workflow: "bb_work", ...fields };
      expect(await tool("bakers_ticket_create", JSON.stringify(all))).toMatchObject({ code: 0 });
      return (await tickets.listOpen()).find((t: any) => !before.has(t.id));
    };
    const epic = await create({ title: "An epic", type: "epic" });
    const made = [epic];
    try {
      const read = async () =>
        (await projects.listEpics(PROJECT)).find((e: any) => e.uuid === epic.id);
      const named = { uuid: epic.id, id: epic.identifier, title: "An epic" };
      expect(await read()).toEqual({ ...named, done: 0, total: 0, open: [] });
      const parent = epic.identifier;
      const [one, two] = [
        await create({ title: "One", type: "chore", parent }),
        await create({ title: "Two", type: "chore", parent }),
      ];
      made.push(one, two);
      const cancel = { ticket: two.identifier, state: "cancelled" };
      expect(await tool("bakers_ticket_transition", JSON.stringify(cancel))).toMatchObject({
        code: 0,
      });
      expect(await read()).toEqual({ ...named, done: 1, total: 2, open: [one.id] });
    } finally {
      for (const t of made.reverse())
        drushScript(CONTRACT_SERVER.name, "delete.php", t.id, "delete");
    }
  });

  test("listThreads: the seeded thread with its runner, owner and run", async () => {
    const t = (await threads.listThreads(PROJECT)).find((t: any) => t.title === "Contract thread");
    expect(t).toMatchObject({
      state: "running",
      owner: { uuid: await api.me() },
      run: { state: "running", executor: "herdr-core", runtime: "host" },
      kept: null,
    });
    expect(t.run.uuid).toBeString();
    expect(t.run.number).toBeNumber();
    expect(t.created).toBeString();
    expect(t.run.uuid).toBeString();
    expect(t.run.closed).toBe(false);
    const runner = (await runners.listRunners()).find((r: any) => r.uuid === t.runner);
    expect(runner).toMatchObject({ executor: "herdr-core", label: t.runnerLabel });
  });

  test("listThreads: whether an ended thread's run is closed", async () => {
    const all = await threads.listThreads(PROJECT);
    const closed = (title: string) => all.find((t: any) => t.title === title)?.run.closed;
    expect([closed("Resolved thread"), closed("Open run thread")]).toEqual([true, false]);
  });

  test("listLabels: only the workspace's agent and runtime labels", async () => {
    const workspace = asProject(await projects.readProject(PROJECT)).workspace?.uuid;
    const labels = await threads.listLabels(workspace);
    expect(labels).toContain("agent:contract");
    for (const l of labels) expect(l).toMatch(/^(agent|runtime):/);
  });

  // HERDRAPP-71: what a round of changes asks. Far in the future nothing changed yet.
  const NEVER = 4_000_000_000;

  test("every type is filtered by its change time", async () => {
    const types: [string, string][] = [
      ["bb_ticket", "bb_ticket"],
      ["bb_run", "ticket"],
      ["bb_run", "thread"],
      ["bb_thread", "bb_thread"],
      ["bb_comment", "bb_comment"],
    ];
    const count = async ([type, bundle]: [string, string], since: number | string) =>
      (await api.search(type, bundle, { filter: [["changed", ">=", since]], limit: 5 })).length;
    for (const type of types) {
      expect([type, (await count(type, 0)) > 0]).toEqual([type, true]);
      expect([type, await count(type, NEVER)]).toEqual([type, 0]);
    }
  });

  test("an ISO time finds nothing, which is why seconds are sent", async () => {
    const filter = [["changed", ">=", "2000-01-01T00:00:00+00:00"]];
    expect(await api.search("bb_ticket", "bb_ticket", { filter, limit: 5 })).toEqual([]);
  });

  test("newestChange is the newest row's time", async () => {
    const newest = await tickets.newestChange();
    const rows = await api.search("bb_ticket", "bb_ticket", { limit: 50, all: true });
    const seconds = rows.map((t: any) => Math.floor(Date.parse(t.changed) / 1000));
    expect(newest.tickets).toBe(Math.max(...seconds));
    expect(newest.runs).toBeGreaterThan(0);
    const its = await threads.newestChange(PROJECT);
    expect(its.threads).toBeGreaterThan(0);
    expect(its.runs).toBeGreaterThan(0);
  });

  test("changedTickets since 0 gives the rows and runs a full read gives", async () => {
    const [open, runs] = await Promise.all([tickets.listOpen(), tickets.listRuns()]);
    const all = await tickets.changedTickets({ tickets: 0, runs: 0 });
    const byId = new Map(all.tickets.map((t: any) => [t.id, t]));
    expect(open.length).toBeGreaterThan(0);
    const order = (t: any) => ({
      ...t,
      labels: [...t.labels].sort(),
      blockers: [...t.blockers].sort(),
      runs: [...t.runs].sort((a: any, b: any) => (a.uuid < b.uuid ? -1 : 1)),
    });
    for (const t of open)
      expect(order(byId.get(t.id))).toEqual(order({ ...t, runs: runs.get(t.id) ?? [] }));
    expect(all.newest).toEqual(await tickets.newestChange());
    const none = { tickets: NEVER, runs: NEVER };
    expect(await tickets.changedTickets(none)).toEqual({
      tickets: [],
      ended: new Map(),
      newest: none,
    });
  });

  test("a ticket read on its own draws the row a round draws", async () => {
    const { tickets: rows } = await tickets.changedTickets({ tickets: 0, runs: 0 });
    const some = rows.filter((t: any) => t.runs.length).slice(0, 5);
    expect(some.length).toBeGreaterThan(0);
    for (const row of [...some, rows.find((t: any) => t.id === TICKET)])
      expect([row.identifier, sameRow(await tickets.readTicket(row.id), row)]).toEqual([
        row.identifier,
        true,
      ]);
  });

  test("changedThreads since 0 gives what listThreads gives, changedComments the ticket's", async () => {
    const all = await threads.changedThreads(PROJECT, { threads: 0, runs: 0 });
    const by = (a: any, b: any) => (a.uuid < b.uuid ? -1 : 1);
    expect(all.threads.sort(by)).toEqual((await threads.listThreads(PROJECT)).sort(by));
    const comments = await tickets.changedComments(TICKET, 0);
    const held = (await tickets.readTicket(TICKET)).comments;
    expect(comments.length).toBeGreaterThan(0);
    expect(comments.map((c: any) => c.id).sort()).toEqual(held.map((c: any) => c.id).sort());
    expect(comments.every((c: any) => c.loaded)).toBe(true);
    expect(await tickets.changedComments(TICKET, NEVER)).toEqual([]);
  });

  test("the server's list names a ticket made, changed and deleted, and only what came since", async () => {
    list._resetForTests();
    (await list.changes()).done();
    expect(await list.changes()).toMatchObject({ full: false, changed: {}, gone: {} });
    const before = new Set((await tickets.listOpen()).map((t: any) => t.id));
    const fields = { project: PROJECT, workflow: "bb_work", title: "Listed", type: "chore" };
    expect(await tool("bakers_ticket_create", JSON.stringify(fields))).toMatchObject({ code: 0 });
    const made = (await tickets.listOpen()).find((t: any) => !before.has(t.id));
    const added = await list.changes();
    expect(added.changed.tickets).toContain(made.id);
    // the names are all a round needs to read the rows
    const read = await tickets.changedTickets({ tickets: NEVER, runs: NEVER }, added.changed);
    expect(read.tickets.map((t: any) => t.id)).toContain(made.id);
    added.done();
    drushScript(CONTRACT_SERVER.name, "delete.php", made.id, "delete");
    expect((await list.changes()).gone.tickets).toEqual([made.id]);
  });

  test("changedTickets and changedThreads read the runs and threads named", async () => {
    const [[id, runs]] = [...(await tickets.listRuns())];
    const since = { tickets: NEVER, runs: NEVER };
    const named = await tickets.changedTickets(since, { runs: [runs[0].uuid] });
    expect(named.tickets.map((t: any) => t.id)).toEqual([id]);
    const [thread] = await threads.listThreads(PROJECT);
    const from = { threads: NEVER, runs: NEVER };
    const its = await threads.changedThreads(PROJECT, from, { threads: [thread.uuid] });
    expect(its.threads).toEqual([thread]);
    expect((await threads.changedThreads(PROJECT, from, {})).threads).toEqual([]);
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
