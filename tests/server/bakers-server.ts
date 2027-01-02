// The self-hosted bakers server for the contract and E2E runs and the shots of a UI change: a container
// of the prepared server (prepare.ts: the release image, installed on SQLite and seeded with the
// server's own e2e test world, two plan comments on the fixture ticket, a running thread in its
// project and a runner in a project without threads), so every run starts from the same data. It is
// prepared anew when the server image or the seed changes. What ages is renewed at every start: the
// relative dates, the leases of the runs and the API key of the seeded user fixture-agent. Needs
// Docker; the server image is public. It is always the newest dev image, so a change of the server that
// breaks the mod shows here first; BAKERS_SERVER_IMAGE picks another, e.g. to compare versions. The runs
// use different container names and ports, so all can run at once.
//   docker image rm herdr-bakers-server:prepared   discards the prepared server

import {
  drushScript,
  execIn,
  FIXTURES,
  prepare,
  preparedStamp,
  runIdle,
  seedHash,
  sh,
  startFrom,
  whyPrepare,
} from "./prepare";

/** The php image (Drupal and drush; linux/amd64 only) of bakers-build's branch `next`. */
export const IMAGE =
  process.env.BAKERS_SERVER_IMAGE || "ghcr.io/bakers-build/bakers-build/php:next";
export const CONTRACT_SERVER = { name: "herdr-contract", port: 18080 };
export const E2E_SERVER = { name: "herdr-e2e", port: 18081 };
export const SHOTS_SERVER = { name: "herdr-shots", port: 18082 };

export type Server = {
  url: string;
  /** client_id:secret of fixture-agent's API key (client credentials). */
  key: string;
  project: string;
  ticket: string;
  stop(): void;
};

/** A server that can go on with the boards' world (tests/contract/shop.php): gives what a step prints. */
export type SeedServer = Server & {
  seed(step: "runs" | "threads" | "states" | "done" | "failed" | "labels"): Record<string, string>;
};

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

/** Pulls the server image and sees to it that the prepared server is made from it and today's seed;
 *  returns the prepared image's ID. */
function ensurePrepared(name: string, log: (line: string) => void): string {
  log(`pulling ${IMAGE}`);
  sh(["docker", "pull", "-q", "--platform", "linux/amd64", IMAGE], "docker pull");
  // the tag moves: the log keeps which build this run saw
  const inspect = (format: string) =>
    sh(["docker", "image", "inspect", "-f", format, IMAGE], "docker image inspect").trim();
  log(inspect('{{join .RepoDigests " "}} created {{.Created}}'));
  const stamp = { image: inspect("{{.Id}}"), seed: seedHash() };
  const have = preparedStamp();
  const why = whyPrepare(have, stamp);
  if (have && !why) {
    log("reusing the prepared server");
    return have.id;
  }
  log(`preparing the server: ${why}`);
  return prepare({ name, image: IMAGE, stamp, log });
}

/** Renews what ages in a prepared server. */
function renew(name: string, log: (line: string) => void) {
  const seed = "scripts/e2e/seed-test-world.sh";
  const dates = execIn(
    name,
    `if grep -q -- --dates-only ${seed}; then bash ${seed} --dates-only; else echo "this server image cannot renew its relative dates: they stay"; fi`,
    "relative dates",
  );
  log(dates.trim());
  log(`renewed the leases of ${drushScript(name, "refresh.php", "", "leases")} runs`);
}

export async function startServer(o: {
  name: string;
  port: number;
  /** The boards' world with a user of its own, instead of the user and project of the seed. */
  seed?: "shop";
  log?: (line: string) => void;
}): Promise<SeedServer> {
  const { name } = o;
  const url = `http://127.0.0.1:${o.port}`;
  const step = o.log ?? (() => {});
  const stop = () => {
    // Also what a preparation that was killed left behind.
    Bun.spawnSync(["docker", "rm", "-f", name, `${name}-prepare`]);
  };
  stop();
  startFrom(
    () => ensurePrepared(name, step),
    (id) => runIdle(name, id, ["-p", `127.0.0.1:${o.port}:8080`]),
  );
  renew(name, step);
  const seed = (part: string) =>
    JSON.parse(drushScript(name, "shop.php", part, `the boards' world, ${part}`));
  const fixtures = o.seed ? null : JSON.parse(execIn(name, `cat ${FIXTURES}`, "fixtures"));
  const { project, ticket } = fixtures
    ? { project: String(fixtures.project_uuid), ticket: String(fixtures.ticket_uuid) }
    : seed("runs");
  const user = fixtures ? "fixture-agent" : "'Pascal Glass'";
  const key = drushScript(name, "key.php", user, "API key");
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
  // The first request leaves an empty list of plugins in the cache, with which the statistics answer
  // HTTP 500. Only a rebuild after it helps: one before it breaks the sign-in.
  execIn(name, "vendor/bin/drush cr", "cache rebuild");
  step(`up at ${url}`);
  return {
    url,
    key,
    project,
    ticket,
    seed,
    stop,
  };
}
