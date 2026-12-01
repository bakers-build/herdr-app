// scripts/layout: the bakers layout, a pure transform of Herdr's `main` layout (herdr-app v0.1.15
// defaults/layouts/main.json) or a developer's clone of it. It keeps that layout's own
// blocks and adds, as drawn in R2-4 and R2-3: a 56 px rail, the sidebar at 220 px hidden
// (cmd-B; Herdr's own Spaces and Agents, with no bakers box: one an older layout carries is
// removed), the bakers tab bar (view "tabs") at 40 px, the ticket child of the right panel
// (half of work-body beside main, min 280 px, hidden; cmd-shift-T), the hidden run column below the panel's stack (1:1, its header
// only; the mod adds the run's terminal), the bakers status item beside Herdr's status, and 8 px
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

/** Each legacy Bakery view (`<mod>:<view>`, the view empty for a mod with one) and the bakers route that
 *  draws it (plan map M1). @type {Record<string, string>} */
export const BAKERY_ROUTES = {
  "bakery:top": "shell.top",
  "bakery:side": "shell.side",
  "bakery:menu": "shell.menu",
  "bakery:settings": "shell.settings",
  "bakery:chat": "chat.screen",
  "bakery:termbar": "chat.termbar",
  "bakery:context": "chat.context",
  "bakery:overview": "ticket.overview",
  "bakery:ticket": "ticket.page",
  "bakery:tickethead": "ticket.head",
  "bakery:palette": "ticket.palette",
  "bakers-switcher:": "ticket.switcher",
  "bakery:resources": "resources.panel",
  "bakers-ask:": "ask.screen",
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
  const panel = find(l, "panel");
  if (panel) {
    panel.size = { weight: 1 };
    panel.min = 280;
    delete panel.max;
    panel.hidden = true;
    const work = find(l, "main");
    if (work) work.size = { weight: 1 };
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
 * Adds the bakers keys to keys.json's global section, and `extra` (sections such as
 * "layout:bakery" mapped to their bindings) to their own; an existing different binding is
 * reported, never overwritten.
 * @param {any} keys
 * @param {Record<string, Record<string, string>>} [extra]
 * @returns {{ keys: any, conflicts: string[] }}
 */
export function mergeKeys(keys, extra = {}) {
  const out = structuredClone(keys ?? {});
  const conflicts = [];
  for (const [section, add] of Object.entries({ global: BAKERS_KEYS, ...extra })) {
    out[section] = out[section] ?? {};
    for (const [k, action] of Object.entries(add)) {
      const have = out[section][k];
      if (have === undefined) out[section][k] = action;
      else if (JSON.stringify(have) !== JSON.stringify(action))
        conflicts.push(
          `${section === "global" ? "" : `${section} `}${k} is ${typeof have === "string" ? have : JSON.stringify(have)}, not ${action}`,
        );
    }
  }
  return { keys: out, conflicts };
}
