// One real Herdr window with the bakers mod against a seeded bakers server, nothing stubbed: the
// setup the E2E run (run.ts) and the shots of a UI change (tests/shots/run.ts) share. Signs the real
// bakers CLI in without a browser (client credentials of fixture-agent's API key), starts Herdr with
// every home in a temp directory, installs the mod as a developer does (scripts/install.ts) and
// switches to the bakers layout.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { download, downloadCore } from "../../scripts/check/herdr-check";
import type { Server } from "../server/bakers-server";
import { e2eEnv, herdrCli, readShared, tempRoot, waitFor } from "./herdr";

export type HerdrWindow = {
  bin: string;
  env: Record<string, string>;
  /** HERDR_APP_HOME of the window; its parent is the temp directory that holds every home. */
  home: string;
  /** herdr-core's binary. */
  core: string;
  /** The window's process. */
  pid: number;
  /** Ends the window and its own herdr-core and removes the temp directory. */
  stop(): Promise<void>;
  /** Writes to stderr what the window showed and why it may not have. */
  dump(): void;
};

type Log = (line: string) => void;

/** The checkout on this computer of a runner of the seed, and the machine the window says to be
 *  (tests/contract/threads.php). Every window of the tests shares it. */
export const CHECKOUT = "/tmp/herdr-checkout";
export const MACHINE_ID = "claim-capacity-host";

function bakers(env: Record<string, string>, cwd: string, ...args: string[]) {
  const r = Bun.spawnSync(["bakers", ...args], { env, cwd, stderr: "pipe" });
  return { code: r.exitCode ?? 1, out: r.stdout.toString(), err: r.stderr.toString() };
}

/** Signs the CLI in for connection e2e: config init, then a client-credentials login. */
function signIn(env: Record<string, string>, tmp: string, server: Server) {
  const sep = server.key.indexOf(":");
  const init = bakers(
    { ...env, BAKERS_E2E_SECRET: server.key.slice(sep + 1) },
    tmp,
    "config",
    "init",
    "--scope",
    "connection",
    "--connection",
    "e2e",
    "--base-url",
    server.url,
    "--client-id",
    server.key.slice(0, sep),
    "--secret-env",
    "BAKERS_E2E_SECRET",
    "--auth-type",
    "client_credentials",
    "--yes",
    "--format",
    "json",
  );
  let report: any = null;
  try {
    report = JSON.parse(init.out);
  } catch {
    // reported below
  }
  if (init.code !== 0 || report?.result === "failed")
    throw new Error(
      `bakers config init failed (${init.code}): ${JSON.stringify(report?.findings ?? init.err)}`,
    );
  const login = bakers(env, tmp, "auth", "login", "--provider", "bakers");
  if (login.code !== 0) throw new Error(`bakers auth login failed (${login.code}): ${login.err}`);
  const token = bakers(env, tmp, "auth", "token");
  if (token.code !== 0 || !JSON.parse(token.out).token)
    throw new Error(`bakers auth token failed (${token.code}): ${token.err}`);
}

/** The Herdr the checkout `tree` pins, unless one is given or installed. */
const pin = (tree: string) =>
  JSON.parse(readFileSync(join(tree, "types/herdr-version.json"), "utf8"));

async function herdrBinary(tree: string): Promise<string> {
  const p = pin(tree);
  return process.env.HERDR_APP || Bun.which("herdr-app") || (await download(p.herdr, p.builds));
}

/** The window needs herdr-core; Herdr's Linux app build lacks it, so fetch the pinned one. */
async function ensureCore(o: { tree: string; log: Log }, bin: string, env: Record<string, string>) {
  const found = coreBinary(bin, env);
  if (found) {
    o.log(`herdr-core: ${found}`);
    return found;
  }
  const p = pin(o.tree);
  const core = await downloadCore(p.core, p.coreBuilds);
  env.PATH = `${dirname(core)}:${env.PATH}`;
  o.log(`herdr-core ${p.core} (pinned): ${core}`);
  return core;
}

/** herdr-core's binary: on PATH or beside herdr-app, as `hc` or `herdr-core`; null when none. */
function coreBinary(bin: string, env: Record<string, string>): string | null {
  return (
    ["hc", "herdr-core"]
      .flatMap((n) => [Bun.which(n, { PATH: env.PATH }), bin && join(dirname(bin), n)])
      .find((p): p is string => Boolean(p && existsSync(p))) ?? null
  );
}

const tail = (path: string, bytes = 3000) =>
  existsSync(path) ? readFileSync(path, "utf8").slice(-bytes) : "(none)";

