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
  return { ok: false, ...e, as };
}

/**
 * herdr-core's answer, or why an entry is down, as a reason the user can act on.
 * @param {{ kind: string | null, message: string | null, hint?: string }} said kind: an error's
 *   kind or an entry's state @param {Address | null} address
 * @param {string | null} name the entry's
 */
export function wordsOf({ kind, message, hint = "" }, address, name) {
  const text = message?.trim() ?? "";
  if (/host key verification failed/i.test(text))
    return "Its host key is not the one the private network reports";
  if (kind === "needs_login")
    return address ? `It does not let you in as ${address.user}` : text || "It does not let you in";
  if (kind === "needs_update")
    return `Its herdr-core is too old.${name ? ` Run: hc machine update ${name}` : ""}`;
  if (address && /--install\b/.test(`${text} ${hint}`)) {
    const port = address.port === null ? "" : `:${address.port}`;
    return `herdr-core is not installed there. Run: hc machine add ${address.user}@${address.host}${port} --install`;
  }
  return text || "Herdr cannot reach it";
}
