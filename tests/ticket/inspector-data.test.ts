// What the inspector edits (spec d6e75db0, AC10–AC11): the detail carries assignee, reviewers,
// runner, blockers and time spent with their uuids and names; the members come from the
// project's teams (ruling R11: the web's workspace membership is not readable).
import { beforeEach, expect, test } from "bun:test";
import { backend, resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const model: any = await import("../../mods/bakers/ticket/model.js");
const repository: any = await import("../../mods/bakers/ticket/repository.js");
const commands: any = await import("../../mods/bakers/ticket/commands.js");

beforeEach(() => {
  reset();
  resetMod();
});

test("the detail carries the uuids and names of assignee, reviewers, runner and blockers, and time spent", () => {
  const d = model.toDetail({
    id: "u1",
    identifier: "SHOP-1",
    title: "T",
    state: "working",
    assignee_name: "Pat",
    assignee_user_id: { type: "user--user", id: "usr-pat", display_name: "Pat" },
    reviewers: [{ type: "user--user", id: "usr-kim", name: "kim", display_name: "Kim" }],
    conductor_id: { type: "bb_conductor--bb_conductor", id: "c1", label: "studio" },
    blocked_by: [
      {
        type: "bb_ticket--bb_ticket",
        id: "u7",
        identifier: "SHOP-7",
        title: "Cart",
        state: "plan",
      },
    ],
    time_logged: 5400,
  });
  expect(d.assigneeUser).toEqual({ uuid: "usr-pat", name: "Pat" });
  expect(d.reviewerUsers).toEqual([{ uuid: "usr-kim", name: "Kim" }]);
  expect(d.runner).toBe("c1");
  expect(d.blockedBy).toEqual([{ uuid: "u7", identifier: "SHOP-7", title: "Cart", state: "plan" }]);
  expect(d.time_logged).toBe(5400);
});

test("without them the detail says so: no assignee, none, none, nothing spent", () => {
  const d = model.toDetail({ id: "u1", identifier: "SHOP-1", title: "T", state: "working" });
  expect(d.assigneeUser).toBe(null);
  expect(d.reviewerUsers).toEqual([]);
  expect(d.blockedBy).toEqual([]);
  expect(d.time_logged).toBe(null);
});

test("the detail read includes assignee and blockers", async () => {
  backend();
  await repository.readTicket("SHOP-41");
  const urls = env.calls
    .filter((c) => c.fn === "fetch")
    .map((c: any) => decodeURIComponent(c.args[0]));
  const detail = urls.find((u) => u.includes("/bb_ticket/bb_ticket?")) ?? "";
  expect(detail).toMatch(/include=[^&]*assignee_user_id/);
  expect(detail).toMatch(/include=[^&]*blocked_by/);
});

test("listMembers: the members of the project's teams, once each, by name", async () => {
  backend({
    bakers_project_read: { uuid: "p1", teams: ["tm1", "tm2"] },
    bakers_team_members: (a: any) =>
      a.team === "tm1"
        ? {
            members: [
              { uuid: "usr-kim", name: "kim", full_name: "Kim Lee" },
              { uuid: "usr-pat", name: "pat", full_name: null },
            ],
            next_offset: null,
          }
        : { members: [{ uuid: "usr-kim", name: "kim", full_name: "Kim Lee" }], next_offset: null },
  });
  expect(await commands.listMembers("p1")).toEqual([
    { uuid: "usr-kim", name: "Kim Lee" },
    { uuid: "usr-pat", name: "pat" },
  ]);
});

test("listMembers reads every page of a team", async () => {
  backend({
    bakers_project_read: { uuid: "p1", teams: ["tm1"] },
    bakers_team_members: (a: any) =>
      (a.offset ?? 0) === 0
        ? { members: [{ uuid: "usr-a", name: "a", full_name: "A" }], next_offset: 1 }
        : { members: [{ uuid: "usr-b", name: "b", full_name: "B" }], next_offset: null },
  });
  expect((await commands.listMembers("p1")).map((m: any) => m.uuid)).toEqual(["usr-a", "usr-b"]);
});
