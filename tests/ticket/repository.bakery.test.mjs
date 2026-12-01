// Bakery's reads of bakers data (bk-repository, then the read cases of bakers-ask-repository): each asks JSON:API with the bearer token, never runs `bakers tools`, and hands the
// caller the shape the tool gave before (the ticket page, the palette, the Tickets list).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { log, res, unworld, useBakery, world } from "../fixtures/bakery.ts";

const ticketRepo = await import("../../mods/bakers/ticket/repository.js");
// The parse cases move with ask/model.js (Task 9); until then questionOf comes from the Asks mod.
const { questionOf } = await import("../../mods/bakers-ask/parse.js");
const repo = {
  me: ticketRepo.me,
  ticket: ticketRepo.bakeryTicket,
  comments: ticketRepo.bakeryComments,
};

useBakery();
afterEach(unworld);

const TICKET = "bb_ticket--bb_ticket";
const ticketDoc = {
  data: [
    res(
      TICKET,
      "u1",
      {
        identifier: "APP-1",
        title: "Fix the login",
        state: "working",
        url: "https://b/t/1",
        description: { value: "Long text", format: "markdown", processed: "<p>Long text</p>" },
        branch_name: "feat/login",
        assignee_name: "Ann",
      },
      {
        ticket_type: { data: { id: "ty1", type: "bb_term--type" } },
        recipe: { data: { id: "re1", type: "bb_term--recipe" } },
      },
    ),
  ],
  included: [
    res("bb_term--type", "ty1", { name: "Bug" }),
    res("bb_term--recipe", "re1", { name: "superpowers" }),
  ],
};
/** The commands the mod ran besides the token. */
const ran = () =>
  log.exec.map(([c, a]) => [c, ...a].join(" ")).filter((c) => !/ auth token$/.test(c));

test("a ticket is read from JSON:API by identifier, in the shape the ticket page and the palette use", async () => {
  const seen = world(() => ticketDoc);
  assert.deepEqual(await repo.ticket("APP-1"), {
    identifier: "APP-1",
    title: "Fix the login",
    state: "working",
    url: "https://b/t/1",
    description: "Long text",
    branch_name: "feat/login",
    type: "Bug",
    recipe: "superpowers",
    assignee: { name: "Ann" },
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].headers.Authorization, "Bearer tk");
  assert.match(seen[0].url, /^https:\/\/b\.test\/jsonapi\/bb_ticket\/bb_ticket\?/);
  assert.ok(seen[0].url.includes("filter[f0][condition][path]=identifier"));
  assert.ok(seen[0].url.includes("filter[f0][condition][value]=APP-1"));
  assert.ok(seen[0].url.includes("include=ticket_type,recipe"));
  assert.deepEqual(ran(), [], "no bakers tools process");
});

test("a ticket without type, recipe, assignee or description reads as null", async () => {
  world(() => ({
    data: [res(TICKET, "u1", { identifier: "APP-2", title: "T", state: "plan", url: "u" })],
  }));
  const t = await repo.ticket("APP-2");
  assert.deepEqual(
    [t.type, t.recipe, t.assignee, t.description, t.branch_name],
    [null, null, null, null, null],
  );
});

test("a ticket that is not there fails with the message the tool gave", async () => {
  world(() => ({ data: [] }));
  await assert.rejects(
    repo.ticket("NOPE-1"),
    /^Error: Invalid input: Ticket NOPE-1 does not exist or is not readable\.$/,
  );
});

const comment = (id, type, created, body, n = Number(id.slice(1))) =>
  res("bb_comment--bb_comment", id, {
    bb_comment_type: type,
    created,
    body,
    author_name: "pg",
    drupal_internal__id: n,
  });
const T = "2026-12-01T09:00:00+00:00";
/** A server for comments: the typed ones to an IN search, the untyped to an IS NULL one, a ticket search to `exists`. */
const server = ({ typed = [], untyped = [], exists = true }) =>
  world((u) =>
    u.includes("/bb_ticket/")
      ? { data: exists ? [res(TICKET, "u1", { identifier: "APP-1" })] : [] }
      : { data: u.includes("IS NULL") ? untyped : typed },
  );

