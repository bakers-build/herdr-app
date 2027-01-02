// What the layout window test (layout.e2e.test.ts) writes into its copy of the mod, so that the window tells
// where its parts lie. tests/e2e-patches.test.ts checks that every text is still there.
export const PROBE = "layout-probe";

/** Code that shares an element's box; `name` is a JS expression. */
const at = (name: string) => `.on_window_mouse_move(probe(${name}))`;

/** What the copy's files get: [the text, which occurs once, what follows it]. */
export const PATCHES: Record<string, [string, string][]> = {
  "project/view/context.js": [
    // which period the figures on screen are of
    [
      "const failure = projectFailure(project, uuid, { inset: true });",
      ` setShared("${PROBE}-figures", figures.data?.period ?? null);`,
    ],
  ],
  // the block of the active runs is no row of them, whose names begin like its own
  "ui/components/panel.js": [
    [".id(id)\n    .size_full()\n    .min_h(0)", at('id.replace(/^active-runs$/, "block-$&")')],
  ],
  "project/components/figures.js": [['.id("project-period")', at('"project-period"')]],
  // the row says in its name which button it has
  "runner/components/spaces.js": [
    ['.id("spaces")', at('"spaces"')],
    [".id(`space-${runner}`)", at('"space-" + o.label + (there ? "-show" : "-open")')],
  ],
  "shell/components/head.js": [['.id("head")', at('"head"')]],
  // one element has one such listener: the button's own shares its box too
  "ui/components/actions-button.js": [
    ["buttonAt(/** @type {any} */ (e.bounds))", ' || probe("actions")(e)'],
  ],
  "ui/components/tab-strip.js": [
    [".id(id)", at("stripName(id)")],
    [".id(`${part}-${tab.id}`)", at('stripName(id) + "/" + tab.id')],
  ],
  "shell/components/tabs.js": [
    [".when(o.preview, (el) => el.italic().border_dashed())", at('"tab-" + o.id')],
    [".id(`panel-${id}`)", at('"panel-" + id')],
    [`.id(\`object-\${o.kind}-\${o.id}-close\`)`, at('"close-" + o.id')],
  ],
  "ui/components/menu.js": [[`.id(\`pick-\${it.key}\`)`, at('"pick-" + it.key')]],
  "ui/form/inputs.js": [
    [".id(`field-${f.name}`)", at('"field-" + f.name')],
    [".id(`${f.name}-select`)", at('f.name + "-select"')],
    [".id(`${f.name}-list`)", at('f.name + "-list"')],
  ],
  "ui/components/related.js": [[".id(groupKey(g))", at("groupKey(g)")]],
  "ui/components/output.js": [
    [".id(id)", at("id")],
    // the empty line below the text: it moves as the text scrolls
    ["div().h(1).flex_none()", at('name + "-end"')],
  ],
  "ui/components/property.js": [
    [".id(`prop-${id}`)", at('"prop-" + id')],
    [".id(`add-${id}`)", at('"add-" + id')],
    [".id(`value-${id}`)\n    .w_full()", at('"value-" + id')], // what stands in a frame
  ],
  "ui/components/list-row.js": [[".id(id)", at('id.replace(/^comment-.*/, "comment")')]],
  "ticket/view/tree.js": [
    [
      "this.folding = false;\n      cx.notify();",
      `setShared("${PROBE}-search", this.search.value());`,
    ],
  ],
  "ticket/components/tree-head.js": [
    ['.id("tree-search")', at('"tree/search"')],
    ["onFilterAt(/** @type {any} */ (e).bounds);", ' probe("tree/filter")(e);'],
  ],
  "ticket/components/refresh.js": [['.id("bakers-refresh")', at('"refresh"')]],
  "ticket/components/projects-row.js": [
    ["at(/** @type {any} */ (e).bounds);", ' probe("tree/active")(e);'],
    ['.id("tree-pinned")', at('"tree/pinned"')],
    ['.id("tree-projects")', at('"tree/projects"')],
    ['.id("tree-projects-title")', at('"tree/projects/title"')],
  ],
  "ui/components/entry-row.js": [[".id(id)\n    .flex_none()", at("id")]],
  "ticket/components/project-row.js": [
    [".id(`fold-${uuid}`)", at("'fold-' + uuid")],
    [".id(`new-${uuid}`)", at("'new-' + uuid")],
  ],
};
