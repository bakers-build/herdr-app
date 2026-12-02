// The bakers JSON:API reader: how a document becomes entities, which request goes out, and what happens on a 401,
// an offline bakers or an older CLI without `auth token`.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset, useBakery } from "../fixtures/bakery.ts";

const { normalize } = await import("../../mods/bakers/core/jsonapi.js");
const api = await import("../../mods/bakers/core/api.js");
const { BakersError, call, run } = await import("../../mods/bakers/core/cli.js");

useBakery();

const realFetch = globalThis.fetch;
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const cmds = () => log.exec.map(([c, a]) => [c, ...a].join(" "));
/** @type {{ url: string, headers: any }[]} */
let fetched;
let tokens;
beforeEach(() => {
  reset();
  api._resetForTests();
  fetched = [];
  tokens = 0;
  // `bakers auth token` hands out t1, t2, ... so a refresh is visible
  fake.exec = (_cmd, args) => {
    if (args[0] === "auth")
      return ok(JSON.stringify({ base_url: "https://b.test/", token: `t${++tokens}` }));
    return { code: 1, stdout: "", stderr: "unexpected" };
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  api._resetForTests(); // the token a test got stays out of the next file's tests
});
const respond = (...rs) => {
  globalThis.fetch = async (url, init) => {
    fetched.push({ url: String(url), headers: init.headers });
    const r = rs.shift();
    if (r instanceof Error) throw r;
    return r;
  };
};
const json = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
});
const decoded = (u) => decodeURIComponent(u.replace(/\+/g, " "));

// --- jsonapi.normalize ---

test("normalize turns attributes into fields and a text field into its value", () => {
  const { data, next } = normalize({
    data: {
      id: "1",
      type: "node--ticket",
      attributes: {
        title: "T",
        body: { value: "B", format: "md", processed: "<p>B</p>" },
        n: 3,
      },
    },
    links: { next: { href: "x" } },
  });
  assert.deepEqual(data, {
    id: "1",
    type: "node--ticket",
    title: "T",
    body: "B",
    n: 3,
  });
  assert.equal(next, true);
});

test("normalize resolves a relationship to the included entity, else a bare reference", () => {
  const { data, next } = normalize({
    data: [
      {
        id: "1",
        type: "t",
        relationships: {
          owner: { data: { id: "u", type: "user" } },
          tags: {
            data: [
              { id: "g", type: "tag" },
              { id: "z", type: "tag" },
            ],
          },
          none: { data: null },
        },
      },
    ],
    included: [
      { id: "u", type: "user", attributes: { name: "Ann" } },
      { id: "g", type: "tag", attributes: { label: "bug" } },
    ],
  });
  assert.deepEqual(data[0].owner, { id: "u", type: "user", name: "Ann" });
  assert.deepEqual(data[0].tags, [
    { id: "g", type: "tag", label: "bug" },
    { id: "z", type: "tag" },
  ]);
  assert.equal(data[0].none, null);
  assert.equal(next, false);
});

test("normalize keeps a resource met again on its own path as a reference, not a loop", () => {
  const { data } = normalize({
    data: {
      id: "1",
      type: "t",
      relationships: { parent: { data: { id: "2", type: "t" } } },
    },
    included: [
      {
        id: "2",
        type: "t",
        relationships: { parent: { data: { id: "1", type: "t" } } },
      },
    ],
  });
  assert.deepEqual(data.parent.parent, { id: "1", type: "t" });
});

test("normalize of an empty document is no data", () => {
  assert.deepEqual(normalize(undefined), { data: null, next: false });
});

// --- api over fetch ---

test("search asks <base>/jsonapi with the bearer token and the filter, sort, include and paging as query", async () => {
  respond(
    json({
      data: [{ id: "1", type: "node--ticket", attributes: { title: "A" } }],
    }),
  );
  const rows = await api.search("node", "ticket", {
    filter: [
      ["status", "=", true],
      ["state", "IN", ["a", "b"]],
      ["field_x", "IS NULL"],
    ],
    sort: "-changed",
    include: ["owner", "run"],
    fields: { "node--ticket": ["title", "state"] },
    limit: 20,
  });
  assert.deepEqual(rows, [{ id: "1", type: "node--ticket", title: "A" }]);
  assert.equal(fetched[0].headers.Authorization, "Bearer t1");
  assert.equal(fetched[0].headers.Accept, "application/vnd.api+json");
  const u = decoded(fetched[0].url);
  assert.match(u, /^https:\/\/b\.test\/jsonapi\/node\/ticket\?/);
  for (const part of [
    "filter[f0][condition][value]=1",
    "filter[f1][condition][value][]=a",
    "filter[f1][condition][value][]=b",
    "filter[f2][condition][operator]=IS NULL",
    "sort=-changed",
    "include=owner,run",
    "fields[node--ticket]=title,state",
    "page[limit]=20",
    "page[offset]=0",
  ])
    assert.ok(u.includes(part), part);
  assert.ok(!u.includes("filter[f2][condition][value]"));
  assert.deepEqual(cmds(), ["bakers auth token"]);
});

