// bakers-ask reads a ticket's comments through JSON:API with its own api.js copy: the bearer token, no `bakers tools`,
// the comments oldest first as the tool gave them.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { log, reset } from "./stub/herdr.mjs";
import { world, unworld, res } from "./bakers-world.mjs";
import { comments } from "../mods/bakers-ask/repository.js";

beforeEach(reset);
afterEach(unworld);

const c = (id, type, created, body) =>
  res("bb_comment--bb_comment", id, { bb_comment_type: type, created, body, author_name: "pg" });

test("the newest comments of a type come from JSON:API, oldest first", async () => {
  const seen = world(() => ({
    data: [
      c("c2", "comment", "2026-12-01T10:00:00+00:00", "b"),
      c("c1", "comment", "2026-12-01T09:00:00+00:00", "a"),
    ],
  }));
  assert.deepEqual(await comments("APP-1", "comment", 5), [
    { id: "c1", type: "comment", body: "a", created: "2026-12-01T09:00:00+00:00", author: "pg" },
    { id: "c2", type: "comment", body: "b", created: "2026-12-01T10:00:00+00:00", author: "pg" },
  ]);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].headers.Authorization, "Bearer tk");
  assert.ok(seen[0].url.includes("/jsonapi/bb_comment/bb_comment?"));
  assert.ok(seen[0].url.includes("filter[f0][condition][path]=ticket_id.identifier"));
  assert.ok(seen[0].url.includes("filter[f0][condition][value]=APP-1"));
  assert.ok(seen[0].url.includes("filter[f1][condition][path]=bb_comment_type"));
  assert.ok(seen[0].url.includes("filter[f1][condition][value][]=comment"));
  assert.ok(seen[0].url.includes("sort=-created") && seen[0].url.includes("page[limit]=5"));
  assert.equal(log.exec.filter(([, a]) => a[0] === "tools").length, 0);
});

test("the newest plan is one request for one comment", async () => {
  const seen = world(() => ({ data: [c("c1", "plan", "2026-12-01T09:00:00+00:00", "p")] }));
  assert.equal((await comments("APP-1", "plan", 1)).at(-1).body, "p");
  assert.ok(seen[0].url.includes("page[limit]=1") && seen[0].url.includes("value][]=plan"));
});
