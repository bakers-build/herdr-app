// bakers-ask reads a ticket's comments through JSON:API with its own api.js copy: the bearer token, no `bakers tools`,
// the comments oldest first as the tool gave them.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { log, reset } from "./stub/herdr.mjs";
import { world, unworld, res } from "./bakers-world.mjs";
import { comments } from "../mods/bakers-ask/repository.js";
import { questionOf } from "../mods/bakers-ask/parse.js";

beforeEach(reset);
afterEach(unworld);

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

test("the newest question of equal timestamps is the higher id", async () => {
  server({
    typed: [
      c("c10", "comment", T, "# Question\nnew", 10),
      c("c9", "comment", T, "# Question\nold", 9),
    ],
  });
  assert.equal(questionOf(await comments("APP-1", "comment", 5)).body, "# Question\nnew");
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
