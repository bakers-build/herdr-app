// project/repository: reading projects and their environments through JSON:API (bb_project,
// bb_environment), and a project's address on the web.
import { read, search, serverUrl } from "../core/api.js";
import { asEnvironment } from "./model.js";

const INCLUDE = ["group_id", "group_id.workspace_id"];

export const listProjects = () =>
  search("bb_project", "bb_project", { sort: "name", include: INCLUDE, limit: 50, all: true });
/** @param {string} uuid */
export const readProject = (uuid) => read("bb_project", "bb_project", uuid, INCLUDE);

/** The project's environments the reader may see, by name. @param {string} project its uuid */
export async function listEnvironments(project) {
  const rows = await search("bb_environment", "bb_environment", {
    filter: [["project_id.id", "=", project]],
    sort: "name",
    fields: { "bb_environment--bb_environment": ["name", "tier", "branch", "base_url"] },
    limit: 50,
    all: true,
  });
  return rows.map(asEnvironment);
}

/** The project's page on the web; null while a part of its address is not known.
 *  @param {import("./model.js").Project} p @returns {string | null} */
export function webUrl(p) {
  const base = serverUrl();
  const slug = p.workspace?.slug;
  return base && slug && p.key ? `${base}/${slug}/project/${p.key.toLowerCase()}` : null;
}
