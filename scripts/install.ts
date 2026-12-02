// Installs the bakers mod into Herdr: syncs mods/bakers into the
// Herdr home ($HERDR_APP_HOME, else ~/.config/herdr-app), removing files the repo dropped,
// writes layouts/bakers.json from layouts/main.json (or --from <name>) and merges the bakers
// keys into keys.json without overwriting a binding the developer already has. It brings the
// Bakery too, which the bakers mod draws: layouts/bakery.json, the five themes, the bakery keys
// section and the pinned helper flockbook-modfeed (downloaded and checked before anything is
// written; --no-helper skips it). A layout or theme the person changed since the last install
// (bakers-install.json keeps what was written) is kept and reported; a kept Bakery layout, a
// clone of it and their keys move to the bakers mod in place (scripts/layout.js
// migrateBakeryLayout, migrateBakeryKeys). Then the retired Bakery mods an older install left
// (RETIRED) are removed, each layout block or key that still names one reported first. The
// prototype's own flockbook mod, layout and keys are never touched. keys.json is read before
// anything changes, and the layouts, themes and keys are written last, keys.json first, each
// atomically: a failed write puts back what the run already wrote, so layouts and keys stay in step. When Herdr is open it is
// quit first and started again last: a running window writes its in-memory layout back over
// the file, and each copied file hot-reloads the mod, stranding its script tasks.
// Idempotent; --dry-run writes nothing and quits nothing.
//   bun run install:herdr [--dry-run] [--no-helper] [--from <layout>]
import {
  chmod,
  cp,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { installHelper, PINS, type Pins, prepareHelper } from "./flockbook-helper";
import {
  bakersLayout,
  LEGACY_BAKERY_KEYS,
  mergeKeys,
  migrateBakeryKeys,
  migrateBakeryLayout,
  mountsBakeryShell,
} from "./layout.js";

/** Runs `herdr-app <args>` for the Herdr home; `detach` starts it without waiting. */
export type Herdr = (
  args: string[],
  opts?: { detach?: boolean },
) => Promise<{ code: number; out: string }>;

type Options = {
  home?: string;
  from?: string;
  dryRun?: boolean;
  log?: (line: string) => void;
  herdr?: Herdr;
  platform?: NodeJS.Platform;
  pollMs?: number;
  timeoutMs?: number;
  /** Install the pinned flockbook-modfeed; default true. */
  helper?: boolean;
  fetch?: typeof fetch;
  arch?: string;
  pins?: Pins;
};

const MODS = ["bakers"];
/** The Bakery's own mods before the bakers mod drew it: an install removes what an older one left. */
const RETIRED = ["bakery", "bakers-ask", "bakers-switcher"];
const SWITCHER_SECTION = "mod:bakers-switcher";
const THEMES = [
  "bakers-midnight",
  "flockbook",
  "flockbook-light",
  "flockbook-mac",
  "flockbook-mac-light",
];
const sha = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex");

/**
 * The real herdr-app, aimed at `home`'s window; a missing binary means no Herdr. A call that
 * has not returned after `callMs` is killed, so a hung window counts as not answering.
 */
export function herdrApp(home: string, cmd = ["herdr-app"], callMs = 5_000): Herdr {
  return async (args, opts = {}) => {
    const env = { ...process.env, HERDR_APP_HOME: home };
    try {
      if (opts.detach) {
        Bun.spawn([...cmd, ...args], { env, stdio: ["ignore", "ignore", "ignore"] }).unref();
        return { code: 0, out: "" };
      }
      const p = Bun.spawn([...cmd, ...args], {
        env,
        stdout: "pipe",
        stderr: "pipe",
        timeout: callMs,
      });
      const [out, err, code] = await Promise.all([
        new Response(p.stdout).text(),
        new Response(p.stderr).text(),
        p.exited,
      ]);
      return { code, out: `${out}${err}`.trim() };
    } catch (e) {
      return { code: 127, out: String(e) };
    }
  };
}

/** Whether Herdr's window answers; a socket the sandbox denies is an error, not "closed". */
async function herdrRunning(o: Required<Options>): Promise<boolean> {
  const { code, out } = await o.herdr(["status"]);
  if (code === 0) return true;
  if (/operation not permitted/i.test(out))
    throw new Error(`cannot reach Herdr (${out}): run the installer outside a sandbox`);
  return false;
}

/** Quits Herdr, which flushes its layout, and waits until its window is gone. */
async function quitHerdr(o: Required<Options>) {
  o.log("Herdr is running: quitting it to install (terminals keep running)");
  // app.quit is macOS only; on Linux closing the window quits.
  await o.herdr(["do", o.platform === "darwin" ? "app.quit" : "window.close"]);
  const until = Date.now() + o.timeoutMs;
  while (await herdrRunning(o)) {
    if (Date.now() >= until) throw new Error("Herdr did not quit; quit it and run again");
    await Bun.sleep(o.pollMs);
  }
}

/** Files Herdr writes into a mod folder itself, at any depth; the sync keeps them. */
const GENERATED = new Set(["gpui-kit.d.ts", "jsconfig.json"]);

async function tree(dir: string, rel = ""): Promise<{ files: string[]; dirs: string[] }> {
  const out = { files: [] as string[], dirs: [] as string[] };
  let entries: import("node:fs").Dirent[];
  try {
    entries = await readdir(join(dir, rel), { withFileTypes: true });
  } catch (e) {
    // Only a missing folder is empty; an unreadable one must not pass as synced.
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return out;
    throw e;
  }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      const sub = await tree(dir, r);
      out.files.push(...sub.files);
      out.dirs.push(...sub.dirs, r);
    } else out.files.push(r);
  }
  return out;
}

