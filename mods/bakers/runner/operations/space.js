// runner/operations/space: opening a row of the modal Spaces as a Herdr space: the space of its
// folder is shown, or made when there is none. The app never closes a space: bakers does.
import { exec, notify, run, spaces, window } from "herdr";
import { bringTerminals, isDetail, showTerminals } from "../../core/front.js";
import { connectionTo } from "../../machine/state.js";
import { connectionTexts, normalized } from "../presenter/spaces.js";

/** @typedef {import("../presenter/spaces.js").SpaceRow} SpaceRow */

const CHECK_MS = 15_000;
/** The rows being opened: since when, and whether Herdr was already told to make the space.
 *  @type {Map<string, { since: number, making: boolean }>} */
const pending = new Map();
/** @param {SpaceRow} row */
const keyOf = ({ at, folder }) => `${at}|${folder}`;

/** Why the row cannot be opened again just now, null when it can: a second space would come of a
 *  second click, also between the command and the moment Herdr lists the space. A check asks twice at
 *  most; one older than that ended with its copy, and a space that is not there by then was refused.
 *  @param {SpaceRow} row @returns {string | null} */
export function whyBusy(row) {
  const key = keyOf(row);
  const p = pending.get(key);
  if (p && (Date.now() - p.since >= 2 * CHECK_MS || (p.making && spaceOf(row))))
    pending.delete(key);
  const now = pending.get(key);
  if (!now) return null;
  return now.making ? "The space is being made…" : "The folder is being checked…";
}

/** The Herdr space of the row: the one with its machine and folder, whatever its name; the active
 *  one of several. @param {SpaceRow} row */
export function spaceOf({ herdr, folder }) {
  // a space without a folder starts in its machine's home
  const found = spaces().filter(
    (s) => s.machine === herdr && normalized(s.folder || "~", s.machine) === folder,
  );
  return found.find((s) => s.active) ?? found[0] ?? null;
}

/** Runs a command on the folder, on its machine; only a shell there knows what ~ is.
 *  @param {string[]} words @param {string} folder @param {string | null} herdr */
const ask = ([cmd, ...args], folder, herdr) =>
  /^~(\/|$)/.test(folder)
    ? exec("sh", ["-c", `${[cmd, ...args].join(" ")} "$HOME$1"`, "sh", folder.slice(1)], {
        on: herdr,
        timeout: CHECK_MS,
      })
    : exec(cmd, [...args, folder], { on: herdr, timeout: CHECK_MS });

/** Why the folder cannot be opened, asked on its machine; null when it is there.
 *  @param {string} folder @param {string | null} herdr @returns {Promise<string | null>} */
async function whyNoFolder(folder, herdr) {
  if (herdr === null && window()?.platform === "windows") return null; // no `test`: Herdr says it
  const unknown = (/** @type {string} */ why) => `The folder could not be checked: ${why}`;
  try {
    const r = await ask(["test", "-d"], folder, herdr);
    if (r.code === 0) return null;
    if (r.code !== 1) return unknown(r.stderr.trim() || `test ended with ${r.code}`);
    // `test` says the same of a folder one may not see: another person's, for one
    const ls = await ask(["env", "LC_ALL=C", "ls", "-d"], folder, herdr);
    if (ls.code === 0 || /No such file|Not a directory/i.test(ls.stderr))
      return `The folder is gone: ${folder}`;
    return unknown(ls.stderr.trim() || `ls ended with ${ls.code}`);
  } catch (/** @type {any} */ e) {
    return unknown(e?.message ?? String(e));
  }
}

/** Shows the row's space, or makes it. Its machine and folder are looked at again: since the row was
 *  drawn either may have gone. Nothing while that is under way already.
 *  @param {SpaceRow} row @param {() => void} [opening] called before a space is shown or made, not
 *  when it is refused */
export async function showSpace(row, opening) {
  if (whyBusy(row)) return;
  const key = keyOf(row);
  const own = { since: Date.now(), making: false };
  pending.set(key, own);
  try {
    if (await openSpace(row, opening)) Object.assign(own, { since: Date.now(), making: true });
  } finally {
    if (!own.making && pending.get(key) === own) pending.delete(key);
  }
}

/** @param {SpaceRow} row @param {() => void} [opening]
 *  @returns {Promise<boolean | void>} whether Herdr was told to make a space */
async function openSpace(row, opening) {
  const { at, herdr, machine, folder, name } = row;
  const refuse = (/** @type {string} */ body) =>
    void notify({ title: "No space opened", body, level: "warning" });
  if (folder === null) return refuse(row.reason ?? "");
  const why =
    connectionTo(at)?.state === "connected"
      ? await whyNoFolder(folder, herdr)
      : connectionTexts([at]) || `${machine}: its connection is not known`;
  if (why) return refuse(why);
  const space = spaceOf(row);
  if (!space && row.reason) return refuse(row.reason);
  opening?.();
  // Herdr tells no change when the space is the active one already. One that is made comes with a tab of its own.
  if (space) bringTerminals();
  else if (isDetail()) showTerminals();
  // run() answers nothing: what Herdr refuses it shows itself, as a toast.
  if (space) run("space.select", { id: space.id });
  // Always with the machine, "" for this computer: without it Herdr takes the active space's.
  else run("space.new", { name, folder, machine: herdr ?? "" });
  return !space;
}

export const _resetForTests = () => pending.clear();
