// machine/store: the bakers machines Herdr does not have, and adding one by a click. After each load
// the window task brings the ssh hosts in line (ssh.js) and reads what Herdr has. A click only asks
// (request): Herdr ends a closed copy's tasks, so the other window task runs `hc machine add`. Every
// change moves shared bakers.machineAdds, so every copy redraws. Without a click nothing is added to
// Herdr's machines, and nothing is ever removed.
import { checking, hc, notify, setShared, shared } from "herdr";
import { perform } from "../core/actions.js";
import { sshHosts } from "./address.js";
import { addLine, hasLine, hostNames, LINE, writeHosts } from "./ssh.js";
import { connectionTo, getMachines, identitiesAsked, machineOf } from "./state.js";

/** @typedef {{ at: number | null, error: string | null }} Add at: when it began, null before */

/** Longer than Herdr's own limit for hc: the copy that ran it is gone and never answers. */
const GIVE_UP_MS = 60_000;

/** The list last followed. @type {import("./model.js").Machine[] | null} */
let followed = null;
/** Whether the line is in the user's ssh config; null before it was read. @type {boolean | null} */
let line = null;
/** What Herdr's machines are reached by. @type {Set<string>} */
let targets = new Set();
/** By machine. @type {Map<string, Add>} */
let adds = new Map();
let touched = 0;

export function _resetForTests() {
  followed = null;
  line = null;
  targets = new Set();
  adds = new Map();
  touched = 0;
}

const touch = () => setShared("bakers.machineAdds", ++touched);

/** @param {string} uuid */
const hostOf = (uuid) => sshHosts(getMachines().machines, hostNames()).get(uuid)?.name;

async function readTargets() {
  const r = await hc(["machine", "ls", "--json"]);
  const all = /** @type {{ target?: string }[]} */ (JSON.parse(r.stdout).machines ?? []);
  targets = new Set(all.map((m) => m.target ?? ""));
}

/** The window task: once per load of the machines. What fails is tried again with the next one. */
export async function follow() {
  const { machines, updated } = getMachines();
  if (checking() || updated === null || machines === followed) return;
  followed = machines;
  await Promise.allSettled([
    writeHosts(machines),
    readTargets(),
    hasLine().then((has) => {
      line = has;
    }),
  ]);
  touch();
}

/**
 * What adds a machine (cmd-K); null when Herdr has it, it is this computer, it has no usable
 * address, or that is not known yet.
 * @param {string | null | undefined} uuid
 */
export function offer(uuid) {
  shared("bakers.machineAdds");
  const m = machineOf(uuid);
  if (!m || followed === null || !identitiesAsked()) return null;
  const host = hostOf(m.uuid);
  if (!host || targets.has(host) || connectionTo(m.uuid)?.herdr !== undefined) return null;
  const add = adds.get(m.uuid);
  return {
    uuid: m.uuid,
    name: m.name,
    label: `Add ${m.name} to Herdr`,
    busy: Boolean(add && add.error === null),
    error: add?.error ?? null,
  };
}

/** Every machine that can be added. */
export const offers = () =>
  getMachines()
    .machines.map((m) => offer(m.uuid))
    .filter((o) => o !== null);

/** Whether the ssh config still lacks the line, with machines to show. */
export const lineMissing = () => line === false && sshHosts(getMachines().machines).size > 0;

/** Puts the line into the ssh config: only from the dialog that shows it. */
export async function allow() {
  await addLine();
  line = true;
}

/** The row was chosen: asks for the line first when it is missing. @param {string} uuid */
export function request(uuid) {
  if (line !== true) return perform(["form.open", "machine-include", { machine: uuid }]);
  if (adds.get(uuid)?.error === null) return;
  adds.set(uuid, { at: null, error: null });
  touch();
}

/** What hc said went wrong: its JSON line, else its last words.
 *  @param {{ code: number, stdout: string, stderr: string }} r */
function reasonOf(r) {
  const lines = `${r.stdout}\n${r.stderr}`.split("\n").filter((l) => l.trim());
  try {
    const { message, hint } = JSON.parse(lines.find((l) => l.startsWith("{")) ?? "").error;
    return hint ? `${message} (${hint})` : String(message);
  } catch {
    return lines.at(-1)?.trim() ?? `hc ended with ${r.code}`;
  }
}

/** Adds the machine. @param {string} uuid @returns {Promise<string | null>} why it failed */
async function run(uuid) {
  try {
    await writeHosts(getMachines().machines);
    const host = hostOf(uuid); // now: the file decides the name
    if (!host) return "bakers has no usable address for it";
    line = await hasLine();
    if (!line) return `~/.ssh/config does not have the line ${LINE} at its top`;
    const r = await hc(["machine", "add", host, "--json"]);
    if (r.code !== 0) return reasonOf(r);
    targets.add(host);
    return null;
  } catch (/** @type {any} */ e) {
    return String(e?.message ?? e);
  }
}

/** The palette it was asked in is gone by then. @param {string} uuid @param {string | null} error */
function tell(uuid, error) {
  const name = machineOf(uuid)?.name ?? "The machine";
  if (error === null) notify({ title: `${name} was added to Herdr`, level: "success" });
  else notify({ title: `${name} was not added to Herdr`, body: error, level: "error" });
}

/** The window task: starts what was asked for, side by side: a machine may be slow to answer. */
export async function serveAdds() {
  const now = Date.now();
  await Promise.all(
    [...adds].map(async ([uuid, add]) => {
      const finish = (/** @type {string | null} */ error) => {
        if (adds.get(uuid) !== add || add.error !== null) return;
        if (error === null) adds.delete(uuid);
        else add.error = error;
        touch();
        tell(uuid, error);
      };
      if (add.error !== null) return;
      if (add.at === null) {
        add.at = now;
        finish(await run(uuid));
      } else if (now - add.at >= GIVE_UP_MS) finish("Herdr did not answer");
    }),
  );
}
