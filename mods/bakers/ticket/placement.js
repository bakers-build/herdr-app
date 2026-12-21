// ticket/placement: where the Ticket panel (view/context.js) puts a ticket's content, per region,
// declared once so the panel draws from it and a test compares it with the web ticket page's
// placement (bakers.build, bb_ticket full display). placementDrift is a port of bakers-ui's
// placementDrift; every difference is named in README.md under "## Terminal deviations".
// No drawing, no reads.

/** The panel's regions, each in screen order. properties: the property rows' fields as drawn,
 *  property-rows: their rows (fields joined by a space), relations: the collapsed Relations block
 *  (view/inspector.js draws from these); header: under the title; below: the run
 *  under the panel; tabs: the ticket's tabs; actions: ticketActions (operations/actions.js) in its order;
 *  edit: the fields of the Edit... dialog (form/edit.js ticketEditForm). */
export const PANEL_PLACEMENT = {
  header: ["Needs you"],
  canvas: ["Description", "Acceptance criteria", "Documents", "Summary", "Comments", "Activity"],
  documents: ["Spec", "Plan", "Test plan", "Review"],
  inspector: [
    "Reviews",
    "Properties",
    "Relations",
    "Code",
    "Links",
    "Status",
    "Agent and conductor",
  ],
  reviews: ["List"],
  properties: [
    "assignee_user_id",
    "reviewers",
    "ticket_type",
    "priority",
    "labels",
    "conductor_id",
    "recipe",
    "time_estimate",
    "time_logged",
  ],
  "property-rows": [
    "assignee_user_id reviewers",
    "ticket_type priority labels",
    "conductor_id recipe",
    "time_estimate time_logged",
  ],
  relations: ["parent_id", "blocked_by", "origin"],
  code: ["branch_name", "base_branch"],
  below: ["Live run"],
  tabs: ["Overview", "Testing", "Runs"],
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
 * order, `<region>:interleaved` for a panel-only item before the last shared one (both never
 * nameable), `stale <id>` for a named id that is no longer a difference. [] when none.
 * @param {Record<string, string[]>} web @param {Record<string, string[]>} panel
 * @param {string[]} named the README's deviation ids
 * @returns {string[]}
 */
export function placementDrift(web, panel, named) {
  const out = [];
  /** @type {Set<string>} */
  const differences = new Set();
  const regions = [...new Set([...Object.keys(web), ...Object.keys(panel)])];
  for (const region of regions) {
    const w = (web[region] ?? []).map(slug);
    const p = (panel[region] ?? []).map(slug);
    for (const s of [...w.filter((x) => !p.includes(x)), ...p.filter((x) => !w.includes(x))]) {
      const id = `${region}:${s}`;
      differences.add(id);
      if (!named.includes(id)) out.push(id);
    }
    const shared = p.filter((x) => w.includes(x));
    if (shared.join() !== w.filter((x) => p.includes(x)).join()) out.push(`${region}:order`);
    const last = p.lastIndexOf(shared.at(-1) ?? "");
    if (p.some((x, i) => i < last && !w.includes(x))) out.push(`${region}:interleaved`);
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
