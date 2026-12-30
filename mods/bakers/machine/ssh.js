// machine/ssh: the bakers machines in the user's ssh setup, where Herdr's own "Add a machine" finds
// them. ~/.ssh/bakers-machines is the mod's file, one host per machine. ~/.ssh/config is the user's:
// the mod only ever puts one line on top of it, and only when asked to (addLine).
import { exec, home, readTextFile, setShared, shared, window, writeTextFile } from "herdr";
import { goneHost, namesIn, sshHosts } from "./address.js";

export const LINE = "Include bakers-machines";
const HEADER =
  "# Written by the bakers mod of Herdr from your bakers machines: changes are lost.\n";

const configPath = () => `${home()}/.ssh/config`;
const hostsPath = () => `${home()}/.ssh/bakers-machines`;

/** Runs a line of sh on a path ($0). @param {string} script @param {string} path */
const sh = (script, path) => exec("sh", ["-c", script, path]);
const windows = () => window()?.platform === "windows";

/** Makes a missing file, for the user alone: ssh refuses a config that others may write, and Herdr
 *  makes files by the umask. @param {string} path @returns {Promise<string | null>} what
 *  writeTextFile then expects in it */
async function make(path) {
  if (windows()) return null;
  const r = await sh('umask 077; mkdir -p "$(dirname "$0")" && set -C && : > "$0"', path);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `${path} could not be made`);
  return "";
}

/** The name of each machine in the mod's file, by uuid in lower case; empty before it was read.
 *  @returns {Record<string, string>} */
export const hostNames = () =>
  /** @type {Record<string, string>} */ (shared("bakers.sshNames") ?? {});

/** Brings the mod's file in line with the machines. The file is also what remembers their names. No
 *  machine at all may be an odd answer, and a server may not say any address: both change nothing.
 *  @param {import("./model.js").Machine[]} machines */
export async function writeHosts(machines) {
  if (!machines.some((m) => m.address !== undefined)) return;
  const path = hostsPath();
  const old = await readTextFile(path);
  const before = namesIn(old ?? "");
  const hosts = [...sshHosts(machines, before).values()];
  const here = new Set(hosts.map((h) => h.name));
  // the gone ones first: above every Host they cannot be read as part of one
  const gone = Object.entries(before).filter(([, name]) => !here.has(name));
  const blocks = [
    ...gone.map(([uuid, name]) => goneHost(uuid, name)),
    ...hosts.map((h) => h.block),
  ];
  const text = [HEADER, ...blocks].join("\n");
  if (old !== text && (old !== null || blocks.length))
    await writeTextFile(path, text, old ?? (await make(path)));
  const names = namesIn(text);
  if (JSON.stringify(names) !== JSON.stringify(hostNames())) setShared("bakers.sshNames", names);
}

/** Whether a config includes the mod's file for every host: below a Host or Match the line would
 *  belong to that one. @param {string} text */
function includes(text) {
  for (const raw of text.split("\n")) {
    const [, key, value] = /^([^\s#=]+)\s*=?\s*(.*)$/.exec(raw.trim()) ?? [];
    if (!key) continue;
    if (/^(host|match)$/i.test(key)) return false;
    if (!/^include$/i.test(key)) continue;
    const files = value.split(/\s+/).map((f) => f.replace(/^"|"$/g, ""));
    if (files.some((f) => ["bakers-machines", "~/.ssh/bakers-machines", hostsPath()].includes(f)))
      return true;
  }
  return false;
}

/** Whether the line is in the user's config; false also when it cannot be read. */
export async function hasLine() {
  try {
    return includes((await readTextFile(configPath())) ?? "");
  } catch {
    return false;
  }
}

/** Puts the line on top of the user's config; the rest stays as it is. A config that is a link, or
 *  cannot be read or written, is left alone: the error says what to do by hand. */
export async function addLine() {
  const path = configPath();
  try {
    const old = await readTextFile(path);
    if (includes(old ?? "")) return;
    if (!windows() && (await sh('[ -L "$0" ]', path)).code === 0)
      throw new Error("~/.ssh/config is a link to another file");
    await writeTextFile(path, `${LINE}\n${old ?? ""}`, old ?? (await make(path)));
  } catch (/** @type {any} */ e) {
    const why = String(e?.message ?? e).replace(/\.$/, "");
    throw new Error(`${why}. Put this line at the top of it yourself: ${LINE}`);
  }
}
