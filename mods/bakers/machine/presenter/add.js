// machine/presenter/add: adding a machine to Herdr in words: the row of a project, and cmd-K's.
import { lineMissing, offer } from "../store.js";

export const CONNECTING = "Connecting…";

/** A machine Herdr does not have, as a row with its button; null for any other.
 *  @param {string | null} uuid */
export function addRow(uuid) {
  const add = offer(uuid);
  if (!add) return null;
  return {
    id: add.uuid,
    label: add.name,
    note: "Not in Herdr",
    reason: add.busy ? CONNECTING : add.error,
    tools: add.busy ? [] : [{ id: "add", label: add.label, action: ["machine.add", add.uuid] }],
  };
}

/** cmd-K's row until the line is in the ssh config. */
export const includeRows = () =>
  lineMissing()
    ? [
        {
          key: "machine-include",
          label: "Show bakers machines in Add a machine",
          reason: null,
          action: ["form.open", "machine-include", {}],
        },
      ]
    : [];