function dump(bin: string, env: Record<string, string>, tmp: string, app: Bun.Subprocess) {
  const say = (title: string, body: string) => process.stderr.write(`window: ${title}:\n${body}\n`);
  say("Herdr process", app.exitCode === null ? "running" : `exited with ${app.exitCode}`);
  for (const what of ["status", "ls"]) say(`herdr-app ${what}`, herdrCli(bin, env, what).text);
  say("shared.json", JSON.stringify(readShared(env.HERDR_APP_HOME), null, 2));
  say("Herdr stdout (tail)", tail(join(tmp, "herdr.log")));
  say("Herdr stderr (tail)", tail(join(tmp, "herdr.err")));
  say("herdr-core binary", coreBinary(bin, env) ?? "none on PATH or beside herdr-app");
  const sh = (cmd: string) =>
    Bun.spawnSync(["sh", "-c", cmd], { env, stderr: "pipe" }).stdout.toString();
  say("beside herdr-app", sh(`ls -la "${dirname(bin)}"`));
  say("temp tree", sh(`find "${tmp}" -maxdepth 6 -not -path "*/mods/bakers/*" | head -120`));
  say("logs in the temp HOME", sh(`find "${env.HOME}" -name "*.log" -exec tail -n 40 {} +`));
}

/**
 * Starts Herdr with the mod of the checkout `tree`, signed in to `server`, and shows the bakers
 * layout. A start that fails is dumped and, unless KEEP is set, cleaned up.
 */
export async function startWindow(o: {
  server: Server;
  tree: string;
  log: Log;
  /** What the mod's shared state starts with. */
  shared?: Record<string, unknown>;
}): Promise<HerdrWindow> {
  const tmp = mkdtempSync(join(tempRoot(), "he2e-"));
  const env = e2eEnv(process.env, tmp);
  const home = env.HERDR_APP_HOME;
  for (const dir of [env.HOME, home, env.BAKERS_HOME]) mkdirSync(dir, { recursive: true });
  mkdirSync(env.XDG_RUNTIME_DIR, { recursive: true, mode: 0o700 });
  mkdirSync(join(CHECKOUT, ".bakers"), { recursive: true });
  const machine = `export default {\n  machine_id: "${MACHINE_ID}",\n};\n`;
  writeFileSync(join(env.BAKERS_HOME, "machine.config.js"), machine);
  let app: Bun.Subprocess | null = null;
  let bin = "";
  const stop = async () => {
    app?.kill();
    await app?.exited;
    // The window's own herdr-core (HOME is the temp one): stop it, never another.
    const hc = bin ? coreBinary(bin, env) : null;
    if (hc) Bun.spawnSync([hc, "server", "stop"], { env, stdout: "ignore", stderr: "ignore" });
    else if (bin) o.log("no herdr-core binary found to stop");
    rmSync(tmp, { recursive: true, force: true });
  };
  try {
    signIn(env, tmp, o.server);
    o.log("bakers CLI signed in (client credentials, connection e2e)");

    // This computer is the machine whose runners the seed gives a folder (tests/contract/threads.php).
    writeFileSync(
      join(env.BAKERS_HOME, "machine.config.js"),
      'export default { machine_id: "claim-capacity-host" };\n',
    );

    // As for a person who knows Herdr: no welcome over the window, which no command closes, and no word
    // of an update.
    writeFileSync(
      join(home, "shared.json"),
      JSON.stringify({ "frame.welcomed": "skipped", ...o.shared }),
    );
    writeFileSync(
      join(home, "update-notes.json"),
      JSON.stringify({ last_run: pin(o.tree).herdr, presented: [] }),
    );
    bin = await herdrBinary(o.tree);
    // The mod writes the layout with the herdr-app command, which an install puts on the PATH.
    env.PATH = `${dirname(bin)}:${env.PATH}`;
    const core = await ensureCore(o, bin, env);
    const started = Bun.spawn([bin], {
      env,
      stdout: Bun.file(join(tmp, "herdr.log")),
      stderr: Bun.file(join(tmp, "herdr.err")),
    });
    app = started;
    await waitFor(
      async () => {
        if (started.exitCode !== null) return { exited: started.exitCode };
        const s = herdrCli(bin, env, "status");
        if (s.code !== 0) throw new Error(s.text.trim() || `exit ${s.code}`);
        return s.json;
      },
      60_000,
      "the Herdr window to answer",
    );
    if (started.exitCode !== null) throw new Error(`Herdr exited with ${started.exitCode}`);
    o.log(`Herdr answers (${bin})`);
    await waitFor(
      async () => (existsSync(join(home, "layouts", "main.json")) ? true : null),
      30_000,
      "Herdr's layouts/main.json",
    );
    const { install } = await import(join(o.tree, "scripts/install.ts"));
    // Into the open window: an installer that finds herdr-app on the PATH would quit it.
    const herdr = async () => ({ code: 127, out: "" });
    await install({ home, log: o.log, herdr });
    // A fresh herdr-core has no space; tabs need one.
    for (const args of [
      ["do", "space.new", JSON.stringify({ name: "e2e", folder: tmp })],
      ["do", "layout.switch", "--name", "bakers"],
    ]) {
      const r = herdrCli(bin, env, ...args);
      if (r.code !== 0) throw new Error(`herdr-app ${args.join(" ")}: ${r.text}`);
    }
    o.log("mod installed, bakers layout shown");
    return {
      bin,
      env,
      home,
      core,
      pid: started.pid,
      stop,
      dump: () => dump(bin, env, tmp, started),
    };
  } catch (e) {
    if (app) dump(bin, env, tmp, app);
    if (process.env.KEEP) o.log(`kept: ${tmp}`);
    else await stop();
    throw e;
  }
}

