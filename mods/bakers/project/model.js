// project/model: a project and its environments as the mod uses them. A project's env_vars are
// never taken over.

/** @typedef {{ uuid: string, name: string, slug: string | null }} Workspace slug: its part of a web address */
/** @typedef {{ uuid: string, name: string, key: string, group: string | null, workspace: Workspace | null }} Project */
/**
 * @typedef {Project & { description: string | null | undefined,
 *   repository: { url: string, branch: string } | null | undefined }} ProjectDetail
 *   undefined: the server left the field out, the reader may not see it; null: there is none
 */
/** @typedef {{ uuid: string, name: string, tier: string | null, branch: string | null, url: string | null }} Environment */

/** @param {any} p a normalized bb_project, its group and workspace included @returns {Project} */
export const asProject = (p) => {
  const w = p.group_id?.workspace_id;
  return {
    uuid: p.id,
    name: p.name ?? p.label ?? p.key ?? p.id,
    key: p.key ?? "",
    group: p.group_id?.name ?? p.group_id?.label ?? null,
    workspace: w?.id
      ? { uuid: w.id, name: w.name ?? w.id.slice(0, 8), slug: w.slug || null }
      : null,
  };
};

/** @param {any} r the server's repository value */
const asRepository = (r) => (r?.url ? { url: r.url, branch: r.default_branch || "main" } : null);

/** @param {any} p as asProject's @returns {ProjectDetail} */
export const asDetail = (p) => ({
  ...asProject(p),
  description: p.description === undefined ? undefined : p.description || null,
  repository: p.repository === undefined ? undefined : asRepository(p.repository),
});

/** @param {any} e a normalized bb_environment @returns {Environment} */
export const asEnvironment = (e) => ({
  uuid: e.id,
  name: e.name ?? e.id,
  tier: e.tier || null,
  branch: e.branch || null,
  url: e.base_url || null,
});

/** @typedef {{ created: number | null, closed: number | null, runsPerTicket: number | null, rating: number | null, scale: string }} Figures null: no value; scale: "of 5" */

/** @param {any} answer the figure's measurements @returns {Figures} */
export function asFigures(answer) {
  const of = (/** @type {string} */ id) =>
    (answer.measurements ?? []).find((/** @type {any} */ m) => m.id === id);
  // `total` is empty for a number with decimals
  const total = (/** @type {string} */ id) => of(id)?.values?.total ?? null;
  return {
    created: total("created_tickets"),
    closed: total("closed_tickets"),
    runsPerTicket: total("runs_per_ticket"),
    rating: total("job_rating"),
    scale: of("job_rating")?.unit ?? "",
  };
}

/** @typedef {{ uuid: string, id: string, title: string, done: number, total: number, open: string[] }} Epic
 *   done: its closed children out of all; open: the uuids of the others */

/** @param {any} e a normalized ticket @param {any[]} children of every epic @returns {Epic} */
export function asEpic(e, children) {
  const its = children.filter((c) => c.parent_id?.id === e.id);
  const open = its.filter((c) => !c.closed).map((c) => c.id);
  return {
    uuid: e.id,
    id: e.identifier,
    title: e.title,
    done: its.length - open.length,
    total: its.length,
    open,
  };
}
