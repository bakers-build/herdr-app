// The bakers layout as the version before the tree of projects and tickets installed it, over a
// source layout of Herdr: a rail, the panel's children ticket and project, the run below the panel.
// What an update has to cope with (tests/install.test.ts, tests/e2e/layout.e2e.test.ts).

function find(node: any, id: string): any {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

const block = (id: string, view: string) => ({
  id,
  type: "block",
  content: { mod: "bakers", props: { view } },
});

export function olderLayout(source: any) {
  const l = structuredClone(source);
  l.children.unshift({ ...block("bakers-rail", "shell.rail"), size: { px: 56 }, resizable: false });
  Object.assign(find(l, "sidebar"), { size: { px: 220 }, hidden: true });
  find(l, "main").size = { weight: 3 };
  find(l, "panel").size = { weight: 7 };
  find(l, "panel-body").children.push(
    block("ticket", "ticket.context"),
    block("project", "project.context"),
  );
  find(l, "panel").children.push({
    id: "run",
    type: "column",
    size: { weight: 1 },
    hidden: true,
    children: [{ ...block("run-header", "ticket.run"), size: { px: 32 }, resizable: false }],
  });
  return l;
}
