// machine/presenter/add: adding a machine to Herdr in cmd-K.
import { lineMissing, offers } from "../store.js";

/** A row for each machine Herdr does not have, once text is typed. @param {string} query */
export const addRows = (query) =>
  query
    ? offers().map(({ uuid, label, busy }) => ({
        key: `machine-add-${uuid}`,
        label,
        reason: busy ? "Connecting…" : null,
        action: ["machine.add", uuid],
      }))
    : [];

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
