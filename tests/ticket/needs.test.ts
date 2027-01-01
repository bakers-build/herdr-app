// Needs-you: what the live run terminal says, nothing the server says.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const { needsYou } = await import("../../mods/bakers/ticket/needs.js");

beforeEach(reset);

const term = (o: any = {}) => ({
  address: "t7",
  state: "live",
  status: "blocked",
  labels: { "bakers.ticket": "SHOP-41" },
  ...o,
});

test("a ticket needs you exactly while its live run terminal is blocked", () => {
  for (const status of ["working", "done", "idle", null]) {
    env.terminals = [term({ status })];
    expect(needsYou("SHOP-41")).toBeNull();
  }
  env.terminals = [term({ state: "finished" })];
  expect(needsYou("SHOP-41")).toBeNull();
  env.terminals = [term()];
  expect(needsYou("SHOP-41")).toEqual({
    kind: null,
    text: "Waits for you",
    since: null,
  });
  expect(needsYou("SHOP-56")).toBeNull();
});

test("the label may be the uuid, and any of several terminals counts", () => {
  env.terminals = [
    term({ status: "working" }),
    term({ address: "vps/t2", labels: { "bakers.ticket": "u41" } }),
  ];
  expect(needsYou("SHOP-41", "u41")).not.toBeNull();
});

test("the report's kind words the reason; agents() tells since when", () => {
  env.agents = [{ address: "t7", since: 1000 }];
  for (const [kind, text] of [
    ["permission", "Asks for permission"],
    ["question", "Asked a question"],
    ["auth", "Needs you to sign in"],
    ["other", "Waits for you"],
  ]) {
    env.terminals = [term({ report: { kind } })];
    expect(needsYou("SHOP-41")).toEqual({ kind, text, since: 1000 });
  }
});
