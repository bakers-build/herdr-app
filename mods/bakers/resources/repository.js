// resources/repository: the helper's reads for Resources (docs/protocol.md "res").
import { call, cachePath } from "../core/helper.js";

// What the agent pointed to (Rust helper only; ask hasCommand("resources") first). `since`: the last `end` cursor.
// The real file a doc path opens (links followed), or why not: one `openable` line. Ask hasCommand("open-check") first.
/** @param {string} path */
export const openCheck = (path) => call("open-check", ["--path", path]);
// `chunk`: a long log read the first time comes in parts of about that many bytes, newest first (an older helper reads it
// whole: its answer has no `more`).
/** @param {string} terminal @param {string | null} [since] @param {number | null} [chunk] */
export const resources = (terminal, since = null, chunk = null) =>
  call("resources", [
    "--terminal",
    terminal,
    "--cache",
    cachePath(),
    ...(since ? ["--since", since] : []),
    ...(chunk ? ["--chunk", String(chunk)] : []),
  ]);
