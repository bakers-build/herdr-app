// The fields the overlay edits, written as it writes them: the mod's commands through the real
// bakers CLI to the seeded bakers server, by the owner of a machine and a runner, and read back
// with the mod's own reads. Runs only from tests/e2e/run.ts; the server is a throwaway container.
import { beforeAll, describe, expect, test } from "bun:test";

const ON = Boolean(process.env.BAKERS_E2E_URL);

// The harness replaces the global fetch with a stub; keep the real one for the server.
const realFetch = globalThis.fetch;
const { env } = await import("../harness");
const machines: any = await import("../../mods/bakers/machine/repository.js");
const machine: any = await import("../../mods/bakers/machine/model.js");
const machineCommands: any = await import("../../mods/bakers/machine/commands.js");
const runners: any = await import("../../mods/bakers/runner/repository.js");
const runner: any = await import("../../mods/bakers/runner/model.js");
const runnerCommands: any = await import("../../mods/bakers/runner/commands.js");
const projects: any = await import("../../mods/bakers/project/repository.js");
const threads: any = await import("../../mods/bakers/thread/repository.js");
const threadCommands: any = await import("../../mods/bakers/thread/commands.js");

describe.skipIf(!ON)("the overlay's writes on the bakers server", () => {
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

  const myMachine = async () =>
    (await machines.listMachines()).find((m: any) => m.owner?.uuid === me.uuid);
  const myRunner = async () =>
    (await runners.listRunners()).find((r: any) => r.owner?.uuid === me.uuid);

  test("the server tells every field the overlay shows", async () => {
    const m = await myMachine();
    expect(typeof m.max).toBe("number");
    expect(typeof m.taken).toBe("number");
    expect(typeof m.sshUser).toBe("string");
    expect(typeof m.privateNetwork).toBe("boolean");
    const r = await myRunner();
    expect(["machine", "allow", "forbid"]).toContain(r.assignment);
    expect(typeof r.autostart).toBe("boolean");
  });

  test.each([
    ["name", () => "framework 13"],
    ["max", (was: number) => was + 1],
    ["privateNetwork", (was: boolean) => !was],
    ["sshUser", () => "e2e-dev"],
  ])("a machine's owner changes %s", async (field, next: (was: any) => unknown) => {
    const m = await myMachine();
    expect(machine.whyLocked(field, m, me)).toBeNull();
    const value = next(m[field]);
    await machineCommands.setField(m.uuid, field, value);
    expect((await myMachine())[field]).toBe(value);
    await machineCommands.setField(m.uuid, field, m[field]);
    expect(await myMachine()).toEqual(m);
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
    // Any runner of mine may be in a project I cannot read; the app only opens readable ones.
    const r = (await runners.listRunners()).find(
      (r: any) => r.owner?.uuid === me.uuid && r.project?.uuid === process.env.BAKERS_E2E_PROJECT,
    );
    const first = await myRunner();
    const readable = (await projects.listProjects()).map((p: any) => p.id);
    console.log("DIAG", {
      first: first.project,
      firstReadable: readable.includes(first.project?.uuid),
      mine: r.project,
      mineReadable: readable.includes(r.project?.uuid),
    });
    const made = await threadCommands.create({
      runner: r.uuid,
      title: "E2E thread",
      labels: [],
      worktree: false,
    });
    expect(made).toMatchObject({ uuid: expect.any(String), state: "new" });
    const { call } = await import("../../mods/bakers/core/cli.js");
    const t: any = JSON.parse(Bun.spawnSync(["bakers", "auth", "token"]).stdout.toString());
    const raw = async (label: string, path: string) => {
      const res = await realFetch(`${process.env.BAKERS_E2E_URL}/jsonapi/${path}`, {
        headers: { Authorization: `Bearer ${t.token}`, Accept: "application/vnd.api+json" },
      });
      console.log("DIAG", label, res.status, (await res.text()).slice(0, 3500));
    };
    const P = r.project.uuid;
    const F = `filter[a][condition][path]=project_id.id&filter[a][condition][operator]==&filter[a][condition][value]=${P}`;
    console.log("DIAG made", JSON.stringify(made));
    await raw("one", `bb_thread/bb_thread/${made.uuid}`);
    await raw(
      "all",
      "bb_thread/bb_thread?fields[bb_thread--bb_thread]=title,state,project_id,conductor_id",
    );
    await raw(
      "filtered",
      `bb_thread/bb_thread?${F}&fields[bb_thread--bb_thread]=title,state,project_id`,
    );
    await raw("types", "bb_thread");
    console.log("DIAG list", JSON.stringify(await threads.listThreads(P)));
    await Bun.sleep(3000);
    console.log("DIAG list later", JSON.stringify(await threads.listThreads(P)));
    console.log(
      "DIAG read",
      JSON.stringify(
        await (call as any)("bakers_thread_read", { thread: made.uuid }).catch(String),
      ),
    );
    const src = Bun.spawnSync([
      "docker",
      "exec",
      "herdr-e2e",
      "sh",
      "-c",
      'cd /var/www/html/web/modules/custom && F=$(grep -rlE \'bakers_thread_create|bb_thread\' --include=*.php --include=*.module . | grep -vi test); echo "$F"; for f in $(echo "$F" | grep -iE \'thread\'); do echo "=== $f"; cat $f | head -c 9000; done',
    ]);
    console.log("DIAG src", src.stdout.toString(), src.stderr.toString());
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

  test("a user the server refuses is an error in its words, and nothing changes", async () => {
    const m = await myMachine();
    await expect(machineCommands.setField(m.uuid, "sshUser", "root")).rejects.toThrow(/SSH user/);
    expect((await myMachine()).sshUser).toBe(m.sshUser);
  });
});
