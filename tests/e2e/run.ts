// The E2E run: the real Herdr window with the bakers mod against the seeded bakers server,
// nothing stubbed. Starts the server (tests/server/bakers-server.ts) and the window
// (tests/e2e/session.ts) and runs tests/e2e/*.e2e.test.ts against the window.
// Needs Docker, the bakers CLI on PATH and Herdr (HERDR_APP, an installed herdr-app, or on Linux
// the pinned build), plus herdr-core (on PATH, beside herdr-app, or on Linux the pinned build). Locally on macOS a real (isolated) Herdr window opens.
//   bun run test:e2e          (CI job `e2e` runs it under xvfb-run)
//   KEEP=1 bun run test:e2e   keeps the window, the container and the temp directory

import { dirname, join } from "node:path";
import { E2E_SERVER, type Server, startServer } from "../server/bakers-server";
import { type HerdrWindow, startWindow } from "./session";

const ROOT = join(import.meta.dir, "../..");
const step = (s: string) => process.stdout.write(`e2e: ${s}\n`);

if (import.meta.main) {
  let code = 1;
  let server: Server | null = null;
  let window: HerdrWindow | null = null;
  try {
    server = await startServer({ ...E2E_SERVER, log: step });
    window = await startWindow({ server, tree: ROOT, log: step });
    const r = Bun.spawnSync(["bun", "test", "--timeout", "120000", import.meta.dir], {
      // The isolated environment, so the tests talk to the run's window and core only.
      env: {
        ...window.env,
        HERDR_APP: window.bin,
        BAKERS_E2E_HC: window.core,
        BAKERS_E2E_HOME: window.home,
        BAKERS_E2E_PID: String(window.pid),
        BAKERS_E2E_URL: server.url,
        BAKERS_E2E_KEY: server.key,
        BAKERS_E2E_PROJECT: server.project,
        BAKERS_E2E_TICKET: server.ticket,
      },
      cwd: ROOT,
      stdout: "inherit",
      stderr: "inherit",
    });
    code = r.exitCode ?? 1;
    if (code !== 0) window.dump();
  } catch (e) {
    process.stderr.write(`e2e: ${(e as Error).message}\n`);
  } finally {
    if (!process.env.KEEP) {
      await window?.stop();
      // By name, also when startServer failed half way (server still null).
      if (server) server.stop();
      else Bun.spawnSync(["docker", "rm", "-f", E2E_SERVER.name]);
    } else
      step(`kept: ${window ? dirname(window.home) : "no window"}, container ${E2E_SERVER.name}`);
  }
  process.exit(code);
}
