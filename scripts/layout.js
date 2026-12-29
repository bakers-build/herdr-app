// scripts/layout: the bakers layout, a pure transform of Herdr's `main` layout (herdr-app v0.1.15
// defaults/layouts/main.json) or a developer's clone of it. It keeps that layout's own
// blocks and adds, as drawn in R2-4 and R2-3: a 56 px rail, the sidebar at 220 px hidden
// (cmd-B; Herdr's own Spaces and Agents, with no bakers box: one an older layout carries is
// removed), the bakers tab bar (view "tabs") at 40 px, the ticket and project children of the
// right panel (70 % of the work area beside main's 30 %, min 280 px, hidden; cmd-shift-T), the hidden run column below the panel's stack (1:1, its header
// only; the mod adds the run's terminal), the bakers status item beside Herdr's status (on a layout without one, as Herdr 0.1.21's, in
// a status row at the work column's foot), and 8 px
// pane corners. A run column an older version put into work-body moves into the panel.
// Applying it twice changes nothing.

/** The keys the installer merges into keys.json (global section). */
export const BAKERS_KEYS = {
  "cmd-b": "layout.toggle:sidebar",
  "cmd-shift-t": "bakers.panel",
  "cmd-shift-o": "bakers.goto",
  "cmd-shift-b": "bakers.tickets",
  "cmd-shift-n": "bakers.new",
  "cmd-k": "bakers.actions",
};

/** @param {any} node @param {string} id @returns {any} */
function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

/** @param {any} node @param {string} id @returns {any} */
function parentOf(node, id) {
  for (const c of node?.children ?? []) {
    if (c.id === id) return node;
    const f = parentOf(c, id);
    if (f) return f;
  }
  return null;
}

/** Removes every node with this id. @param {any} node @param {string} id */
function removeNode(node, id) {
  if (!node?.children) return;
  node.children = node.children.filter((/** @type {any} */ c) => c.id !== id);
  for (const c of node.children) removeNode(c, id);
}

/** @param {any} main the source layout @returns {any} */
export function bakersLayout(main) {
  const l = structuredClone(main);
  if (!find(l, "bakers-rail"))
    l.children.unshift({
      id: "bakers-rail",
      type: "block",
      size: { px: 56 },
      resizable: false,
      content: { mod: "bakers", props: { view: "shell.rail" } },
    });

  const sidebar = find(l, "sidebar");
  if (sidebar) {
    sidebar.size = { px: 220 };
    sidebar.hidden = true;
  }
  removeNode(l, "bakers-sidebar");

  const tabs = find(l, "tabs");
  if (tabs) {
    tabs.size = { px: 40 };
    tabs.content = { mod: "bakers", props: { view: "shell.tabs" } };
  }

  const body = find(l, "panel-body");
  if (body && !find(body, "ticket"))
    body.children.push({
      id: "ticket",
      type: "block",
      content: { mod: "bakers", props: { view: "ticket.context" } },
    });
  if (body && !find(body, "project"))
    body.children.push({
      id: "project",
      type: "block",
      content: { mod: "bakers", props: { view: "project.context" } },
    });
  const panel = find(l, "panel");
  if (panel) {
    panel.size = { weight: 7 };
    panel.min = 280;
    delete panel.max;
    panel.hidden = true;
    const work = find(l, "main");
    if (work) work.size = { weight: 3 };
  }
  if (panel && body) {
    const old = parentOf(l, "run");
    if (old) old.children = old.children.filter((/** @type {any} */ c) => c.id !== "run");
    body.size = { weight: 1 };
    const i = panel.children.findIndex((/** @type {any} */ c) => c.id === "panel-body");
    panel.children.splice(i + 1, 0, {
      id: "run",
      type: "column",
      size: { weight: 1 },
      hidden: true,
      children: [
        {
          id: "run-header",
          type: "block",
          size: { px: 32 },
          resizable: false,
          content: { mod: "bakers", props: { view: "ticket.run" } },
        },
      ],
    });
  }

  if (!find(l, "status-row") && !find(l, "status")) {
    // Herdr 0.1.21 ships main.json without a status bar: the bakers status (key commands, toast
    // clicks, the window tasks) takes the work column's 8 px foot, else the root's foot.
    const bakersStatus = {
      id: "bakers-status",
      type: "block",
      size: { weight: 1 },
      content: { mod: "bakers", props: { view: "shell.status" } },
    };
    const row = {
      id: "status-row",
      type: "row",
      size: { px: 28 },
      resizable: false,
      children: [bakersStatus],
    };
    const foot = parentOf(l, "work-bottom");
    if (foot) {
      const i = foot.children.findIndex((/** @type {any} */ c) => c.id === "work-bottom");
      foot.children[i] = row;
    } else (find(l, "work") ?? l).children.push(row);
  }

  if (!find(l, "status-row")) {
    const parent = parentOf(l, "status");
    if (parent) {
      const i = parent.children.findIndex((/** @type {any} */ c) => c.id === "status");
      const status = parent.children[i];
      const size = status.size ?? { px: 28 };
      parent.children[i] = {
        id: "status-row",
        type: "row",
        size,
        resizable: false,
        children: [
          { ...status, size: { weight: 1 } },
          {
            id: "bakers-status",
            type: "block",
            size: { px: 320 },
            content: { mod: "bakers", props: { view: "shell.status" } },
          },
        ],
      };
    }
  }

  const pane = find(l, "main")?.content?.pane;
  if (pane) pane.radius = 8;
  return l;
}

/**
 * Adds the bakers keys to keys.json's global section; an existing different binding is
 * reported, never overwritten.
 * @param {any} keys
 * @returns {{ keys: any, conflicts: string[] }}
 */
export function mergeKeys(keys) {
  const out = structuredClone(keys ?? {});
  out.global = out.global ?? {};
  const conflicts = [];
  for (const [k, action] of Object.entries(BAKERS_KEYS)) {
    const have = out.global[k];
    if (have === undefined) out.global[k] = action;
    else if (JSON.stringify(have) !== JSON.stringify(action))
      conflicts.push(
        `${k} is ${typeof have === "string" ? have : JSON.stringify(have)}, not ${action}`,
      );
  }
  return { keys: out, conflicts };
}
