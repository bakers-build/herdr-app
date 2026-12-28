// project/presenter/list: the Projects tab's rows: the projects under their workspace, narrowed
// by the search, each with the numbers other modules count for it (registry type project.count:
// { order, state(), of(uuid), text(n), retry? }).
import { all } from "../../core/registry.js";

/** @typedef {import("../model.js").Project} Project */
/** @typedef {{ workspace: { uuid: string, name: string }, projects: Project[] }} Group */
/** @typedef {{ heading: string, key: string }} Heading */
/** @typedef {{ project: Project, workspace: string, counts: string[] }} Row */

export const KEY_HINT =
  "Enter or a double click shows the project in the panel, / the search, Esc clears it, R refreshes. Up and down move the selection.";

/**
 * A project's numbers in words. A number not read yet shows as …, one that could not be read as –;
 * after a failed refresh the last numbers stay.
 * @param {string} project its uuid @returns {string[]}
 */
export const countTexts = (project) =>
  all("project.count").map((c) => {
    const { loaded, error } = c.state();
    return c.text(loaded ? c.of(project) : error ? "–" : "…");
  });

/**
 * The rows to draw: per workspace a heading, then its projects; a workspace without a match is
 * left out. The search is a part of the name, the key or the workspace's name, whatever the case.
 * @param {Group[]} groups @param {string} query @param {(project: string) => string[]} counts
 * @returns {(Heading | Row)[]}
 */
export function listItems(groups, query, counts) {
  const q = query.trim().toLowerCase();
  return groups.flatMap(({ workspace, projects }) => {
    const found = projects.filter((p) =>
      [p.name, p.key, workspace.name].some((v) => v.toLowerCase().includes(q)),
    );
    if (!found.length) return [];
    return [
      { heading: workspace.name, key: workspace.uuid },
      ...found.map((p) => ({ project: p, workspace: workspace.name, counts: counts(p.uuid) })),
    ];
  });
}