test("search with all follows the next links page by page and stops at the last one", async () => {
  respond(
    json({ data: [{ id: "1", type: "t" }], links: { next: {} } }),
    json({ data: [{ id: "2", type: "t" }], links: { next: {} } }),
    json({ data: [{ id: "3", type: "t" }] }),
  );
  const rows = await api.search("node", "ticket", { all: true, limit: 1 });
  assert.deepEqual(
    rows.map((r) => r.id),
    ["1", "2", "3"],
  );
  assert.deepEqual(
    fetched.map((f) => /page\[offset\]=(\d+)/.exec(decoded(f.url))[1]),
    ["0", "1", "2"],
  );
  assert.equal(tokens, 1);
});

test("read asks one entity by uuid with its includes", async () => {
  respond(
    json({
      data: { id: "u1", type: "node--ticket", attributes: { title: "A" } },
    }),
  );
  const t = await api.read("node", "ticket", "u1", ["owner"]);
  assert.equal(t.title, "A");
  assert.match(decoded(fetched[0].url), /\/jsonapi\/node\/ticket\/u1\?include=owner$/);
});

test("a 401 asks the CLI for a fresh token and repeats the request once", async () => {
  respond(json({}, 401), json({ data: [{ id: "1", type: "t" }] }));
  const rows = await api.search("node", "ticket");
  assert.equal(rows.length, 1);
  assert.deepEqual(
    fetched.map((f) => f.headers.Authorization),
    ["Bearer t1", "Bearer t2"],
  );
});

test("an error response is a BakersError carrying the server's detail", async () => {
  respond(json({ errors: [{ detail: "no access", title: "Forbidden" }] }, 403));
  await assert.rejects(
    api.search("node", "ticket"),
    (e) => e instanceof BakersError && e.code === 403 && e.message === "no access",
  );
  respond(json({ errors: [{ title: "Boom" }] }, 500));
  await assert.rejects(api.search("node", "ticket"), (e) => e.message === "Boom");
  respond({
    ok: false,
    status: 502,
    json: async () => {
      throw new Error("html");
    },
  });
  await assert.rejects(
    api.search("node", "ticket"),
    (e) => e.code === 502 && e.message === "HTTP 502",
  );
});

test("a failing fetch is bakers offline", async () => {
  respond(new Error("ECONNREFUSED"));
  await assert.rejects(
    api.search("node", "ticket"),
    (e) => e.offline === true && /bakers offline: ECONNREFUSED/.test(e.message),
  );
});

test("me gives the signed-in user's uuid from the index, null when the request fails", async () => {
  respond(json({ meta: { links: { me: { meta: { id: "uu" } } } } }));
  assert.equal(await api.me(), "uu");
  assert.match(fetched[0].url, /\/jsonapi$/);
  respond(new Error("down"));
  assert.equal(await api.me(), null);
});

// --- api through dropsh (a CLI without `auth token`) ---

test("an older CLI without auth token is read through bakers dropsh, one process per request", async () => {
  fake.exec = (_cmd, args) => {
    if (args[0] === "auth") return { code: 2, stdout: "", stderr: "unknown command 'auth'" };
    return ok(
      JSON.stringify({
        data: [{ id: "1", type: "t", attributes: { title: "D" } }],
      }),
    );
  };
  const rows = await api.search("node", "ticket", {
    filter: [
      ["state", "=", "open"],
      ["n", ">", 3],
      ["x", "IN", ["a", "b"]],
      ["y", "IS NULL"],
    ],
    sort: "-changed",
    include: ["owner"],
    limit: 5,
  });
  assert.equal(rows[0].title, "D");
  assert.equal(fetched.length, 0);
  assert.deepEqual(cmds().slice(1), [
    "bakers dropsh search node --bundle ticket --filter state:open --filter n:>:3 --filter x:IN:a,b --filter y:IS NULL --sort -changed --include owner --limit 5 --offset 0",
  ]);
  await api.read("node", "ticket", "u1", ["owner"]);
  await api.read("node", "ticket", "u2");
  assert.deepEqual(cmds().slice(2), [
    "bakers dropsh read node/ticket/u1 --include owner",
    "bakers dropsh read node/ticket/u2",
  ]);
  assert.equal(await api.me(), null);
});