type Reach = { url: string; key: string; project: string };

/** Everything of a JSON:API collection of the seeded project, read as the window's user. */
async function listed(server: Reach, path: string, filter: Record<string, string> = {}) {
  const { url, key, project } = server;
  const sep = key.indexOf(":");
  const t = await fetch(`${url}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: key.slice(0, sep),
      client_secret: key.slice(sep + 1),
    }),
  });
  if (!t.ok) throw new Error(`token: HTTP ${t.status}`);
  const { access_token } = (await t.json()) as any;
  const q = new URLSearchParams({ "page[limit]": "50" });
  for (const [field, value] of Object.entries({ "project_id.id": project, ...filter })) {
    q.set(`filter[${field}][condition][path]`, field);
    q.set(`filter[${field}][condition][value]`, value);
  }
  const out: any[] = [];
  let next: string | null = `${url}/jsonapi/${path}?${q}`;
  while (next) {
    const r = await fetch(next, {
      headers: { Authorization: `Bearer ${access_token}`, Accept: "application/vnd.api+json" },
    });
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    const doc: any = await r.json();
    out.push(...doc.data);
    next = doc.links?.next?.href ?? null;
  }
  return out;
}

/** The seeded project's open tickets as the server returns them: identifier → state. */
export async function openTickets(server: Reach): Promise<Map<string, string>> {
  const tickets = await listed(server, "bb_ticket/bb_ticket", { closed: "0" });
  return new Map(tickets.map((d) => [d.attributes.identifier, d.attributes.state]));
}

/** The identifier of a ticket of the seeded project. */
export async function identifierOf(server: Reach, uuid: string): Promise<string> {
  const [ticket] = await listed(server, "bb_ticket/bb_ticket", { id: uuid });
  if (!ticket) throw new Error(`no ticket ${uuid}`);
  return ticket.attributes.identifier;
}

/** What the server has of an open ticket of the seeded project. */
export async function attributesOf(server: Reach, identifier: string): Promise<any> {
  const [ticket] = await listed(server, "bb_ticket/bb_ticket", { identifier });
  if (!ticket) throw new Error(`no ticket ${identifier}`);
  return ticket.attributes;
}

/** The seeded project's threads in a state, the oldest first: the first running one is its main thread. */
export async function listedThreads(server: Reach, state: string): Promise<string[]> {
  const threads = await listed(server, "bb_thread/bb_thread", { state });
  return threads
    .sort((a, b) => String(a.attributes.created).localeCompare(String(b.attributes.created)))
    .map((d) => d.id);
}

/** Starts a terminal outside every tab, with these labels, a shell without a program; returns its
 *  address. */
export function startTerminal(
  w: Pick<HerdrWindow, "core" | "env" | "home">,
  labels: Record<string, string>,
  argv: string[] = [],
): string {
  const args = ["run", "--json", "--bg", "--no-parent", "--cwd", w.home];
  for (const [k, v] of Object.entries(labels)) args.push("--label", `${k}=${v}`);
  const r = herdrCli(w.core, w.env, ...args, ...(argv.length ? ["--", ...argv] : []));
  const address = /\bt\w+\b/.exec(String(r.json?.address ?? ""))?.[0];
  if (r.code !== 0 || !address) throw new Error(`hc ${args.join(" ")}: ${r.code} ${r.text}`);
  return address;
}
