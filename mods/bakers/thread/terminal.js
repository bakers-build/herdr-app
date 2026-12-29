// thread/terminal: a thread's live terminal. The herdr-core runner addon labels it
// bakers.thread=<the thread's uuid>; it is on this computer (t12) or on a machine Herdr is
// connected to (vps/t7).
import { terminals } from "herdr";

/** @param {string} uuid @returns {any} the terminal, or undefined */
export const threadTerminal = (uuid) =>
  terminals().find((t) => t.state === "live" && t.labels?.["bakers.thread"] === uuid);
