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
    closed: null,
    owner: null,
    executor: null,
    folder: null,
    runtime: null,
    runner: null,
    machine: null,
    error_bytes: null,
  });
});

test("the size of a run's error log: a number, 0 when the server has none, null when it was not read", () => {
  const size = (o: object) => toRun({ id: "r1", state: "failed", ...o }).error_bytes;
  expect(size({ error_log_bytes: 21 })).toBe(21);
  expect(size({ error_log_bytes: null })).toBe(0);
  expect(size({})).toBeNull();
});

test("the newest of two active runs is the one going on, in both orders; an expired one never", () => {
  const older = { uuid: "a", state: "running", started_at: "2027-01-01T10:00:00Z" };
  const newer = { uuid: "b", state: "claimed", started_at: "2027-01-01T11:00:00Z" };
  expect(activeRun([older, newer])?.uuid).toBe("b");
  expect(activeRun([newer, older])?.uuid).toBe("b");
  expect(activeRun([{ ...newer, state: "expired" }])).toBeNull();
  expect(activeRun(undefined)).toBeNull();
});