/** Makes `to` hold exactly the files of `from`, plus the files Herdr generates. */
async function syncMod(name: string, from: string, to: string, o: Required<Options>) {
  const repo = new Set((await tree(from)).files);
  const installed = await tree(to);
  for (const rel of installed.files) {
    if (repo.has(rel) || GENERATED.has(rel.split("/").at(-1) ?? "")) continue;
    if (o.dryRun) o.log(`would remove mods/${name}/${rel}`);
    else {
      await rm(join(to, rel));
      o.log(`removed mods/${name}/${rel}`);
    }
  }
  if (o.dryRun) {
    o.log(`would copy mods/${name} to ${to}`);
    return;
  }
  // Deepest first; a folder that still holds files refuses and stays.
  for (const rel of installed.dirs) await rmdir(join(to, rel)).catch(() => {});
  await mkdir(to, { recursive: true });
  await cp(from, to, { recursive: true, force: true });
  o.log(`copied mods/${name} to ${to}`);
}

// Only a missing file reads as null: an unreadable one would otherwise be replaced unread (the rename needs only the folder).
async function read(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** What a run writes, per run: each file's text before the run and the text it gets. Later steps read the files as
 *  the run leaves them; a real run writes them all at its end (writeAll), a dry run only says so. */
const planned = new WeakMap<object, Map<string, { before: string | null; text: string }>>();
function plan(o: Required<Options>) {
  const p = planned.get(o) ?? new Map();
  planned.set(o, p);
  return p;
}
/** A file as this run leaves it. */
async function current(o: Required<Options>, path: string) {
  return plan(o).get(path)?.text ?? (await read(path));
}

/** Plans text for a file when it differs from `before`, what the run read. */
function update(path: string, before: string | null, text: string, o: Required<Options>) {
  if (before === text) return;
  const p = plan(o);
  p.set(path, { before: p.has(path) ? p.get(path).before : before, text });
  if (o.dryRun) o.log(`would write ${path}`);
}

/** Writes text in full to a sibling of the file a path resolves to, with its mode, then renames it over that file: an
 *  interrupted write leaves the old file whole, and a symlink stays a symlink. */
async function writeAtomic(path: string, text: string) {
  const real = await realpath(path).catch(() => path);
  const mode = await stat(real).then(
    (s) => s.mode & 0o7777,
    () => null,
  );
  const tmp = join(dirname(real), `.${basename(real)}.tmp`);
  try {
    await writeFile(tmp, text);
    if (mode !== null) await chmod(tmp, mode);
    await rename(tmp, real);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

/** Writes what the run planned, keys.json first, refusing a file that changed since it was read; a failed write puts
 *  back every file this run already wrote, so Herdr starts again on the layouts and keys it had. */
async function writeAll(o: Required<Options>, written: string[]) {
  const keysPath = join(o.home, "keys.json");
  const files = [...plan(o)].sort(([a], [b]) => Number(b === keysPath) - Number(a === keysPath));
  const done: [string, string | null][] = [];
  try {
    for (const [path, { before, text }] of files) {
      if ((await read(path)) !== before)
        throw new Error(`${path} changed while installing; run again`);
      await mkdir(dirname(path), { recursive: true });
      await writeAtomic(path, text);
      done.push([path, before]);
      written.push(path);
      o.log(`wrote ${path}`);
    }
  } catch (e) {
    for (const [path, before] of done.reverse()) {
      await (before === null ? rm(path) : writeAtomic(path, before)).then(
        () => o.log(`put back ${path}`),
        (err) => o.log(`could not put back ${path} (${err}): restore it by hand`),
      );
    }
    throw e;
  }
}

export async function install(options: Options = {}) {
  const home =
    options.home ?? process.env.HERDR_APP_HOME ?? join(homedir(), ".config", "herdr-app");
  const o: Required<Options> = {
    home,
    from: options.from ?? "main",
    dryRun: options.dryRun ?? false,
    log: options.log ?? ((line) => console.log(line)),
    herdr: options.herdr ?? herdrApp(home),
    platform: options.platform ?? process.platform,
    pollMs: options.pollMs ?? 200,
    timeoutMs: options.timeoutMs ?? 15_000,
    helper: options.helper ?? true,
    fetch: options.fetch ?? fetch,
    arch: options.arch ?? process.arch,
    pins: options.pins ?? PINS,
  };
  // fileURLToPath, not .pathname: an unpacked release may sit in a path with spaces.
  const repo = fileURLToPath(new URL("..", import.meta.url));
  const { version } = JSON.parse(await readFile(join(repo, "mods", "bakers", "mod.json"), "utf8"));
  o.log(`${o.dryRun ? "would install" : "installing"} bakers ${version}`);

  // Download and check the helper first: a failure here changes nothing and quits nothing.
  const helper = o.helper ? await prepareHelper(o) : undefined;
  const running = await herdrRunning(o);
  if (!running || o.dryRun) {
    if (running) o.log("would quit Herdr, install and start it again");
    return installFiles(o, repo, String(version), helper);
  }
  await quitHerdr(o);
  try {
    return await installFiles(o, repo, String(version), helper);
  } finally {
    const start = await o.herdr([], { detach: true });
    o.log(
      start.code === 0
        ? "started Herdr again"
        : `could not start Herdr (${start.out}): run herdr-app`,
    );
  }
}

/** True when both texts parse to the same JSON: a reformatted copy is ours, not an edit. */
function sameJson(a: string, b: string): boolean {
  try {
    return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b));
  } catch {
    return false;
  }
}

/**
 * Copies a file the person may edit: written when absent, equal as JSON or still as the last
 * install left it,
 * otherwise kept and reported. `sums` holds the SHA-256 of what the last install wrote.
 */
async function place(
  rel: string,
  text: string,
  sums: Record<string, string>,
  kept: string[],
  o: Required<Options>,
) {
  const path = join(o.home, rel);
  const before = await read(path);
  const want = sha(text);
  if (
    before !== null &&
    sha(before) !== want &&
    sha(before) !== sums[rel] &&
    !sameJson(before, text)
  ) {
    kept.push(rel);
    o.log(`kept your ${rel}: it changed since the last install`);
    return;
  }
  sums[rel] = want;
  update(path, before, text, o);
}

/**
 * Points the person's Bakery layouts at the bakers mod in place: layouts/bakery.json when the install kept
 * it as customised (its sum stays unrecorded, so the next install keeps it again), and every other layout
 * with a block of a legacy Bakery mod; the prototype's flockbook.json is never touched. A symlinked layout
 * is written through its link. Returns the key sections of the Bakery layouts: layout:bakery and
 * layout:<name> of each layout that mounts the Bakery shell after this run, migrated now or before.
 */
async function migrateLayouts(o: Required<Options>, keptBakery: boolean) {
  const sections = ["layout:bakery"];
  const dir = join(o.home, "layouts");
  const names = (await readdir(dir, { withFileTypes: true }))
    // A dotfile tool may link the layout in, and the write goes through the link; never a pipe or a socket.
    .filter((e) => (e.isFile() || e.isSymbolicLink()) && e.name.endsWith(".json"))
    .map((e) => e.name)
    .filter((n) => n !== "flockbook.json" && (n !== "bakery.json" || keptBakery));
  for (const name of names.sort()) {
    const path = join(dir, name);
    const before = await current(o, path);
    let parsed: unknown;
    try {
      parsed = JSON.parse(before ?? "");
    } catch {
      continue; // not JSON: Herdr cannot load it either, and it stays as it is
    }
    const { layout, changed, unknown } = migrateBakeryLayout(parsed);
    if (name !== "bakery.json" && mountsBakeryShell(layout))
      sections.push(`layout:${name.slice(0, -".json".length)}`);
    if (unknown.length)
      o.log(`kept in your layouts/${name}: ${unknown.join(", ")}, no bakers view draws it`);
    if (!changed) continue;
    update(path, before, `${JSON.stringify(layout, null, 2)}\n`, o);
    o.log(
      `${o.dryRun ? "would migrate" : "migrated"} your layouts/${name}: ${changed} blocks use the bakers mod`,
    );
  }
  return sections;
}

/** Where `name` is still named: a layout block with `mod: name`, a key in its `mod:` section or bound to it. */
async function references(o: Required<Options>, keys: Record<string, unknown>, name: string) {
  const out: string[] = [];
  const dir = join(o.home, "layouts");
  type Node = { id?: string; content?: { mod?: unknown }; children?: Node[] } | null;
  const blocks = (node: Node, file: string) => {
    if (node?.content?.mod === name) out.push(`layouts/${file} block ${node.id}`);
    for (const c of node?.children ?? []) blocks(c, file);
  };
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (!(e.isFile() || e.isSymbolicLink()) || !e.name.endsWith(".json")) continue;
    try {
      blocks(JSON.parse((await current(o, join(dir, e.name))) ?? ""), e.name);
    } catch {
      // not JSON: Herdr cannot load it either
    }
  }
  for (const [section, bindings] of Object.entries(keys)) {
    if (!bindings || typeof bindings !== "object") continue;
    for (const [chord, b] of Object.entries(bindings))
      if (
        section === `mod:${name}` ||
        b === `mod.open:${name}` ||
        (typeof b === "string" && b.startsWith(`${name}.`))
      )
        out.push(`keys.json ${section} ${chord}`);
  }
  return out;
}

