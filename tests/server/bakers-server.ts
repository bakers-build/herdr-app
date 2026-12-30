// The self-hosted bakers server for the contract and E2E runs: starts the release image, installs
// it on SQLite, seeds the server's own e2e test world (scripts/e2e/seed-test-world.sh), creates an
// API key for the seeded user fixture-agent, two plan comments on the fixture ticket, a running
// thread in its project and a runner in a project without threads. Needs
// Docker; the image is public. It is always the newest dev image, so a change of the server that
// breaks the mod shows here first; BAKERS_SERVER_IMAGE picks another, e.g. to compare versions. The contract and E2E runs and the shots
// of a UI change use different container names and ports, so all can run at once.

import { randomBytes } from "node:crypto";
import { join } from "node:path";

/** The php image (Drupal and drush; linux/amd64 only) of bakers-build's branch `next`. */
export const IMAGE =
  process.env.BAKERS_SERVER_IMAGE || "ghcr.io/bakers-build/bakers-build/php:next";
export const CONTRACT_SERVER = { name: "herdr-contract", port: 18080 };
export const E2E_SERVER = { name: "herdr-e2e", port: 18081 };
export const SHOTS_SERVER = { name: "herdr-shots", port: 18082 };

/** settings.sqlite.php, key.php, comments.php and threads.php live beside the contract test. */
const FILES = join(import.meta.dir, "..", "contract");

export type Server = {
  url: string;
  /** client_id:secret of fixture-agent's API key (client credentials). */
  key: string;
  project: string;
  ticket: string;
  stop(): void;
};

function sh(args: string[], what: string): string {
  const r = Bun.spawnSync(args, { stderr: "pipe" });
  if (r.exitCode !== 0)
    throw new Error(`${what} failed (${r.exitCode}):\n${r.stderr.toString().slice(-2000)}`);
  return r.stdout.toString();
}

/** Waits until the server answers, at most `ms` (the server starts in the background). */
async function healthy(url: string, ms: number) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(`${url}/user/login`)).ok) return;
    } catch {
      // not up yet
    }
    await Bun.sleep(500);
  }
  throw new Error(`the server at ${url} did not answer within ${ms} ms`);
}

export async function startServer(o: {
  name: string;
  port: number;
  log?: (line: string) => void;
}): Promise<Server> {
  const { name } = o;
  const url = `http://127.0.0.1:${o.port}`;
  const step = o.log ?? (() => {});
  const exec = (script: string, what: string, user = "wodby") =>
    sh(["docker", "exec", "-u", user, name, "sh", "-c", script], what);
  const stop = () => {
    Bun.spawnSync(["docker", "rm", "-f", name]);
  };
  stop();
  step(`starting ${IMAGE}`);
  sh(
    [
      "docker",
      "run",
      "-d",
      "--pull",
      "always",
      "--name",
      name,
      "--platform",
      "linux/amd64",
      "-p",
      `127.0.0.1:${o.port}:8080`,
      "-e",
      "DB_HOST=sqlite",
      "-e",
      "DB_NAME=/tmp/bb.sqlite",
      "-e",
      `DRUPAL_HASH_SALT=${randomBytes(24).toString("hex")}`,
      "-v",
      `${join(FILES, "settings.sqlite.php")}:/var/www/html/web/sites/default/settings.container.php:ro`,
      "--entrypoint",
      "sleep",
      IMAGE,
      "infinity",
    ],
    "docker run",
  );
  // the tag moves: the log keeps which build this run saw
  const digest = '{{join .RepoDigests " "}} created {{.Created}}';
  step(sh(["docker", "image", "inspect", "-f", digest, IMAGE], "docker image inspect").trim());
  exec(
    "mkdir -p /var/www/oauth-keys /tmp/private && chown wodby:wodby /var/www/oauth-keys /tmp/private",
    "key folders",
    "root",
  );
  step("installing from config/sync on SQLite");
  exec(
    "cp -r /var/www/html/config/sync /tmp/sync && sed -i 's/^  mysql: 0$/  mysql: 0\\n  sqlite: 0/' /tmp/sync/core.extension.yml && cd /var/www/html && vendor/bin/drush -y site:install --existing-config",
    "site:install",
  );
  step("seeding the e2e test world");
  exec(
    `cd /var/www/html && ARTIFACT_DIR=/tmp/e2e BASE_URL=${url} bash scripts/e2e/seed-test-world.sh`,
    "seed",
  );
  sh(["docker", "cp", join(FILES, "key.php"), `${name}:/tmp/key.php`], "docker cp");
  const key = exec(
    "cd /var/www/html && vendor/bin/drush php:script /tmp/key.php -- fixture-agent",
    "API key",
  ).trim();
  const fixtures = JSON.parse(exec("cat /tmp/e2e/fixtures.json", "fixtures"));
  // The seeded world has no ticket with two plan comments; the folded older ones need one.
  sh(["docker", "cp", join(FILES, "comments.php"), `${name}:/tmp/comments.php`], "docker cp");
  const seeded = exec(
    `cd /var/www/html && vendor/bin/drush php:script /tmp/comments.php -- ${fixtures.ticket_uuid} fixture-agent`,
    "plan comments",
  );
  step(`seeded plan comments ${seeded.trim()}`);
  // The seeded world has no thread and no runner that tells its executor.
  sh(["docker", "cp", join(FILES, "threads.php"), `${name}:/tmp/threads.php`], "docker cp");
  const thread = exec(
    `cd /var/www/html && vendor/bin/drush php:script /tmp/threads.php -- ${fixtures.project_uuid} fixture-agent`,
    "thread",
  );
  step(`seeded a thread ${thread.trim()}`);
  sh(
    [
      "docker",
      "exec",
      "-d",
      name,
      "sh",
      "-c",
      "cd /var/www/html && exec php -S 0.0.0.0:8080 -t web /var/www/html/web/.ht.router.php",
    ],
    "php -S",
  );
  await healthy(url, 60_000);
  step(`up at ${url}`);
  return {
    url,
    key,
    project: String(fixtures.project_uuid),
    ticket: String(fixtures.ticket_uuid),
    stop,
  };
}
