// project/repository: reading projects and their environments through JSON:API (bb_project,
// bb_environment), its figures and epics, and a project's address on the web.
import { inParts, read, readAttributes, search, serverUrl } from "../core/api.js";
import { asEnvironment, asEpic, asFigures } from "./model.js";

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

/** The project's figures in a period; null when the reader may not see them or the server has none.
 *  @param {string} project its uuid @param {string} period */
export async function readFigures(project, period) {
  try {
    const query = { project_id: project, "filter[period]": period };
    const answer = await readAttributes("bakers/statistics/project_overview", query);
    return answer && asFigures(answer);
  } catch (/** @type {any} */ e) {
    if (e?.code === 403 || e?.code === 404) return null;
    throw e;
  }
}

const TICKET = "bb_ticket--bb_ticket";

/** The project's open epics, the last changed first, with their children. @param {string} project its uuid */
export async function listEpics(project) {
  const epics = await search("bb_ticket", "bb_ticket", {
    filter: [
      ["project_id.id", "=", project],
      ["ticket_type.name", "=", "epic"],
      ["closed", "=", false],
    ],
    sort: "-changed",
    fields: { [TICKET]: ["identifier", "title"] },
    limit: 50,
    all: true,
  });
  const children = await inParts(
    epics.map((e) => e.id),
    (ids) =>
      search("bb_ticket", "bb_ticket", {
        filter: [["parent_id.id", "IN", ids]],
        sort: "id",
        fields: { [TICKET]: ["closed", "parent_id"] },
        limit: 50,
        all: true,
      }),
  );
  return epics.map((e) => asEpic(e, children));
}

/** The project's page on the web; null while a part of its address is not known.
 *  @param {import("./model.js").Project} p @returns {string | null} */
export function webUrl(p) {
  const base = serverUrl();
  const slug = p.workspace?.slug;
  return base && slug && p.key ? `${base}/${slug}/project/${p.key.toLowerCase()}` : null;
}