/**
 * Removes each retired mod an older install left, also when a layout or key still names it (Herdr then shows
 * its missing-mod state): every such reference is named first. A linked mod loses only its link.
 */
async function retire(o: Required<Options>, keys: Record<string, unknown>) {
  for (const name of RETIRED) {
    const path = join(o.home, "mods", name);
    if (!(await lstat(path).catch(() => null))) continue;
    for (const ref of await references(o, keys, name))
      o.log(`${ref} still names the retired mods/${name}`);
    if (!o.dryRun) await rm(path, { recursive: true, force: true });
    o.log(
      `${o.dryRun ? "would remove" : "removed"} mods/${name}: retired, the bakers mod serves the Bakery`,
    );
  }
}

async function installFiles(
  o: Required<Options>,
  repo: string,
  version: string,
  helper?: Awaited<ReturnType<typeof prepareHelper>>,
) {
  const written: string[] = [];
  const kept: string[] = [];
  // keys.json first: one that does not parse stops the install before anything changes.
  const keysPath = join(o.home, "keys.json");
  const keysBefore = await read(keysPath);
  let keysParsed: Record<string, unknown>;
  try {
    keysParsed = keysBefore ? JSON.parse(keysBefore) : {};
  } catch (e) {
    throw new Error(`${keysPath} does not parse (${e}): fix it and run again; nothing was changed`);
  }
  for (const mod of MODS) {
    const to = join(o.home, "mods", mod);
    await syncMod(mod, join(repo, "mods", mod), to, o);
    if (!o.dryRun) written.push(to);
  }

  const source = await read(join(o.home, "layouts", `${o.from}.json`));
  if (source === null)
    throw new Error(`no layouts/${o.from}.json in ${o.home}: start Herdr once first`);
  const target = join(o.home, "layouts", "bakers.json");
  const layout = `${JSON.stringify(bakersLayout(JSON.parse(source)), null, 2)}\n`;
  update(target, await read(target), layout, o);

  const manifestPath = join(o.home, "bakers-install.json");
  const manifestBefore = await read(manifestPath);
  const sums: Record<string, string> = manifestBefore ? JSON.parse(manifestBefore) : {};
  for (const rel of ["layouts/bakery.json", ...THEMES.map((t) => `themes/${t}.json`)])
    await place(rel, await readFile(join(repo, rel), "utf8"), sums, kept, o);
  if (!o.dryRun) update(manifestPath, manifestBefore, `${JSON.stringify(sums, null, 2)}\n`, o);
  const sections = await migrateLayouts(o, kept.includes("layouts/bakery.json"));

  const bakeryKeys = JSON.parse(await readFile(join(repo, "layouts", "bakery.keys.json"), "utf8"));
  const migrated = migrateBakeryKeys(keysParsed, sections);
  for (const { section, chord, from, to } of migrated.changed) {
    const outside = !sections.includes(section) && from === "mod.open:bakers-switcher";
    o.log(
      `${o.dryRun ? "would migrate" : "migrated"} your key: ${section} ${chord} ${from} → ${to}${outside ? " (the switcher opens only in a Bakery layout now)" : ""}`,
    );
  }
  const { keys, conflicts } = mergeKeys(migrated.keys, bakeryKeys);
  for (const c of conflicts) o.log(`kept your key: ${c}`);
  // The switcher's own section has no bakers scope (plan map M3): its old defaults go with the mod.
  if (Bun.deepEquals(keys[SWITCHER_SECTION], LEGACY_BAKERY_KEYS[SWITCHER_SECTION]))
    delete keys[SWITCHER_SECTION];
  const keysText = `${JSON.stringify(keys, null, 2)}\n`;
  if (keysBefore === null || JSON.stringify(keysParsed) !== JSON.stringify(keys))
    update(keysPath, keysBefore, keysText, o);
  if (!o.dryRun) await writeAll(o, written);
  await retire(o, keys);

  if (helper) await installHelper(o.home, { ...o, prepared: helper });

  if (!o.dryRun) o.log('the bakery layout: layout.switch {"name": "bakery"} (cmd-shift-L)');
  o.log(
    `${
      o.dryRun
        ? "dry run: nothing written"
        : 'done: switch with layout.switch {"name": "bakers"} (cmd-shift-L)'
    } (bakers ${version})`,
  );
  return { written, conflicts, kept, version };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--from");
  try {
    await install({
      dryRun: args.includes("--dry-run"),
      helper: !args.includes("--no-helper"),
      from: at >= 0 ? args[at + 1] : undefined,
    });
  } catch (e) {
    console.error(`install:herdr: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
