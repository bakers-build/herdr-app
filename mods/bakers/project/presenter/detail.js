// project/presenter/detail: the open project in words: what each of its fields says while it is
// read, when bakers holds nothing and when the reader may not see it.

export const LOADING = "Loading…";
export const NONE = "None";
export const HIDDEN = "Not readable for you";
/** The server only leaves out environments the reader may not see, so none is never certain. */
export const NO_ENVIRONMENT = "None that you can see";
export const NO_ADDRESS = "The address of its web page is not known";

/**
 * A field that has nothing to show, in words; null when it holds a value.
 * @param {import("../model.js").ProjectDetail | null} project null: not read yet
 * @param {"description" | "repository"} field @returns {string | null}
 */
export function missing(project, field) {
  if (!project) return LOADING;
  const value = project[field];
  return value === undefined ? HIDDEN : value === null ? NONE : null;
}

/** What an environment says beside its name. @param {import("../model.js").Environment} e
 *  @returns {string[]} */
export const environmentFacts = (e) => [e.tier, e.branch].filter((v) => v !== null);