test("comments of a ticket: the newest of each type, oldest first, as the tool gave them", async () => {
  const seen = world((u) =>
    u.includes("value][]=summary") && !u.includes("value][]=qualification")
      ? {
          data: [
            comment("c3", "summary", "2026-12-01T10:00:00+00:00", "new"),
            comment("c1", "summary", "2026-11-30T10:00:00+00:00", "old"),
          ],
        }
      : { data: [comment("c2", "qualification", "2026-11-30T12:00:00+00:00", "q")] },
  );
  assert.deepEqual(await repo.comments("APP-1", ["summary", "qualification"], 10), [
    { id: "c1", type: "summary", body: "old", created: "2026-11-30T10:00:00+00:00", author: "pg" },
    {
      id: "c2",
      type: "qualification",
      body: "q",
      created: "2026-11-30T12:00:00+00:00",
      author: "pg",
    },
    { id: "c3", type: "summary", body: "new", created: "2026-12-01T10:00:00+00:00", author: "pg" },
  ]);
  assert.equal(seen.length, 2, "one request per type, so newest counts per type");
  for (const s of seen) {
    assert.ok(s.url.includes("/jsonapi/bb_comment/bb_comment?"));
    assert.ok(s.url.includes("filter[f0][condition][path]=ticket_id.identifier"));
    assert.ok(s.url.includes("filter[f0][condition][value]=APP-1"));
    assert.ok(
      s.url.includes("sort=-created,-drupal_internal__id") && s.url.includes("page[limit]=10"),
    );
    assert.equal(s.headers.Authorization, "Bearer tk");
  }
  assert.deepEqual(ran(), []);
});

test("comments without a type read the newest of any type", async () => {
  const seen = world(() => ({ data: [comment("c1", "plan", "2026-12-01T10:00:00+00:00", "p")] }));
  assert.equal((await repo.comments("APP-1", [], 5)).length, 1);
  assert.equal(seen.length, 1);
  assert.ok(!seen[0].url.includes("path]=bb_comment_type"));
  assert.ok(seen[0].url.includes("page[limit]=5"));
});

test("an untyped comment reads as a comment", async () => {
  world(() => ({
    data: [
      res("bb_comment--bb_comment", "c1", { created: "2026-12-01T10:00:00+00:00", body: "x" }),
    ],
  }));
  const [c] = await repo.comments("APP-1", [], 1);
  assert.deepEqual([c.type, c.author], ["comment", ""]);
});

test("the comments type reads the untyped comments apart, merges them and keeps the newest N", async () => {
  const seen = server({
    typed: [
      comment("c3", "comment", "2026-12-01T11:00:00+00:00", "c"),
      comment("c1", "comment", T, "a"),
    ],
    untyped: [comment("c2", null, "2026-12-01T10:00:00+00:00", "b")],
  });
  assert.deepEqual(
    (await repo.comments("APP-1", ["comment"], 2)).map((c) => [c.body, c.type]),
    [
      ["b", "comment"],
      ["c", "comment"],
    ],
  );
  assert.equal(seen.filter((s) => s.url.includes("operator]=IS NULL")).length, 1);
});

test("a tie at the limit boundary goes to the higher id, and the list is oldest first, then by number", async () => {
  server({
    typed: [comment("c10", "summary", T, "ten", 10), comment("c9", "summary", T, "nine", 9)],
  });
  assert.deepEqual(
    (await repo.comments("APP-1", ["summary"], 2)).map((c) => c.body),
    ["nine", "ten"],
  );
  server({
    typed: [comment("c9", "comment", T, "nine", 9)],
    untyped: [comment("c10", null, T, "ten", 10)],
  });
  assert.deepEqual(
    (await repo.comments("APP-1", ["comment"], 1)).map((c) => c.body),
    ["ten"],
  );
});

test("the newest summary of equal timestamps is the higher id, as the ticket page picks it", async () => {
  server({
    typed: [comment("c10", "summary", T, "new", 10), comment("c9", "summary", T, "old", 9)],
  });
  const list = await repo.comments("APP-1", ["summary", "qualification"], 10);
  assert.equal([...list].reverse().find((c) => c.type === "summary").body, "new");
  assert.equal(questionOf(list).body, "new");
});

test("a ticket with no matching comments reads as empty, a missing one fails with the tool's message", async () => {
  server({});
  assert.deepEqual(await repo.comments("APP-1", ["summary", "qualification"], 10), []);
  server({ exists: false });
  await assert.rejects(
    repo.comments("APP-9", ["summary"], 10),
    /^Error: Invalid input: Ticket APP-9 does not exist or is not readable\.$/,
  );
  await assert.rejects(repo.comments("APP-9", [], 5), /does not exist or is not readable/);
});

test("comments are read without asking for the ticket", async () => {
  const seen = server({ typed: [comment("c1", "summary", T, "s")] });
  await repo.comments("APP-1", ["summary"], 10);
  assert.equal(seen.length, 1);
});

test("the repository hands out me(), so no other file imports api.js", () => {
  assert.equal(typeof repo.me, "function");
});

// --- bakers-ask-repository, read cases ---

