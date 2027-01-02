// project/pins: which projects the user pinned, and whether the tree shows only them. Both are Herdr's
// shared state, which stays on this computer and survives a restart. The pin of a project that is gone
// stays: a project can be unreadable for a while. This module draws nothing.
import { shared } from "herdr";
import { share } from "../core/signal.js";

/** The uuids of the pinned projects. @returns {string[]} */
export const pins = () => {
  const v = shared("bakers.pins");
  return Array.isArray(v) ? v.filter((p) => typeof p === "string") : [];
};

/** @param {string} uuid */
export const isPinned = (uuid) => pins().includes(uuid);

/** @param {string} uuid @param {boolean} on */
export const setPinned = (uuid, on) =>
  share("bakers.pins", [...pins().filter((p) => p !== uuid), ...(on ? [uuid] : [])]);

/** Whether the tree shows only the pinned projects. */
export const pinnedOnly = () => shared("bakers.pinnedOnly") === true;

/** @param {boolean} on */
export const setPinnedOnly = (on) => share("bakers.pinnedOnly", on);
