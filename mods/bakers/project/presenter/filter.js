// project/presenter/filter: the Projects filter as popup rows and as the filter bar's label.

/**
 * The popup's rows: All projects, then per workspace a heading (not choosable) and its projects,
 * each marked when chosen, with the count it would show alone (the other filters active).
 * @param {{ workspace: { uuid: string, name: string }, projects: { uuid: string, name: string }[] }[]} groups
 * @param {string[]} chosen @param {Record<string, number>} counts
 */
export function filterRows(groups, chosen, counts) {
  /** @type {any[]} */
  const rows = [{ key: "all", label: "All projects", current: !chosen.length, all: true }];
  groups.forEach((g, i) => {
    rows.push({
      key: `ws-${g.workspace.uuid}`,
      label: g.workspace.name,
      heading: true,
      disabled: true,
      separator: i === 0,
    });
    for (const p of g.projects) {
      const on = chosen.includes(p.uuid);
      rows.push({
        key: p.uuid,
        label: `${on ? "✓ " : ""}${p.name}`,
        sub: true,
        current: on,
        hint: String(counts[p.uuid] ?? 0),
        project: p.uuid,
      });
    }
  });
  return rows;
}

/**
 * The filter bar's label: all, the one chosen project, or the first and how many more.
 * @param {string[]} chosen @param {{ uuid: string, name: string }[]} choices
 */
export function projectsLabel(chosen, choices) {
  if (!chosen.length) return "Projects: all";
  const names = chosen.map((u) => choices.find((p) => p.uuid === u)?.name).filter(Boolean);
  const first = names[0] ?? `${chosen.length} chosen`;
  if (!names.length || chosen.length === 1) return `Projects: ${first}`;
  return `Projects: ${first} +${chosen.length - 1}`;
}
