// runner/checkout: the checkouts of a project that Herdr reaches, which are the folders of your own
// runners there, online or not, and why there is none. For Open as space (operations/space.js).
import { home } from "herdr";
import { classify } from "../core/errors.js";
import { UNKNOWN_USER } from "../machine/model.js";
import { connectionTo, machineOf } from "../machine/state.js";
import { getRunners } from "./store.js";

/**
 * @typedef {{ folder: string, herdr: string | null, machine: string, name: string }} Checkout
 *   folder: normalized; herdr: the machine's name in Herdr, null for this computer; machine: its
 *   name for a person; name: the project's
 */

/** A folder as two spellings of it compare: no trailing slash, and ~ on this computer as the home
 *  folder. Symlinks, and ~ elsewhere, would need a command there and stay as they are.
 *  @param {string} folder @param {string | null} herdr @returns {string} */
export function normalized(folder, herdr) {
  const full = herdr === null ? folder.replace(/^~(?=\/|$)/, () => home()) : folder;
  return full.replace(/\/+$/, "") || "/";
}

/** Your own runners in the project. @param {string} project */
function own(project) {
  const { runners, me } = getRunners();
  return me ? runners.filter((r) => r.project?.uuid === project && r.owner?.uuid === me.uuid) : [];
}

/** @param {string} a @param {string} b */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The project's checkouts that Herdr reaches, each folder of a machine once: this computer first,
 *  then by machine, then by folder. @param {string} project @returns {Checkout[]} */
export function checkoutsOf(project) {
  /** @type {Map<string, Checkout>} */
  const found = new Map();
  for (const r of own(project)) {
    const c = connectionTo(r.machine);
    if (!r.folder || c?.state !== "connected") continue;
    const herdr = c.herdr ?? null;
    const folder = normalized(r.folder, herdr);
    found.set(JSON.stringify([herdr, folder]), {
      folder,
      herdr,
      machine: herdr === null ? "This computer" : (machineOf(r.machine)?.name ?? herdr),
      name: r.project?.name ?? "",
    });
  }
  return [...found.values()].sort(
    (a, b) =>
      Number(a.herdr !== null) - Number(b.herdr !== null) ||
      compare(a.machine.toLowerCase(), b.machine.toLowerCase()) ||
      compare(a.herdr ?? "", b.herdr ?? "") ||
      compare(a.folder, b.folder),
  );
}

/** The folders of your own runners on this computer, of every project, each once. @returns {string[]} */
export function localFolders() {
  const { runners, me } = getRunners();
  /** @type {Set<string>} */
  const found = new Set();
  for (const r of me ? runners : []) {
    if (!r.folder || r.owner?.uuid !== me?.uuid) continue;
    const c = connectionTo(r.machine);
    if (c?.state === "connected" && c.herdr === null) found.add(normalized(r.folder, null));
  }
  return [...found].sort(compare);
}

/** The one to use without asking: the only one on this computer, else the only one. Null when
 *  there is none or the person has to choose. @param {Checkout[]} checkouts @returns {Checkout | null} */
export function chosen(checkouts) {
  const here = checkouts.filter((c) => c.herdr === null);
  if (here.length === 1) return here[0];
  return checkouts.length === 1 ? checkouts[0] : null;
}

/** Why Herdr reaches no checkout of the project; null when it reaches one. What was read before a
 *  failed read still counts. @param {string} project @returns {string | null} */
export function whyNoCheckout(project) {
  if (checkoutsOf(project).length) return null;
  const { updated, error, me } = getRunners();
  if (error) return `The runners could not be read: ${classify(error)?.message}`;
  if (updated === null) return "Loading the runners…";
  if (!me) return UNKNOWN_USER;
  const mine = own(project);
  if (!mine.length) return "You have no runner in this project";
  const placed = mine.filter((r) => r.folder);
  if (!placed.length) return "The folder of your runner in this project is not known";
  const texts = placed.flatMap((r) => {
    const m = machineOf(r.machine);
    const c = connectionTo(r.machine);
    return m && c ? [`${m.name}: ${c.text}`] : [];
  });
  return texts.length
    ? [...new Set(texts)].sort((a, b) => compare(a.toLowerCase(), b.toLowerCase())).join("; ")
    : "The machine of your runner in this project is not known";
}
