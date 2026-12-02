// The Asks' writes through the shared ticket actions (by "asks"): the same payloads, order and error words as
// mods/bakers-ask/commands.js sent.
import { beforeEach, expect, test } from "bun:test";
import { cli, env, reset, tools } from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");

beforeEach(reset);

const unreadable = { code: 0, stdout: "not json", stderr: "" };

test("an Asks answer posts the comment, then sends the Question label off and unfreezes in one update", async () => {
  cli({ bakers_comment_create: { id: "c9" }, bakers_ticket_update: {} });
  await perform(["ticket.answer", "HERDRAPP-12", "Yes", "asks"]);
  expect(tools()).toEqual([
    ["bakers_comment_create", { ticket: "HERDRAPP-12", type: "comment", body: "Yes" }],
    ["bakers_ticket_update", { ticket: "HERDRAPP-12", labels_remove: ["Question"], frozen: false }],
  ]);
});

test("a refused comment sends no update", async () => {
  cli({ bakers_comment_create: new Error("no"), bakers_ticket_update: {} });
  const err: any = await perform(["ticket.answer", "HERDRAPP-12", "Yes", "asks"]).catch(
    (e: any) => e,
  );
  expect(err.message).toBe("no");
  expect(tools().map(([t]) => t)).toEqual(["bakers_comment_create"]);
});

test("unreadable output names tool_api__bakers_comment_create, then tool_api__bakers_ticket_update", async () => {
  env.exec = async () => unreadable;
  const first: any = await perform(["ticket.answer", "HERDRAPP-12", "Yes", "asks"]).catch(
    (e: any) => e,
  );
  expect(first.message).toBe(
    "bakers returned unreadable output for tool_api__bakers_comment_create",
  );
  expect(tools().map(([t]) => t)).toEqual(["bakers_comment_create"]);
  reset();
  env.exec = async (_cmd, argv) =>
    argv[1] === "bakers_comment_create"
      ? { code: 0, stdout: JSON.stringify(["Done.", "{}"]), stderr: "" }
      : unreadable;
  const second: any = await perform(["ticket.answer", "HERDRAPP-12", "Yes", "asks"]).catch(
    (e: any) => e,
  );
  expect(second.message).toBe(
    "bakers returned unreadable output for tool_api__bakers_ticket_update",
  );
  expect(tools().map(([t]) => t)).toEqual(["bakers_comment_create", "bakers_ticket_update"]);
});

test('ticket.approvePlan with "asks" sends bakers_ticket_transition { ticket, state: "working" } and names tool_api__bakers_ticket_transition on unreadable output', async () => {
  cli({ bakers_ticket_transition: {} });
  await perform(["ticket.approvePlan", "X-1", "asks"]);
  expect(tools()).toEqual([["bakers_ticket_transition", { ticket: "X-1", state: "working" }]]);
  env.exec = async () => unreadable;
  const err: any = await perform(["ticket.approvePlan", "X-1", "asks"]).catch((e: any) => e);
  expect(err.message).toBe(
    "bakers returned unreadable output for tool_api__bakers_ticket_transition",
  );
});
