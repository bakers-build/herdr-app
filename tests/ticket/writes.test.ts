// The writes of ticket/commands.js that the section form sends, and the rules it reads.
import { beforeEach, expect, test } from "bun:test";
import { cli, reset, tools } from "../harness";

const commands: any = await import("../../mods/bakers/ticket/commands.js");
const rules: any = await import("../../mods/bakers/ticket/rules.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");

beforeEach(reset);

test("publish posts through bakers_comment_create, the server's comment tool", async () => {
  cli({ bakers_comment_create: { id: "c9" } });
  await commands.publish("SHOP-41", "acceptance", "AC1 holds.");
  expect(tools()).toEqual([
    ["bakers_comment_create", { ticket: "SHOP-41", type: "acceptance", body: "AC1 holds." }],
  ]);
});

test("comment is a publish of type comment", async () => {
  cli({ bakers_comment_create: { id: "c9" } });
  await commands.comment("SHOP-41", "Hello");
  expect(tools()).toEqual([
    ["bakers_comment_create", { ticket: "SHOP-41", type: "comment", body: "Hello" }],
  ]);
});

test("describe replaces the description alone", async () => {
  cli({ bakers_ticket_update: {} });
  await commands.describe("SHOP-41", "New text");
  expect(tools()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", description: "New text" }],
  ]);
});

test("answered sends both fields in one call", async () => {
  cli({ bakers_ticket_update: {} });
  await commands.answered("SHOP-41");
  expect(tools()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", labels_remove: ["Question"], frozen: false }],
  ]);
});

test("answer: a refused comment sends no update", async () => {
  cli({ bakers_comment_create: new Error("no"), bakers_ticket_update: {} });
  const err: any = await commands.answer("SHOP-41", "Blue").catch((e: any) => e);
  expect([err.message, err.tool]).toEqual(["no", "bakers_comment_create"]);
  expect(tools().map(([t]) => t)).toEqual(["bakers_comment_create"]);
});

test("answer: a failed unfreeze after the posted comment rejects with the CLI's message, posts no second comment and names unfreeze for the Bakery, tool_api__bakers_ticket_update for the Asks", async () => {
  const closed = "Ticket X is closed and can no longer be changed.";
  for (const [by, tool] of [
    ["bakery", "unfreeze"],
    ["asks", "tool_api__bakers_ticket_update"],
  ]) {
    reset();
    cli({ bakers_comment_create: { id: "c9" }, bakers_ticket_update: new Error(closed) });
    const err: any = await commands
      .answer("SHOP-41", "Blue", commands.WHAT[by].answer)
      .catch((e: any) => e);
    expect([err.message, err.tool]).toEqual([closed, tool]);
    expect(tools()).toEqual([
      ["bakers_comment_create", { ticket: "SHOP-41", type: "comment", body: "Blue" }],
      ["bakers_ticket_update", { ticket: "SHOP-41", labels_remove: ["Question"], frozen: false }],
    ]);
  }
});

test("the actions answer and approve plan send the caller's words", async () => {
  cli({ bakers_comment_create: {}, bakers_ticket_update: {}, bakers_ticket_transition: {} });
  await perform(["ticket.answer", "SHOP-41", "Blue", "asks"]);
  await perform(["ticket.approvePlan", "SHOP-41", "asks"]);
  expect(tools()).toEqual([
    ["bakers_comment_create", { ticket: "SHOP-41", type: "comment", body: "Blue" }],
    ["bakers_ticket_update", { ticket: "SHOP-41", labels_remove: ["Question"], frozen: false }],
    ["bakers_ticket_transition", { ticket: "SHOP-41", state: "working" }],
  ]);
  cli({ bakers_ticket_transition: new Error("no") });
  for (const [by, tool] of [
    ["bakery", "approve plan"],
    ["asks", "tool_api__bakers_ticket_transition"],
  ]) {
    const err: any = await perform(["ticket.approvePlan", "SHOP-41", by]).catch((e: any) => e);
    expect(err.tool).toBe(tool);
  }
});

test("newest is the last comment of a type, null when there is none", () => {
  const comments = [
    { id: "a1", type: "acceptance", body: "old" },
    { id: "c1", type: "comment", body: "x" },
    { id: "a2", type: "acceptance", body: "new" },
  ];
  expect(rules.newest(comments, "acceptance").id).toBe("a2");
  expect(rules.newest(comments, "summary")).toBe(null);
  expect(rules.newest(undefined, "summary")).toBe(null);
});

test("the section limits are UTF-8 bytes per section", () => {
  expect(rules.SECTION_LIMITS).toEqual({ description: 6144, acceptance: 3072, summary: 3072 });
});
