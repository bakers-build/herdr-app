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
