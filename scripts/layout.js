// scripts/layout: the bakers layout, a pure transform of Herdr's `main` layout (herdr-app v0.1.15
// defaults/layouts/main.json) or a developer's clone of it. It keeps that layout's own blocks and
//   - puts the tree of projects and tickets in place of the content of Herdr's Spaces, and your active runs
//     in place of its Agents; both nodes keep their ids, and so the heights the user gave them;
//   - puts Herdr's tabs (`main`, untouched but for 8 px corners) into the stack `center`, beside the
//     detail of the open project and of the open ticket, each below its tabs;
//   - puts one header over `center` and the right panel, hidden while Herdr's tabs are in front;
//   - gives the right panel a row of tabs, and its stack the children `side` (the chosen tab's view)
//     and `run` (a header; the mod adds the run's terminal);
//   - puts the refresh beside Herdr's footer at the foot of the sidebar, in one row of the footer's height;
//   - draws the bakers tab bar and puts the bakers status item beside Herdr's status (on a layout
//     without one, as Herdr 0.1.21's, in a status row at the work column's foot).
// Blocks an older version added (a rail, a sidebar box, the panel's ticket and project, a run
// column elsewhere) go. Applying it twice changes nothing.

/** The keys the installer merges into keys.json (global section). */
export const BAKERS_KEYS = {
  "cmd-b": "layout.toggle:sidebar",
  "cmd-shift-t": "bakers.panel",
  "cmd-shift-o": "bakers.goto",
  "cmd-shift-b": "bakers.tickets",
  "cmd-shift-n": "bakers.new",
  "cmd-k": "bakers.actions",
  "cmd-shift-r": "bakers.refresh",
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

/** A block that shows a route of the mod. @param {string} id @param {string} view @param {any} [more] */
const block = (id, view, more = {}) => ({
  id,
  type: "block",
  ...more,
  content: { mod: "bakers", props: { view } },
});

/** Blocks of older versions that have no place any more. */
const GONE = ["bakers-rail", "bakers-sidebar", "ticket", "project"];

/** The nodes that a version with a rail had elsewhere: a sidebar hidden or a panel dragged there would
 *  hide the tree or squeeze the ticket. */
const MOVED = ["sidebar", "spaces", "agents", "main", "panel", "panel-body", "run", "run-stack"];

/** The nodes that stand elsewhere since the header came: their kept sizes belong to other neighbours. */
const REPLACED = ["thread-stack", "project-overview", "detail-project", "detail-ticket"];

/** The nodes whose saved clicks an update over an installed layout forgets. All others stay, and after
 *  the update none goes. @param {any} installed @returns {string[]} */
export function forgotten(installed) {
  if (!installed || find(installed, "detail-frame")) return [];
  return find(installed, "bakers-rail") ? [...MOVED, ...REPLACED] : REPLACED;
}

/** The tree stands where Herdr lists its spaces, twice as high as the active runs below it, where Herdr
 *  lists its agents.
 *  @param {any} l */
function placeTree(l) {
  const sidebar = find(l, "sidebar");
  if (sidebar) {
    sidebar.size = { px: 280 };
    delete sidebar.hidden;
  }
  const spaces = find(l, "spaces");
  if (!spaces) return;
  spaces.size = { weight: 2 };
  spaces.content = { mod: "bakers", props: { view: "ticket.tree" } };
  const agents = find(l, "agents");
  if (!agents) return;
  agents.size = { weight: 1 };
  agents.min = 90;
  agents.content = { mod: "bakers", props: { view: "ticket.active-runs" } };
}

/** The refresh stands at the right of Herdr's own footer, which takes what is left. Wider, it would cut
 *  Herdr's "This computer" at the sidebar's 280 px. @param {any} l */
function placeFoot(l) {
  const parent = parentOf(l, "sidebar-footer");
  if (!parent || find(l, "footer-row")) return;
  const i = parent.children.findIndex((/** @type {any} */ c) => c.id === "sidebar-footer");
  const footer = parent.children[i];
  parent.children[i] = {
    id: "footer-row",
    type: "row",
    size: footer.size,
    resizable: false,
    children: [
      { ...footer, size: { weight: 1 } },
      block("bakers-refresh", "ticket.refresh", { size: { px: 76 } }),
    ],
  };
}

/** The tabs above a detail's own content (shell/view/left.js). @param {string} kind */
const leftTabs = (kind) => ({
  id: `${kind}-tabs`,
  type: "block",
  size: { px: 36 },
  resizable: false,
  content: { mod: "bakers", props: { view: "shell.left", kind } },
});

/** The details of the open project and the open ticket: a row of tabs over what they show. */
const details = () => [
  {
    id: "detail-project",
    type: "column",
    resizable: false,
    children: [
      leftTabs("project"),
      {
        id: "project-body",
        type: "stack",
        size: { weight: 1 },
        active: "thread-stack",
        children: [
          {
            id: "thread-stack",
            type: "stack",
            active: "thread-main",
            children: [block("thread-main", "thread.main")],
          },
          block("project-overview", "project.context"),
        ],
      },
    ],
  },
  {
    id: "detail-ticket",
    type: "column",
    resizable: false,
    children: [leftTabs("ticket"), block("ticket-body", "ticket.context", { size: { weight: 1 } })],
  },
];

/** The details stand beside Herdr's tabs in one stack, so what is hidden goes on running.
 *  @param {any} l */
function placeCenter(l) {
  const parent = parentOf(l, "main");
  if (!parent || find(l, "project-tabs")) return;
  const main = find(l, "main");
  if (parent.id === "center") {
    // from before the details had tabs
    parent.children = [main, ...details()];
    return;
  }
  const i = parent.children.indexOf(main);
  delete main.size;
  parent.children[i] = {
    id: "center",
    type: "stack",
    size: { weight: 2 },
    active: "main",
    children: [main, ...details()],
  };
}

/** One header spans the middle and the panel: a column around both with the header on top. Its height
 *  is fixed by the column: Herdr resizes a block that says so only of itself. @param {any} l */
function placeHead(l) {
  const parent = parentOf(l, "center");
  if (!parent || find(l, "detail-frame")) return;
  const i = parent.children.findIndex((/** @type {any} */ c) => c.id === "center");
  const body = parent.children.filter((/** @type {any} */ c) => ["center", "panel"].includes(c.id));
  parent.children = parent.children.filter((/** @type {any} */ c) => !body.includes(c));
  parent.children.splice(i, 0, {
    id: "detail-frame",
    type: "column",
    size: { weight: 1 },
    resizable: false,
    children: [
      block("detail-head", "shell.head", { size: { px: 71 }, hidden: true }),
      {
        id: "detail-body",
        type: "row",
        size: { weight: 1 },
        divider: { width: 1, color: "border" },
        children: body,
      },
    ],
  });
}

/** @param {any} l */
function placePanel(l) {
  const panel = find(l, "panel");
  const body = find(l, "panel-body");
  if (!panel || !body) return;
  removeNode(l, "run");
  removeNode(l, "side");
  removeNode(l, "side-tabs");
  panel.size = { px: 368 };
  panel.min = 280;
  delete panel.max;
  delete panel.padding;
  panel.hidden = true;
  panel.children.unshift(block("side-tabs", "shell.side", { size: { px: 36 }, resizable: false }));
  body.children.push(block("side", "shell.side-body"), {
    id: "run",
    type: "column",
    children: [block("run-header", "ticket.run", { size: { px: 32 }, resizable: false })],
  });
}

/** @param {any} main the source layout @returns {any} */
export function bakersLayout(main) {
  const l = structuredClone(main);
  for (const id of GONE) removeNode(l, id);
  placeTree(l);
  placeFoot(l);
  placeCenter(l);
  placePanel(l);
  placeHead(l);

  const tabs = find(l, "tabs");
  if (tabs) {
    tabs.size = { px: 40 };
    tabs.content = { mod: "bakers", props: { view: "shell.tabs" } };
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
