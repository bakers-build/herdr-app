// io: one way to read and answer an agent's terminal, wherever it runs. An address "cli:<pane>" is a
// run in the herdr CLI (bakers' herdr executor), read and answered with the `herdr` command; any other
// address is a Herdr app terminal, through hc.
import { hc, exec, shared } from "herdr";

/** @param {string} address */
export const isCli = (address) => String(address).startsWith("cli:");
/** @param {string} address */
const pane = (address) => String(address).slice(4);
/** @param {string[]} args */
const herdr = (args) => exec("herdr", args, { timeout: 8000 });

// The Bakery mod publishes the herdr CLI agents: [{ pane, status, cwd }].
/** @returns {import("./types.js").CliAgent[]} */
export const cliAgents = () =>
  /** @type {import("./types.js").CliAgent[] | undefined} */ (shared("bakers.cli")) ?? [];
/** @param {string} address */
export const cliStatus = (address) =>
  cliAgents().find((a) => a.pane === pane(address))?.status ?? null;

/** @param {unknown} s */
const hashText = (s) => {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return String(h);
};

/** The screen text.
 *  @param {string} address */
export async function read(address) {
  if (!isCli(address)) {
    const r = await hc(["read", address, "--json"]);
    return r.code === 0 ? (JSON.parse(r.stdout).text ?? "") : "";
  }
  const r = await herdr(["pane", "read", pane(address), "--source", "visible"]);
  return r.code === 0 ? String(r.stdout ?? "") : "";
}

/** The dialog's last lines, for "is it still the same prompt".
 *  @param {string} text */
export const screenMsg = (text) =>
  hashText(
    String(text)
      .split("\n")
      .filter((l) => l.trim())
      .slice(-14)
      .join("\n"),
  );

/** { state, msg, turn } now; state "gone" when the terminal or pane went.
 *  @param {string} address
 *  @returns {Promise<import("./types.js").Probe | null>} */
export async function probe(address) {
  if (!isCli(address)) {
    const r = await hc(["get", address, "--json"]);
    if (r.code !== 0) return null;
    const g = JSON.parse(r.stdout);
    const st = typeof g.status === "string" ? g.status : (g.status?.state ?? null);
    return {
      state: g.state === "live" ? st : "gone",
      msg: typeof g.status === "object" ? (g.status?.msg ?? "") : "",
      turn: g.turn ?? 0,
    };
  }
  const r = await herdr(["agent", "get", pane(address)]);
  if (r.code !== 0) return { state: "gone", msg: "", turn: 0 };
  const st =
    JSON.parse(r.stdout || "{}")?.result?.agent?.agent_status ??
    JSON.parse(r.stdout || "{}")?.result?.agent_status ??
    null;
  return { state: st ?? "gone", msg: screenMsg(await read(address)), turn: 0 };
}

/** @param {string} address
 *  @param {string} key */
export async function keys(address, key) {
  if (!isCli(address)) return hc(["keys", address, key]);
  return herdr(["pane", "send-keys", pane(address), key]);
}

/** Text typed into the dialog, then Enter.
 *  @param {string} address
 *  @param {string} text */
export async function sendText(address, text) {
  if (!isCli(address)) return hc(["send", "--json", "--force", address, text]);
  const r = await herdr(["pane", "send-text", pane(address), text]);
  if (r.code !== 0) return r;
  return herdr(["pane", "send-keys", pane(address), "enter"]);
}
