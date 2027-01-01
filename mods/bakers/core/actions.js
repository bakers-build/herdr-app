// core/actions: what a menu item does when chosen. An overlay is its own mod copy, so an
// item carries its action as data, [name, ...args], and the menu runs it. Actions are
// registered under the "action" type (core/registry.js); main.js registers every one, so
// every copy knows every action. One that goes on after its call, such as a request, is defined with
// `lasts: true`: the menu it is chosen in closes at once and would end it. Only copy is built in: it needs the chooser's context.
import { get } from "./registry.js";
import { finishing } from "./signal.js";

/**
 * @typedef {{ label: string, action?: any[], hint?: string, current?: boolean, disabled?: boolean,
 *   separator?: boolean, sub?: boolean, heading?: boolean, api?: boolean, keys?: string,
 *   danger?: boolean, reason?: string | null }} MenuItem
 * heading: a group's title above its rows (muted, smaller, not choosable); keys: its key, on the right;
 * danger: it ends something, in red; reason: why it is off now, said below its label; null while it is on
 */

/** @param {any[]} action @param {any} [cx] the chooser's context (clipboard) */
export async function perform(action, cx) {
  if (!Array.isArray(action)) return;
  const [name, ...args] = action;
  if (name === "copy") return cx?.write_to_clipboard(args[0]);
  const def = get("action", name);
  return def?.lasts && cx ? finishing(cx, async () => def.run(...args)) : def?.run(...args);
}
