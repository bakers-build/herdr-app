// project/view/fact: what the middle and the tab Properties of the open project draw alike: why
// the project could not be read, with Retry.
import { div } from "gpui-kit";
import { classify } from "../../core/errors.js";
import { failureView } from "../../ui/components/state.js";
import { loadProject } from "../detail.js";

/** Reads the project again, as Retry. @param {string} uuid */
export const retry = (uuid) => (/** @type {any} */ _e, /** @type {any} */ cx) =>
  void cx.spawn(() => loadProject(uuid));

/** Why the project's own read failed, with Retry; null when it did not.
 *  @param {import("../detail.js").Part} part @param {string} uuid */
export function projectFailure(part, uuid) {
  const failure = classify(part.error);
  return (
    failure &&
    div()
      .id("project-failure")
      .child(failureView(failure, retry(uuid)))
  );
}