{
  /** The Asks' comments(ticket, type, newest): one type. */
  const comments = (ticket, type, newest) => ticketRepo.bakeryComments(ticket, [type], newest);

  const c = (id, type, created, body, n = Number(id.slice(1))) =>
    res("bb_comment--bb_comment", id, {
      bb_comment_type: type,
      created,
      body,
      author_name: "pg",
      drupal_internal__id: n,
    });
  const T = "2026-12-01T09:00:00+00:00";
  /** A server for comments: the typed ones to an IN search, the untyped to an IS NULL one, a ticket search to `exists`. */
  const server = ({ typed = [], untyped = [], exists = true }) =>
    world((u) =>
      u.includes("/bb_ticket/")
        ? { data: exists ? [res("bb_ticket--bb_ticket", "u1", { identifier: "APP-1" })] : [] }
        : { data: u.includes("IS NULL") ? untyped : typed },
    );

  test("the newest comments of a type come from JSON:API, oldest first", async () => {
    const seen = world((u) => ({
      data: u.includes("IS NULL")
        ? []
        : [
            c("c2", "comment", "2026-12-01T10:00:00+00:00", "b"),
            c("c1", "comment", "2026-12-01T09:00:00+00:00", "a"),
          ],
    }));
    assert.deepEqual(await comments("APP-1", "comment", 5), [
      { id: "c1", type: "comment", body: "a", created: "2026-12-01T09:00:00+00:00", author: "pg" },
      { id: "c2", type: "comment", body: "b", created: "2026-12-01T10:00:00+00:00", author: "pg" },
    ]);
    assert.equal(seen.length, 2, "the typed ones, and the untyped ones apart");
    assert.equal(seen[0].headers.Authorization, "Bearer tk");
    assert.ok(seen[0].url.includes("/jsonapi/bb_comment/bb_comment?"));
    assert.ok(seen[0].url.includes("filter[f0][condition][path]=ticket_id.identifier"));
    assert.ok(seen[0].url.includes("filter[f0][condition][value]=APP-1"));
    assert.ok(seen[0].url.includes("filter[f1][condition][path]=bb_comment_type"));
    assert.ok(seen[0].url.includes("filter[f1][condition][value][]=comment"));
    assert.ok(
      seen[0].url.includes("sort=-created,-drupal_internal__id") &&
        seen[0].url.includes("page[limit]=5"),
    );
    assert.equal(log.exec.filter(([, a]) => a[0] === "tools").length, 0);
  });

  test("the newest plan is one request for one comment", async () => {
    const seen = world(() => ({ data: [c("c1", "plan", "2026-12-01T09:00:00+00:00", "p")] }));
    assert.equal((await comments("APP-1", "plan", 1)).at(-1).body, "p");
    assert.ok(seen[0].url.includes("page[limit]=1") && seen[0].url.includes("value][]=plan"));
  });

  test("a question stored without a type shows: the untyped comments are read apart and count as comments", async () => {
    const seen = server({ untyped: [c("c1", null, T, "# Question\n1. Which?")] });
    assert.deepEqual(await comments("APP-1", "comment", 5), [
      { id: "c1", type: "comment", body: "# Question\n1. Which?", created: T, author: "pg" },
    ]);
    const nulls = seen.filter((s) => s.url.includes("operator]=IS NULL"));
    assert.equal(nulls.length, 1);
    assert.ok(nulls[0].url.includes("filter[f1][condition][path]=bb_comment_type"));
    assert.ok(nulls[0].url.includes("page[limit]=5"));
  });

  test("typed and untyped comments are merged and the newest N are kept", async () => {
    server({
      typed: [c("c3", "comment", "2026-12-01T11:00:00+00:00", "c"), c("c1", "comment", T, "a")],
      untyped: [c("c2", null, "2026-12-01T10:00:00+00:00", "b")],
    });
    assert.deepEqual(
      (await comments("APP-1", "comment", 2)).map((x) => x.body),
      ["b", "c"],
    );
  });

  test("a tie at the limit boundary goes to the higher id, and the list is oldest first, then by number", async () => {
    server({ typed: [c("c10", "comment", T, "ten", 10), c("c9", "comment", T, "nine", 9)] });
    assert.deepEqual(
      (await comments("APP-1", "comment", 2)).map((x) => x.body),
      ["nine", "ten"],
    );
    // typed 9 and untyped 10 tie, one is kept: the higher id
    server({
      typed: [c("c9", "comment", T, "nine", 9)],
      untyped: [c("c10", null, T, "ten", 10)],
    });
    assert.deepEqual(
      (await comments("APP-1", "comment", 1)).map((x) => x.body),
      ["ten"],
    );
  });

  test("a ticket with no matching comments reads as empty", async () => {
    const seen = server({});
    assert.deepEqual(await comments("APP-1", "plan", 1), []);
    assert.equal(seen.length, 2, "the comment search, then the ticket");
    assert.ok(seen[1].url.includes("/jsonapi/bb_ticket/bb_ticket?"));
    assert.ok(seen[1].url.includes("filter[f0][condition][value]=APP-1"));
  });

  test("a ticket that is missing or not readable fails with the message the tool gave", async () => {
    server({ exists: false });
    await assert.rejects(
      comments("APP-9", "comment", 5),
      /^Error: Invalid input: Ticket APP-9 does not exist or is not readable\.$/,
    );
  });

  test("comments are read without asking for the ticket", async () => {
    const seen = server({ typed: [c("c1", "plan", T, "p")] });
    await comments("APP-1", "plan", 1);
    assert.equal(seen.length, 1);
  });
}
