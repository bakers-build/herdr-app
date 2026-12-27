// ticket/list/my-runs: the open tickets with an active run on one of your runners, longest
// waiting or running first (R2-4). The filter chooses the tickets (ticket/filter.js, by
// rules.js onMyRunner); this list only sorts them.

export default {
  id: "my-runs",
  label: "My runs",
  derived: [(/** @type {any} */ r) => !r.closed],
  exposed: { fields: ["id", "title"] },
  sort: [{ field: "since", dir: "asc" }],
  empty: "No other active runs on your runners.",
  count: true,
};
