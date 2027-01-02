// ticket/placement: where the open ticket (view/context.js and the tabs beside it) puts its content, per region,
// declared once so the panel draws from it and a test compares it with the web ticket page's
// placement (bakers.build, bb_ticket full display). placementDrift is a port of bakers-ui's
// placementDrift; every difference is named in README.md under "## Terminal deviations".
// No drawing, no reads.

/** The panel's regions, each in screen order. properties, relations, run, code: the rows
 *  of the parts of the tab Properties (presenter/properties.js draws from these); side: the tabs beside the
 *  ticket; tabs: those of its text that the web has as tabs too; testing: what the tab Testing holds;
 *  actions: ticketActions (operations/actions.js) in its order; edit: the fields of the Edit... dialog (form/edit.js ticketEditForm). */
export const PANEL_PLACEMENT = {
  canvas: ["Description", "Acceptance criteria", "Summary"],
  documents: ["Plan"],
  inspector: ["Properties", "Relations", "Run", "Code"],
  properties: [
    "assignee_user_id",
    "reviewers",
    "ticket_type",
    "priority",
    "labels",
    "parent_id",
    "time_estimate",
    "time_logged",
  ],
  relations: ["blocked_by", "blocks"],
  run: ["conductor_id", "agent", "recipe", "frozen"],
  code: ["branch_name", "base_branch"],
  side: ["Run", "Properties", "Comments"],
  tabs: ["Testing"],
  testing: ["Instruction", "Test links"],
  actions: [
    "Edit",
    "Cancel ticket",
    "Freeze",
    "Restart runs",
    "Copy identifier",
    "Show agent",
    "Change state",
    "Move to",
    "Cancel run",
    "Execute",
    "Large",
    "Blocked by",
    "Spaces",
  ],
  edit: ["Estimate", "Parent", "Type", "Recipe"],
};

/** An item's id part: lowercase, runs of anything but a-z and 0-9 as one dash, trimmed. @param {string} s */
export const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * The differences between the web's placement and the panel's that the README does not name:
 * `<region>:<slug>` for an item on one side only, `<region>:order` for shared items in another
 * order, `<region>:interleaved` for a panel-only item before the last shared one, `stale <id>` for a named id that is no longer a difference. [] when none.
 * @param {Record<string, string[]>} web @param {Record<string, string[]>} panel
 * @param {string[]} named the README's deviation ids
 * @returns {string[]}
 */
export function placementDrift(web, panel, named) {
  const out = [];
  /** @type {Set<string>} */
  const differences = new Set();
  const differs = (/** @type {string} */ id) => {
    differences.add(id);
    if (!named.includes(id)) out.push(id);
  };
  const regions = [...new Set([...Object.keys(web), ...Object.keys(panel)])];
  for (const region of regions) {
    const w = (web[region] ?? []).map(slug);
    const p = (panel[region] ?? []).map(slug);
    for (const s of [...w.filter((x) => !p.includes(x)), ...p.filter((x) => !w.includes(x))])
      differs(`${region}:${s}`);
    const shared = p.filter((x) => w.includes(x));
    if (shared.join() !== w.filter((x) => p.includes(x)).join()) differs(`${region}:order`);
    const last = p.lastIndexOf(shared.at(-1) ?? "");
    if (p.some((x, i) => i < last && !w.includes(x))) differs(`${region}:interleaved`);
  }
  for (const id of named) if (!differences.has(id)) out.push(`stale ${id}`);
  return out;
}

/** The ids listed as "- `<id>` — reason" under the README's "## Terminal deviations". @param {string} readme */
export function deviationIds(readme) {
  const ids = [];
  let inside = false;
  for (const line of readme.split("\n")) {
    if (line.startsWith("## ")) inside = line.trim() === "## Terminal deviations";
    else if (inside) {
      const m = line.match(/^- `([^`]+)` — /);
      if (m) ids.push(m[1]);
    }
  }
  return ids;
}
