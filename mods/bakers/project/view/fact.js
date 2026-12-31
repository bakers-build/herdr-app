// project/view/fact: what the middle and the tab Properties of the open project draw alike: a titled
// part, and why the project could not be read.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { classify } from "../../core/errors.js";
import { failureView } from "../../ui/components/state.js";
import { heading } from "../../ui/components/text.js";
import { space, tokens } from "../../ui/theme.js";
import { loadProject } from "../detail.js";

/** @param {string} id @param {string} title @param {any[]} children */
export const section = (id, title, children) =>
  v_flex().id(`project-${id}`).gap(space.inline_xs).child(heading(title)).children(children);

/** A part that says in words when it holds nothing. @param {string} id @param {string} title
 *  @param {string | null} none @param {() => any[]} children */
export const fact = (id, title, none, children) =>
  section(id, title, none ? [div().text_color(tokens().muted).child(none)] : children());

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
