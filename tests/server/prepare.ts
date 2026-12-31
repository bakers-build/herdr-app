// Installs and seeds the bakers server once and keeps it as a Docker image: bakers-server.ts starts
// every run from it, so no run sees what another wrote. The commit is the last step, so a
// preparation that broke off leaves no image. Two labels tell what the image was made from.

import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PREPARED = "herdr-bakers-server:prepared";
/** Where the prepared server keeps the seed's own report. */
export const FIXTURES = "/tmp/e2e/fixtures.json";

/** settings.sqlite.php, key.php, refresh.php, comments.php and threads.php live beside the contract test. */
const FILES = join(import.meta.dir, "..", "contract");
/** What decides what the prepared server holds. */
const SEEDING = [
  import.meta.path,
  ...["settings.sqlite.php", "comments.php", "threads.php"].map((f) => join(FILES, f)),
];

const LABELS = { image: "herdr.server-image", seed: "herdr.seed" };

/** What a server is made from: the ID of the server image and the hash of what seeds it. */
export type Stamp = { image: string; seed: string };

/** Runs a command and returns what it prints; throws with its reason. */
export function sh(args: string[], what: string): string {
  const r = Bun.spawnSync(args, { stderr: "pipe" });
  if (r.exitCode !== 0)
    throw new Error(`${what} failed (${r.exitCode}):\n${r.stderr.toString().slice(-2000)}`);
  return r.stdout.toString();
}

/** Runs a shell script in a container, in the site's folder. */
export const execIn = (name: string, script: string, what: string, user = "wodby") =>
  sh(["docker", "exec", "-u", user, "-w", "/var/www/html", name, "sh", "-c", script], what);

/** Runs a PHP file of tests/contract/ in the site. */
export function drushScript(name: string, file: string, args: string, what: string): string {
  sh(["docker", "cp", join(FILES, file), `${name}:/tmp/${file}`], "docker cp");
  return execIn(name, `vendor/bin/drush php:script /tmp/${file} -- ${args}`, what).trim();
}

/** Starts a container of the server that does nothing yet. */
export function runIdle(name: string, image: string, more: string[]) {
  const settings = "/var/www/html/web/sites/default/settings.container.php";
  const args = ["--name", name, "--platform", "linux/amd64", "--entrypoint", "sleep"];
  const mount = ["-v", `${join(FILES, "settings.sqlite.php")}:${settings}:ro`];
  sh(["docker", "run", "-d", ...args, ...mount, ...more, image, "infinity"], "docker run");
}

export function seedHash(files: string[] = SEEDING): string {
  const all = createHash("sha256");
  for (const f of files)
    all.update(
      createHash("sha256")
        .update(new Uint8Array(readFileSync(f)))
        .digest(),
    );
  return all.digest("hex");
}

/** Why the server has to be prepared, or null when the one there is good. */
export function whyPrepare(have: Stamp | null, want: Stamp): string | null {
  if (!have) return "none yet";
  if (have.image !== want.image) return "the server image changed";
  if (have.seed !== want.seed) return "the seed changed";
  return null;
}

/** The prepared server there is, and what it was made from; null without one. */
export function preparedStamp(): (Stamp & { id: string }) | null {
  const format = `{{.Id}} {{index .Config.Labels "${LABELS.image}"}} {{index .Config.Labels "${LABELS.seed}"}}`;
  const r = Bun.spawnSync(["docker", "image", "inspect", "-f", format, PREPARED], {
    stderr: "ignore",
  });
  if (r.exitCode !== 0) return null;
  const [id = "", image = "", seed = ""] = r.stdout.toString().trim().split(" ");
  return { id, image, seed };
}

const there = (id: string) =>
  Bun.spawnSync(["docker", "image", "inspect", id], { stdout: "ignore", stderr: "ignore" })
    .exitCode === 0;

/** Starts a run from the image that `find` checked, by its ID: another branch's run may give the name
 *  to its own at any time. When it removed that image meanwhile, `find` is asked once more. */
export function startFrom(find: () => string, run: (id: string) => void, exists = there): void {
  const id = find();
  try {
    run(id);
  } catch (e) {
    if (exists(id)) throw e;
    run(find());
  }
}

/** Installs the server image on SQLite, seeds it and keeps the result as PREPARED; returns its ID. */
export function prepare(o: {
  name: string;
  image: string;
  stamp: Stamp;
  log(line: string): void;
}): string {
  const name = `${o.name}-prepare`;
  const remove = () => Bun.spawnSync(["docker", "rm", "-f", name]);
  const exec = (script: string, what: string, user?: string) => execIn(name, script, what, user);
  remove();
  try {
    const salt = `DRUPAL_HASH_SALT=${randomBytes(24).toString("hex")}`;
    const env = ["DB_HOST=sqlite", "DB_NAME=/tmp/bb.sqlite", salt];
    runIdle(
      name,
      o.image,
      env.flatMap((e) => ["-e", e]),
    );
    exec(
      "mkdir -p /var/www/oauth-keys /tmp/private && chown wodby:wodby /var/www/oauth-keys /tmp/private",
      "key folders",
      "root",
    );
    o.log("installing from config/sync on SQLite (site:install)");
    exec(
      "cp -r config/sync /tmp/sync && sed -i 's/^  mysql: 0$/  mysql: 0\\n  sqlite: 0/' /tmp/sync/core.extension.yml && vendor/bin/drush -y site:install --existing-config",
      "site:install",
    );
    o.log("seeding the e2e test world");
    exec(
      "ARTIFACT_DIR=/tmp/e2e BASE_URL=http://127.0.0.1:8080 bash scripts/e2e/seed-test-world.sh",
      "seed",
    );
    const fixtures = JSON.parse(exec(`cat ${FIXTURES}`, "fixtures"));
    // The seeded world has no ticket with two plan comments; the folded older ones need one.
    const comments = `${fixtures.ticket_uuid} fixture-agent`;
    o.log(`seeded plan comments ${drushScript(name, "comments.php", comments, "plan comments")}`);
    // The seeded world has no thread and no runner that tells its executor.
    const threads = `${fixtures.project_uuid} fixture-agent`;
    o.log(`seeded a thread ${drushScript(name, "threads.php", threads, "thread")}`);

    const id = ["docker", "image", "inspect", "-f", "{{.Id}}", PREPARED];
    const old = Bun.spawnSync(id, { stderr: "ignore" }).stdout.toString().trim();
    const labels = [`${LABELS.image}=${o.stamp.image}`, `${LABELS.seed}=${o.stamp.seed}`];
    const changes = labels.flatMap((l) => ["--change", `LABEL ${l}`]);
    const made = sh(["docker", "commit", ...changes, name, PREPARED], "docker commit").trim();
    // Another run may still use it: then it stays, without a name.
    if (old) Bun.spawnSync(["docker", "image", "rm", old], { stderr: "ignore" });
    return made;
  } finally {
    remove();
  }
}