test("any other failure of auth token is raised, not mistaken for an old CLI", async () => {
  fake.exec = () => ({ code: 1, stdout: "", stderr: "not signed in" });
  await assert.rejects(api.search("node", "ticket"), /not signed in/);
});

// --- cli ---

test("call runs bakers tools <tool> --data <json> and gives the data of the CLI's message pair", async () => {
  fake.exec = () => ok(JSON.stringify(["done", JSON.stringify({ id: 7 })]));
  assert.deepEqual(await call("ticket.update", { id: 7 }), { id: 7 });
  assert.deepEqual(cmds(), ['bakers tools ticket.update --data {"id":7}']);
  assert.equal(log.exec[0][2].timeout, 30000);
});

test("run reads a plain JSON output, a non-string array member, and null when there is only a message", async () => {
  fake.exec = () => ok(JSON.stringify({ a: 1 }));
  assert.deepEqual(await run(["x"], "x"), { a: 1 });
  fake.exec = () => ok(JSON.stringify(["msg", [1, 2]]));
  assert.deepEqual(await run(["x"], "x"), [1, 2]);
  fake.exec = () => ok(JSON.stringify(["just a message"]));
  assert.equal(await run(["x"], "x"), null);
});

test("run raises the CLI's own message, flags an unknown tool, and tells a missing CLI from an unreadable output", async () => {
  fake.exec = () => ({
    code: 4,
    stdout: "",
    stderr: JSON.stringify({
      error: { code: "x", message: "unknown tool nope\nInput schema: {}" },
    }),
  });
  await assert.rejects(
    run(["x"], "x"),
    (e) => e.unknownTool && e.code === 4 && e.message === "unknown tool nope",
  );
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  await assert.rejects(run(["x"], "x"), /bakers failed/);
  fake.exec = () => ({ code: 127, stdout: "", stderr: "" });
  await assert.rejects(run(["x"], "x"), (e) => e.offline && /not found/.test(e.message));
  fake.exec = () => {
    throw new Error("spawn");
  };
  await assert.rejects(
    run(["x"], "lbl"),
    (e) => e.offline && /bakers offline: spawn/.test(e.message),
  );
  fake.exec = () => ok("not json");
  await assert.rejects(run(["x"], "lbl"), /unreadable output for lbl/);
});

// bakers-ask-io's cli cases that core/cli.js has no case for yet: the BakersError and its 127 code, the
// message of a failure that is not an unknown tool, and a failure told on stdout.

test("a bakers CLI that cannot be started or is not installed reads as offline", async () => {
  fake.exec = () => {
    throw new Error("spawn failed");
  };
  await assert.rejects(
    run(["x"], "tool"),
    (e) => e instanceof BakersError && e.offline && /spawn failed/.test(e.message),
  );
  fake.exec = () => ({ code: 127, stdout: "", stderr: "" });
  await assert.rejects(
    run(["x"], "tool"),
    (e) => e.offline && e.code === 127 && /not found/.test(e.message),
  );
});

test("a bakers failure carries the CLI's own message, and a tool this CLI lacks is flagged", async () => {
  fake.exec = () => ({
    code: 3,
    stdout: "",
    stderr: JSON.stringify({ error: { message: "No such ticket\nInput schema: {}" } }),
  });
  await assert.rejects(
    run(["x"], "tool"),
    (e) => e.message === "No such ticket" && !e.unknownTool && e.code === 3,
  );
  fake.exec = () => ({
    code: 4,
    stdout: "",
    stderr: JSON.stringify({ error: { message: "unknown tool foo" } }),
  });
  await assert.rejects(run(["x"], "tool"), (e) => e.unknownTool);
  fake.exec = () => ({ code: 1, stdout: "plain failure\n", stderr: "" });
  await assert.rejects(run(["x"], "tool"), (e) => e.message === "plain failure");
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  await assert.rejects(run(["x"], "tool"), (e) => e.message === "bakers failed");
});
