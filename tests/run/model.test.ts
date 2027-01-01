// A run as tickets and threads share it (run/model.js), and which one is going on.
import { expect, test } from "bun:test";
import "../harness";

const { activeRun, toRun }: any = await import("../../mods/bakers/run/model.js");

test("what the server did not send of a run is null", () => {
  expect(toRun({ id: "r1", state: "running" })).toEqual({
    uuid: "r1",
    state: "running",
    agent: null,
    number: null,
    step: null,
    started_at: null,
    ended_at: null,
    closed: false,
    owner: null,
    executor: null,
    folder: null,
    runtime: null,
    runner: null,
    machine: null,
  });
});

test("the newest of two active runs is the one going on, in both orders; an expired one never", () => {
  const older = { uuid: "a", state: "running", started_at: "2027-01-01T10:00:00Z" };
  const newer = { uuid: "b", state: "claimed", started_at: "2027-01-01T11:00:00Z" };
  expect(activeRun([older, newer])?.uuid).toBe("b");
  expect(activeRun([newer, older])?.uuid).toBe("b");
  expect(activeRun([{ ...newer, state: "expired" }])).toBeNull();
  expect(activeRun(undefined)).toBeNull();
});
