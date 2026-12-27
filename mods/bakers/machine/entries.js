// machine/entries: Herdr's own list of machines, read and changed through `hc machine`: the only
// place that does. herdr-core refuses a second entry for a core it knows and names the first.
import { hc } from "herdr";

/** @typedef {import("./address.js").Address} Address */
/**
 * @typedef {{ name: string, target: string, via: boolean, id: string | null, state: string | null,
 *   why: string | null }} Entry
 *   target: the ssh target, or the whole command when via; id: the core's own, the same under any
 *   name; why: ssh's last words while it is down
 * @typedef {{ ok: false, kind: string, message: string, hint: string, as: string | null }} Refusal
 *   as: the entry that core is already added as
 */

/** @param {{ code: number, stdout: string, stderr: string }} r @returns {{ kind: string, message: string, hint: string }} */
function errorOf(r) {
  const text = r.stderr.trim() || r.stdout.trim();
  try {
    const e = JSON.parse(text)?.error;
    if (e?.message)
      return { kind: e.kind ?? "failed", message: String(e.message), hint: String(e.hint ?? "") };
  } catch {
    // its own words
  }
  return { kind: "failed", message: text || `hc ended with ${r.code}`, hint: "" };
}

/** @param {string[]} args */
async function run(args) {
  const r = await hc(["machine", ...args]);
  if (r.code !== 0) throw new Error(errorOf(r).message);
  return r;
}

/** Every machine Herdr has; throws when they could not be read. @returns {Promise<Entry[]>} */
export async function listEntries() {
  const read = JSON.parse((await run(["ls", "--json"])).stdout);
  const rows = Array.isArray(read) ? read : read?.machines;
  if (!Array.isArray(rows)) throw new Error("hc machine ls answered without a list");
  return rows.map((m) => ({
    name: m.name,
    target: String(m.target ?? ""),
    via: Boolean(m.via),
    id: m.id ?? null,
    state: m.state ?? null,
    why: m.why ?? null,
  }));
}

/** @param {string} name */
export const removeEntry = async (name) => void (await run(["rm", name]));
/** @param {string} name @param {string} to */
export const renameEntry = async (name, to) => void (await run(["rename", name, to]));

/** A message of herdr-core without the target it names the machine by: the mod's is a whole command.
 *  @param {string} message @param {string} target */
function without(message, target) {
  if (!target) return message;
  const cannot = `cannot reach ${target}: `;
  if (message.startsWith(cannot)) return message.slice(cannot.length);
  const rest = message.startsWith(target) ? `It${message.slice(target.length)}` : message;
  return rest.replaceAll(target, "the machine");
}

/** Adds a machine by its command; herdr-core dials it first. @param {string} name @param {string} via
 *  @returns {Promise<{ ok: true } | Refusal>} */
export async function addEntry(name, via) {
  let e;
  try {
    const r = await hc(["machine", "add", "--name", name, "--via", via, "--json"]);
    if (r.code === 0) return { ok: true };
    e = errorOf(r);
  } catch (/** @type {any} */ x) {
    e = { kind: "failed", message: String(x?.message ?? x), hint: "" };
  }
  const as =
    /already added as (\S+)$/.exec(e.message)?.[1] ??
    /answers as (\S+)'s core/.exec(e.message)?.[1] ??
    null;
  return { ok: false, ...e, message: without(e.message, via), as };
}

/**
 * herdr-core's answer, or why an entry is down, as a reason the user can act on.
 * @param {{ kind: string | null, message: string | null, target?: string }} said kind: an error's
 *   kind or an entry's state; target: the entry's, which herdr-core puts in its messages
 * @param {Address | null} address @param {string | null} name the entry's; null: there is none
 */
export function wordsOf({ kind, message, target = "" }, address, name) {
  const text = without(message?.trim() ?? "", target);
  if (/host key verification failed/i.test(text))
    return "Its host key is not the one the private network reports";
  if (kind === "needs_login")
    return address ? `It does not let you in as ${address.user}` : text || "It does not let you in";
  // both commands copy this computer's herdr-core there
  const port = address?.port ? `:${address.port}` : "";
  const to = address && `hc machine add ${address.user}@${address.host}${port} --install`;
  const install = name ? `hc machine update ${name}` : to;
  const run = install ? `. Run: ${install}` : "";
  if (kind === "needs_update" || kind === "incompatible") return `Its herdr-core is too old${run}`;
  // an entry that is down has no kind for it, only the message
  if (kind === "hc_missing" || /^hc is not installed on /.test(text))
    return `herdr-core is not installed there${run}`;
  return text || "Herdr cannot reach it";
}
