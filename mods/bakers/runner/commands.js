// runner/commands: what the mod does to a runner: the bakers call that starts or stops it (the
// store runs it, runner/store.js) and the writes of its fields.
import { call, run } from "../core/cli.js";

/** A start waits for the first heartbeat itself. */
const CALL_TIMEOUT = 120_000;

/** One word of a POSIX shell line. @param {string} s */
const word = (s) => (/^[\w./@:=-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`);

/**
 * The call that starts or stops a runner, in its folder: bakers finds the runner by it, and by the
 * variant's name unless it is the default one. On another machine the user's login shell runs it,
 * which has bakers on its PATH.
 * @param {{ folder: string | null, name: string | null }} runner @param {"start" | "stop"} verb
 * @param {string | null} herdr the Herdr machine, null for this computer
 * @returns {{ cmd: string, args: string[], options: { cwd?: string, on?: string, timeout: number } }}
 */
export function runnerCall(runner, verb, herdr) {
  const folder = runner.folder ?? "";
  const args = [
    ...(runner.name && runner.name !== "conductor" ? ["--runner", runner.name] : []),
    "runner",
    verb,
    ...(verb === "start" ? ["--no-update-check"] : []),
  ];
  if (herdr === null)
    return { cmd: "bakers", args, options: { cwd: folder, timeout: CALL_TIMEOUT } };
  const line = `cd '${folder.replaceAll("'", "'\\''")}' && exec bakers ${args.map(word).join(" ")}`;
  return {
    cmd: "sh",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the shell expands it
    args: ["-c", 'exec "${SHELL:-/bin/sh}" -lic "$0"', line],
    options: { on: herdr, timeout: CALL_TIMEOUT },
  };
}

/** Whether the machine's daemon starts the runner. @param {string} uuid @param {boolean} autostart */
export const setAutostart = (uuid, autostart) =>
  call("bakers_conductor_update", { conductor: uuid, autostart });

/** The server's name of each field `bakers dropsh update` writes. @type {Record<string, string>} */
const FIELDS = { assignment: "assignment" };

/** Writes a field that has no bakers tool (WRITABLE in model.js). @param {string} uuid @param {string} field @param {unknown} value */
export const setField = (uuid, field, value) =>
  run(
    [
      "dropsh",
      "update",
      `bb_conductor/bb_conductor/${uuid}`,
      "--json",
      `${FIELDS[field]}=${JSON.stringify(value)}`,
    ],
    `runner ${field}`,
  );
