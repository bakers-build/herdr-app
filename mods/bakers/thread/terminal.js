// thread/terminal: a thread's live terminal. The herdr-core runner addon labels it
// bakers.thread=<the thread's uuid>; it is on this computer (t12) or on a machine Herdr is
// connected to (vps/t7).
import { liveTerminals } from "../run/state.js";

/** All live terminals of a thread. @param {string} uuid */
export const threadTerminals = (uuid) => liveTerminals("bakers.thread", [uuid]);

/** @param {string} uuid @returns {any} the terminal, or undefined */
export const threadTerminal = (uuid) => threadTerminals(uuid)[0];
