// chat/commands: what the chat writes, each through the helper (docs/protocol.md): an answer to an agent's
// request or question, a message, a pasted image, and the helper installed on or removed from a machine.
import { appHome } from "herdr";
import { call, cachePath } from "../core/helper.js";

/** @param {string} terminal @param {string} request @param {boolean} allow */
export const approve = (terminal, request, allow) =>
  call("approve", [
    "--terminal",
    terminal,
    "--request",
    request,
    allow ? "--allow" : "--deny",
    "--cache",
    cachePath(),
  ]);
/** @param {string} terminal @param {string} request @param {unknown} answers */
export const answer = (terminal, request, answers) =>
  call("answer", [
    "--terminal",
    terminal,
    "--request",
    request,
    "--answers",
    JSON.stringify(answers),
    "--cache",
    cachePath(),
  ]);
// Only after the user pressed Install on the card; `sha256` is the one the card showed.
// `--cache`: the sidecar remembers machines beside it (a platform, a missing helper), and install or remove resets that.
/** @param {string} machine @param {string} sha256 */
export const installHelper = (machine, sha256) =>
  call("helper", ["install", "--machine", machine, "--sha256", sha256, "--cache", cachePath()]);
/** @param {string} machine */
export const removeHelper = (machine) =>
  call("helper", ["remove", "--machine", machine, "--cache", cachePath()]);
export const pasteImage = () => call("paste-image", ["--dir", `${appHome()}/flockbook/paste`]);
// `seen`: the agent kind and the log the chat last showed; the sidecar refuses another agent or conversation.
// `--cache`: the sidecar looks the log up again and writes it there, so the next `feed` reads a new conversation at once.
/** @param {string} terminal @param {string} text @param {string[]} [files]
 *  @param {{ agent?: string | null, path?: string | null } | null} [seen] */
export const send = (terminal, text, files = [], seen = null) =>
  call("send", [
    "--terminal",
    terminal,
    "--text",
    text,
    ...files.flatMap((f) => ["--file", f]),
    ...(seen?.agent ? ["--expect-kind", seen.agent] : []),
    ...(seen?.path ? ["--expect-path", seen.path] : []),
    "--cache",
    cachePath(),
  ]);
