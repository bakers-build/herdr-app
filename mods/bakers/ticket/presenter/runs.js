// ticket/presenter/runs: a project's tickets with an active run, as rows.

/** The longest run first. @param {any[]} records the store's records @param {string} project
 *  @param {{ why: (record: any) => string | null, needs: (record: any) => { text: string } | null }} o
 *    why: why a run's terminal cannot be shown; needs: what its agent waits for
 *  @returns {import("../../core/side.js").Row[]} */
export const runRows = (records, project, { why, needs }) =>
  records
    .filter((r) => r.project === project && r.run && !r.closed)
    .sort((a, b) => (a.since ?? 0) - (b.since ?? 0))
    .map((r) => {
      const reason = why(r);
      const waits = needs(r);
      return {
        id: r.id,
        name: r.id,
        meta: [r.state, r.run.agent],
        title: r.title,
        dot: {
          state: /** @type {"attention" | "running"} */ (waits ? "attention" : "running"),
          title: waits?.text ?? "Run running",
        },
        reason,
        open: [reason ? "ticket.open" : "ticket.openRun", r.id],
      };
    });
