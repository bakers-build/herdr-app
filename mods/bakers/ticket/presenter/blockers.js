// ticket/presenter/blockers: what blocks a closed ticket, as the rows of a menu that only opens them.

/** One the reader may not see has neither identifier nor title.
 *  @param {{ identifier: string | null, title: string | null }[]} blockers */
export const blockerRows = (blockers) =>
  blockers.map((b) => ({
    label: [b.identifier, b.title].filter(Boolean).join(" · ") || "A ticket you may not see",
    action: ["ticket.open", b.identifier],
    disabled: !b.identifier,
  }));
