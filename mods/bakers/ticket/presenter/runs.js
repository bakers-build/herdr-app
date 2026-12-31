// ticket/presenter/runs: a project's tickets with an active run, as rows.

/** The longest run first. @param {any[]} records the store's records @param {string} project
 *  @param {(record: any) => string | null} why why a run's terminal cannot be shown
 *  @returns {{ id: string, label: string, note: string, reason: string | null,
 *    tools: { id: string, label: string, action: any[] }[] }[]} rows of ui/components/related.js */
export const runRows = (records, project, why) =>
  records
    .filter((r) => r.project === project && r.run && !r.closed)
    .sort((a, b) => (a.since ?? 0) - (b.since ?? 0))
    .map((r) => ({
      id: r.id,
      label: `${r.id} ${r.title}`,
      note: [r.state, r.run.agent].filter(Boolean).join(" · "),
      reason: why(r),
      tools: [{ id: "ticket", label: "Ticket", action: ["ticket.open", r.id] }],
    }));
