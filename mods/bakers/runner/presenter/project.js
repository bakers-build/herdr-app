// runner/presenter/project: where a runner is operated: its project, when the user can open it. It
// takes the runner, not its uuid, so the store can use it.
import { projectOf } from "../../project/state.js";

/** The project of a runner to open; null without a runner or a project among the listed readable
 *  ones. @param {import("../model.js").Runner | null} runner @returns {string | null} */
export const openableProject = (runner) => projectOf(runner?.project?.uuid)?.uuid ?? null;
