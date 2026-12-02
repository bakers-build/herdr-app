// Calls the sidecar (docs/protocol.md): one command per exec, JSON Lines back.
import { exec, appHome } from "herdr";

export const PROTOCOL = 1;
export const sidecarPath = () => `${appHome()}/flockbook/bin/flockbook-modfeed`;
export const cachePath = () => `${appHome()}/flockbook/cache.json`;

/** @typedef {{ header: Record<string, any> | null, end: Record<string, any> | null, error: { code: string, message: string } | null, lines: Record<string, any>[] }} Answer */

// Splits an answer into its header, end, error and the lines between. Unknown types stay in `lines`.
/** @param {unknown} stdout @returns {Answer} */
export function parseAnswer(stdout) {
  /** @type {Answer} */
  const out = { header: null, end: null, error: null, lines: [] };
  for (const raw of String(stdout || "").split("\n")) {
    if (!raw.trim()) continue;
    let o;
    try {
      o = JSON.parse(raw);
    } catch {
      continue;
    }
    if (o.type === "header") out.header = o;
    else if (o.type === "end") out.end = o;
    else if (o.type === "error") out.error = o;
    else out.lines.push(o);
  }
  return out;
}

// Runs one command. Always resolves: a broken or missing sidecar comes back as `error`.
// Every call names this app's home (--home), so the helper follows the same flockbook/config.json. It goes
// last, and the helper reads the last --home, so a text that says "--home" is not taken for it.
/** @param {string} cmd @param {string[]} [args] @returns {Promise<Answer>} */
export async function call(cmd, args = []) {
  const argv = [cmd, ...args, "--home", appHome()];
  let r;
  try {
    r = await exec(sidecarPath(), argv);
  } catch (e) {
    return {
      header: null,
      end: null,
      lines: [],
      error: { code: "no-sidecar", message: `The Flockbook sidecar could not start (${e}).` },
    };
  }
  const a = parseAnswer(r?.stdout);
  if (!a.header || !a.end) {
    const why = (r && (r.stderr || "").trim()) || `exit ${r ? r.code : "?"}`;
    a.error = a.error || {
      code: r && r.code === 127 ? "no-sidecar" : "sidecar",
      message: `The Flockbook sidecar did not answer: ${why}`,
    };
    return a;
  }
  if (a.header.protocol !== PROTOCOL) {
    a.error = {
      code: "protocol",
      message: `The sidecar speaks protocol ${a.header.protocol}; this mod needs ${PROTOCOL}. Update both together.`,
    };
  }
  return a;
}

// The commands this sidecar has (its `version` line), asked once. A failed lookup is tried again next time.
// Older helpers have fewer: the mod hides what a missing command would do.
/** @type {Promise<Set<string> | null> | null} */
let known = null;
/** @param {string} name */
export function hasCommand(name) {
  if (!known) {
    known = call("version").then((r) => {
      if (r.error) {
        known = null;
        return null;
      }
      return new Set(r.lines.find((l) => l.type === "version")?.commands ?? []);
    });
  }
  return known.then((set) => Boolean(set?.has(name)));
}
// For tests: forget the answer.
export const forgetCommands = () => {
  known = null;
};
