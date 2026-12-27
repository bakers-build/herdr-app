// project/presenter/detail: a project's page on the web.

/**
 * The project's page: the server's own path of it, else <workspace>/project/<key> like a ticket's
 * page; null when neither is known.
 * @param {{ path?: string | null, key?: string | null, workspace: { name: string } | null }} p
 * @param {string | null} base the bakers server's address
 */
export function projectUrl(p, base) {
  if (!base) return null;
  if (p.path?.startsWith("/")) return `${base}${p.path}`;
  if (!p.key || !p.workspace) return null;
  const part = (/** @type {string} */ s) => encodeURIComponent(s.toLowerCase());
  return `${base}/${part(p.workspace.name)}/project/${part(p.key)}`;
}
