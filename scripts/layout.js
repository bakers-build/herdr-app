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

/** Today's layouts/bakery.keys.json before the cut-over (plan map M3): what an install finds in keys.json. */
export const LEGACY_BAKERY_KEYS = {
  "layout:bakery": {
    "cmd-t": "tab.new",
    "cmd-w": "tab.close",
    "cmd-shift-n": "bakery.pal:new",
    "cmd-1": "tab.select:1",
    "cmd-2": "tab.select:2",
    "cmd-3": "tab.select:3",
    "cmd-4": "tab.select:4",
    "cmd-5": "tab.select:5",
    "cmd-6": "tab.select:6",
    "cmd-7": "tab.select:7",
    "cmd-8": "tab.select:8",
    "cmd-9": "tab.select:9",
    "cmd-shift-[": "tab.prev",
    "cmd-shift-]": "tab.next",
    "ctrl-tab": "mod.open:bakers-switcher",
    "ctrl-shift-tab": "tab.prev",
    "cmd-alt-up": "space.prev",
    "cmd-alt-down": "space.next",
    "cmd-ctrl-shift-left": "bakery.move-left",
    "cmd-ctrl-shift-right": "bakery.move-right",
    "ctrl-`": "bakery.terminal",
    "cmd-shift-r": "bakery.resources",
    "cmd-b": "bakery.sidebar",
    "cmd-=": "app.zoom_in",
    "cmd--": "app.zoom_out",
    "cmd-0": "app.zoom_reset",
    "cmd-,": "app.settings",
    "cmd-shift-,": "bakery.settings",
    "cmd-/": "app.help",
    "cmd-alt--": "bakery.text-smaller",
    "cmd-alt-=": "bakery.text-larger",
    "cmd-alt-0": "bakery.text-default",
    "cmd-shift-k": "mod.open:bakers-switcher",
    "cmd-k": "bakery.actions",
    "cmd-shift-a": "bakery.asks",
    "cmd-shift-t": "bakery.overview",
    "cmd-shift-i": "bakery.pal:needs",
    "cmd-shift-o": "bakery.pal:tickets",
  },
  "mod:bakers-switcher": {
    "ctrl-tab": "bakers-switcher.next",
    "ctrl-shift-tab": "bakers-switcher.prev",
  },
};

/** The chords in a Bakery layout whose command is new (plan map M3): the switcher's, and cmd-w, which keeps a
 *  running run running (Task 25); every other old default only changes its mod. */
const NEW_KEYS = /** @type {Record<string, string>} */ ({
  "cmd-w": "bakers.close-tab",
  "ctrl-tab": "bakers.switcher",
  "ctrl-shift-tab": "bakers.switcher:prev",
  "cmd-shift-k": "bakers.switcher:open",
});
/** The prototype's sections, and the switcher's own (no bakers equivalent; its mod retired: install.ts removes
 *  it when it holds the old defaults, else names it while it removes the mod). */
const KEEP_SECTIONS = ["layout:flockbook", "mod:flockbook", "mod:bakers-switcher"];
const LEGACY_MODS = ["bakery", "bakers-ask", "bakers-switcher"];

/** A legacy command's bakers target; any other binding as it is. @param {unknown} b */
const retarget = (b) =>
  typeof b !== "string"
    ? b
    : b.startsWith("bakery.")
      ? `bakers.${b.slice("bakery.".length)}`
      : b === "mod.open:bakers-switcher"
        ? "bakers.switcher:open"
        : b;

/**
 * Points each block of the legacy Bakery mods at its bakers route (BAKERY_ROUTES), keeping the rest of
 * the block (sizes, props). Pure and idempotent; `unknown` lists the `<mod>:<view>` with no route.
 * @param {any} layout
 * @returns {{ layout: any, changed: number, unknown: string[] }}
 */
export function migrateBakeryLayout(layout) {
  const out = structuredClone(layout);
  let changed = 0;
  /** @type {string[]} */
  const unknown = [];
  /** @param {any} node */
  const walk = (node) => {
    const content = node?.content;
    if (LEGACY_MODS.includes(content?.mod)) {
      const props = content.props ?? {};
      const key = `${content.mod}:${props.view ?? ""}`;
      const route = BAKERY_ROUTES[key];
      if (route) {
        node.content = { ...content, mod: "bakers", props: { ...props, view: route } };
        changed++;
      } else unknown.push(key);
    }
    for (const c of node?.children ?? []) walk(c);
  };
  walk(out);
  return { layout: out, changed, unknown };
}

/** True when the layout mounts the Bakery shell (the bakers route shell.top): its keys are the Bakery's.
 *  @param {any} node @returns {boolean} */
export function mountsBakeryShell(node) {
  if (node?.content?.mod === "bakers" && node.content.props?.view === "shell.top") return true;
  return (node?.children ?? []).some(mountsBakeryShell);
}

/**
 * Moves keys.json's Bakery bindings to the bakers mod; runs before mergeKeys. In `bakerySections` an old
 * default (LEGACY_BAKERY_KEYS' binding for its chord) becomes plan map M3's; then in every section but
 * KEEP_SECTIONS a remaining legacy target is retargeted. Chords never change. Pure and idempotent;
 * `changed` holds one `{ section, chord, from, to }` per binding.
 * @param {any} keys
 * @param {string[]} bakerySections
 * @returns {{ keys: any, changed: { section: string, chord: string, from: unknown, to: unknown }[] }}
 */
export function migrateBakeryKeys(keys, bakerySections) {
  const out = structuredClone(keys ?? {});
  /** @type {{ section: string, chord: string, from: unknown, to: unknown }[]} */
  const changed = [];
  const old = /** @type {Record<string, string>} */ (LEGACY_BAKERY_KEYS["layout:bakery"]);
  for (const [section, bindings] of Object.entries(out)) {
    if (KEEP_SECTIONS.includes(section) || !bindings || typeof bindings !== "object") continue;
    const bakery = bakerySections.includes(section);
    for (const [chord, from] of Object.entries(bindings)) {
      const to =
        bakery && from === old[chord] ? (NEW_KEYS[chord] ?? retarget(from)) : retarget(from);
      if (to === from) continue;
      bindings[chord] = to;
      changed.push({ section, chord, from, to });
    }
  }
  return { keys: out, changed };
}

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
