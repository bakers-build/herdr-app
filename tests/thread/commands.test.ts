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

test("resume and remove name the thread", async () => {
  cli({
    bakers_thread_resume: { uuid: "t1", state: "waiting" },
    bakers_thread_delete: { branch: null },
  });
  await commands.resume("t1");
  await commands.remove("t1");
  expect(tools()).toEqual([
    ["bakers_thread_resume", { thread: "t1" }],
    ["bakers_thread_delete", { thread: "t1" }],
  ]);
});

test("a resume that bakers closed again at once has failed", async () => {
  cli({ bakers_thread_resume: { uuid: "t1", state: "ended" } });
  await expect(commands.resume("t1")).rejects.toThrow(
    "bakers closed it again, since one of its labels was renamed or deleted",
  );
});

test("a CLI or server without the tool is named, and stays an unknown tool", async () => {
  const unknown = () => new Error("unknown tool");
  cli({ bakers_thread_resume: unknown, bakers_thread_delete: unknown });
  const told = (what: string) => ({
    unknownTool: true,
    message: `Your bakers CLI or server cannot ${what} threads yet. Update the bakers CLI first.`,
  });
  expect(await commands.resume("t1").catch((e: any) => e)).toMatchObject(told("reopen"));
  expect(await commands.remove("t1").catch((e: any) => e)).toMatchObject(told("delete"));
});

test("any other refusal keeps bakers' words", async () => {
  cli({ bakers_thread_delete: () => new Error("The thread is running. End it first.") });
  await expect(commands.remove("t1")).rejects.toThrow("The thread is running. End it first.");
});

test("reasonOf: why a thread failed, null when bakers has none", async () => {
  cli({
    bakers_thread_read: ({ thread }: any) => (thread === "t1" ? { reason: "No agent x" } : {}),
  });
  expect(await commands.reasonOf("t1")).toBe("No agent x");
  expect(await commands.reasonOf("t2")).toBeNull();
});
