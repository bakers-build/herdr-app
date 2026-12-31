// The E2E run: the real Herdr window with the bakers mod against the seeded bakers server,
// nothing stubbed. Starts the server (tests/server/bakers-server.ts) and the window
// (tests/e2e/session.ts) and runs tests/e2e/*.e2e.test.ts against the window, or those selected.
// Needs Docker, the bakers CLI on PATH and Herdr (HERDR_APP, an installed herdr-app, or on Linux
// the pinned build), plus herdr-core (on PATH, beside herdr-app, or on Linux the pinned build). Locally on macOS a real (isolated) Herdr window opens.
//   bun run test:e2e                              (CI job `e2e` runs it under xvfb-run)
//   bun run test:e2e layout -t "the arrow unfolds"  one file, the tests whose name holds the text; either
//                                                 also alone. try.e2e.test.ts is one sequence: no -t there
//   KEEP=1 bun run test:e2e                       keeps the window, the container and the temp directory

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { buildsDir } from "../../scripts/check/herdr-check";
import { E2E_SERVER, type Server, startServer } from "../server/bakers-server";
import { ranTests, type Selection, selection, testArgs } from "./selection";
import { type HerdrWindow, startWindow } from "./session";

const ROOT = join(import.meta.dir, "../..");
const step = (s: string) => process.stdout.write(`e2e: ${s}\n`);

/** What the arguments select; a mistake in them ends the process before anything starts, or stops the
 *  server of a run that is under way. */
function selected(): Selection {
  const files = readdirSync(import.meta.dir).filter((f) => f.endsWith(".e2e.test.ts"));
  try {
    return selection(process.argv.slice(2), files.sort());
  } catch (e) {
    process.stderr.write(`e2e: ${(e as Error).message}\n`);
    return process.exit(1);
  }
}

if (import.meta.main) {
  const tests = selected();
  let code = 1;
  let server: Server | null = null;
  let window: HerdrWindow | null = null;
  try {
    server = await startServer({ ...E2E_SERVER, log: step });
    window = await startWindow({ server, tree: ROOT, log: step });
    const report = join(dirname(window.home), "report.xml");
    step(`tests start after ${(performance.now() / 1000).toFixed(1)} s`);
    const r = Bun.spawnSync(["bun", "test", ...testArgs(tests, report)], {
      // The isolated environment, so the tests talk to the run's window and core only.
      env: {
        ...window.env,
        HERDR_APP: window.bin,
        // The isolated environment has a cache folder of its own, which is empty.
        HERDR_BUILDS: buildsDir(process.env, homedir()),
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
    // Bun ends with an error, but without a word of the selection, when no name matches.
    if (existsSync(report) && ranTests(readFileSync(report, "utf8")) === 0) {
      const name = tests.name ? ` -t "${tests.name}"` : "";
      process.stderr.write(`e2e: no test ran for ${tests.files.join(", ")}${name}\n`);
      code = 1;
    } else if (code !== 0) window.dump();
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
