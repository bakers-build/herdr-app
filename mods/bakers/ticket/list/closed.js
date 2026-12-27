// ticket/list/closed: closed tickets, newest closing first. Closed tickets grow without end,
// so the server filters, sorts and pages them (50 at a time).
import { NO_MACHINE } from "../../machine/state.js";
import { query } from "../repository.js";

/** On one of the chosen machines, or without a runner when No machine is chosen; every ticket when
 *  nothing is. @param {{ machines?: string[] }} ctx */
function onMachines({ machines = [] }) {
  if (!machines.length) return undefined;
  const ids = machines.filter((m) => m !== NO_MACHINE);
  return [
    ...(ids.length ? [["conductor_id.machine.id", "IN", ids]] : []),
    ...(machines.includes(NO_MACHINE) ? [["conductor_id.id", "IS NULL"]] : []),
  ];
}

export default {
  id: "closed",
  label: "Recently closed",
  dim: true,
  query: {
    filters: [
      // the chosen projects; every readable one when none is chosen
      {
        field: "project_id.id",
        op: "IN",
        value: (/** @type {any} */ ctx) => (ctx.projects?.length ? ctx.projects : undefined),
      },
      { field: "closed", op: "=", value: true },
    ],
    any: onMachines,
    sort: "-closed_date",
  },
  load: query,
  exposed: { fields: ["id", "title"] },
  pager: { type: "more", limit: 50 },
  empty: "No other closed tickets.",
  count: false,
};
