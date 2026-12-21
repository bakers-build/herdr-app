// ticket/list/closed: closed tickets, newest closing first. Closed tickets grow without end,
// so the server filters, sorts and pages them (50 at a time).
import { query } from "../repository.js";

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
    sort: "-closed_date",
  },
  load: query,
  exposed: { fields: ["id", "title"] },
  pager: { type: "more", limit: 50 },
  empty: "No other closed tickets.",
  count: false,
};
