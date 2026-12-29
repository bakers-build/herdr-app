// thread/commands: exactly what the bakers tools are sent.
import { beforeEach, expect, test } from "bun:test";
import { cli, reset, tools } from "../harness";

const commands: any = await import("../../mods/bakers/thread/commands.js");
beforeEach(() => reset());

const made = { uuid: "t1", state: "new" };

test("create sends the runner and the title, and nothing that was not chosen", async () => {
  cli({ bakers_thread_create: made });
  expect(await commands.create({ runner: "c2", title: "Hi", labels: [], worktree: false })).toEqual(
    made,
  );
  expect(tools()).toEqual([["bakers_thread_create", { conductor: "c2", title: "Hi" }]]);
});

test("create sends the chosen labels and the worktree", async () => {
  cli({ bakers_thread_create: made });
  await commands.create({ runner: "c2", title: "Hi", labels: ["agent:claude"], worktree: true });
  expect(tools()).toEqual([
    [
      "bakers_thread_create",
      { conductor: "c2", title: "Hi", labels: ["agent:claude"], worktree: true },
    ],
  ]);
});

test("start and end name the thread", async () => {
  cli({ bakers_thread_start: {}, bakers_thread_end: {} });
  await commands.start("t1");
  await commands.end("t1");
  expect(tools()).toEqual([
    ["bakers_thread_start", { thread: "t1" }],
    ["bakers_thread_end", { thread: "t1" }],
  ]);
});

test("reasonOf: why a thread failed, null when bakers has none", async () => {
  cli({
    bakers_thread_read: ({ thread }: any) => (thread === "t1" ? { reason: "No agent x" } : {}),
  });
  expect(await commands.reasonOf("t1")).toBe("No agent x");
  expect(await commands.reasonOf("t2")).toBeNull();
});
