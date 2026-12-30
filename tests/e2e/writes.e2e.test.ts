// What the open project changes, written as it writes it: the mod's commands through the real
// bakers CLI to the seeded bakers server, by the owner of a runner, and read back
// with the mod's own reads. Runs only from tests/e2e/run.ts; the server is a throwaway container.
import { beforeAll, describe, expect, test } from "bun:test";

const ON = Boolean(process.env.BAKERS_E2E_URL);

// The harness replaces the global fetch with a stub; keep the real one for the server.
const realFetch = globalThis.fetch;
const { env } = await import("../harness");
const runners: any = await import("../../mods/bakers/runner/repository.js");
const runner: any = await import("../../mods/bakers/runner/model.js");
const runnerCommands: any = await import("../../mods/bakers/runner/commands.js");
const threads: any = await import("../../mods/bakers/thread/repository.js");
const threadCommands: any = await import("../../mods/bakers/thread/commands.js");

describe.skipIf(!ON)("the project's writes on the bakers server", () => {
  let me: { uuid: string };
  beforeAll(async () => {
    env.fetch = (url: string, opts?: any) => realFetch(url, opts);
    env.exec = async (cmd: string, args: string[]) => {
      const p = Bun.spawn([cmd, ...args], { stdout: "pipe", stderr: "pipe" });
      const [stdout, stderr] = await Promise.all([
        new Response(p.stdout).text(),
        new Response(p.stderr).text(),
      ]);
      return { code: await p.exited, stdout, stderr };
    };
    me = await runners.currentUser();
  });

  const myRunner = async () =>
    (await runners.listRunners()).find((r: any) => r.owner?.uuid === me.uuid);

  test("the server tells every field of a runner the project shows", async () => {
    const r = await myRunner();
    expect(["machine", "allow", "forbid"]).toContain(r.assignment);
    expect(typeof r.autostart).toBe("boolean");
  });

  test("a runner's owner changes its assignment", async () => {
    const r = await myRunner();
    expect(runner.whyLocked("assignment", r, me)).toBeNull();
    for (const value of ["allow", "forbid", "machine"]) {
      await runnerCommands.setField(r.uuid, "assignment", value);
      expect((await myRunner()).assignment).toBe(value);
    }
    await runnerCommands.setField(r.uuid, "assignment", r.assignment);
  });

  test("a runner's owner changes autostart", async () => {
    const r = await myRunner();
    await runnerCommands.setAutostart(r.uuid, !r.autostart);
    expect((await myRunner()).autostart).toBe(!r.autostart);
    await runnerCommands.setAutostart(r.uuid, r.autostart);
  });

  test("a runner's owner creates, starts and ends a thread", async () => {
    // The one tests/contract/threads.php gave the executor, as New thread offers it.
    const r = (await runners.listRunners()).find(
      (r: any) => r.owner?.uuid === me.uuid && r.executor === "herdr-core",
    );
    const made = await threadCommands.create({
      runner: r.uuid,
      title: "E2E thread",
      labels: [],
      worktree: false,
    });
    // Not toMatchObject with expect.any: Bun writes the matcher into the object it checks.
    expect(made.uuid).toBeString();
    expect(made.state).toBe("new");
    const listed = async () =>
      (await threads.listThreads(r.project.uuid)).find((t: any) => t.uuid === made.uuid);
    expect(await listed()).toMatchObject({ title: "E2E thread", state: "new", runner: r.uuid });
    await threadCommands.start(made.uuid);
    expect((await listed()).state).toBe("waiting");
    await threadCommands.end(made.uuid);
    expect((await listed()).state).toBe("ended");
    expect(await threadCommands.reasonOf(made.uuid)).toBeNull();
    await expect(threadCommands.start(made.uuid)).rejects.toThrow(/\w+ \w+/);
    expect((await listed()).state).toBe("ended");
  });
});
