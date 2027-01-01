// ticket/view/canvas: the ticket's own text in the middle, one tab at a time (core/left.js; view/context.js
// draws the chosen one): Description with the Acceptance criteria, Plan and Summary, each the newest
// comment of its type, and Testing (view/testing.js). It is read here and written nowhere: title and
// description change on the web.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { markdown } from "../../ui/components/markdown.js";
import { failureView } from "../../ui/components/state.js";
import { space, tokens, type } from "../../ui/theme.js";
import { testing } from "./testing.js";

/** A zone of the text, `zone-<id>`. @param {string} id @param {any[]} content */
const zone = (id, content, gap = space.inline_xs) =>
  v_flex().id(`zone-${id}`).gap(gap).children(content);

/** A comment's text, or what has it read when it came without one (one that is not the newest any more).
 *  @param {any} panel @param {any} c */
function body(panel, c) {
  if (c.loaded) return markdown(`text-md-${c.key}`, c.body);
  return div()
    .id("text-read")
    .text_color(tokens().muted)
    .cursor_pointer()
    .on_click((_e, cx) => panel.doc.readBody(c.key, cx))
    .child("Click to read");
}

/** @param {any} panel @param {any} vm */
function description(panel, { text }) {
  const none = () => div().text_color(tokens().muted).child("None yet.");
  return [
    zone("description", [
      text.description ? markdown("text-md-description", text.description) : none(),
    ]),
    zone("acceptance-criteria", [
      div().map(type.item_title).child("Acceptance criteria"),
      text.acceptance ? body(panel, text.acceptance) : none(),
    ]),
  ];
}

/** Who wrote it, what it is and when. @param {any} c */
function byline(c) {
  const [, author, age] = c.meta;
  return h_flex()
    .gap(space.inline)
    .map(type.meta)
    .text_color(tokens().muted)
    .children([author, c.type, age].filter(Boolean).map((text) => div().child(text)));
}

/** Who wrote it and when, then the comment. @param {string} id @returns {(panel: any, vm: any) => any[]} */
const comment = (id) => (panel, vm) => {
  const c = vm.text[id];
  if (!c) return [];
  const failure = panel.doc?.bodyFailure;
  const text = [byline(c), ...(failure ? [failureView(failure, null)] : []), body(panel, c)];
  return [zone(id, text, space.inline)];
};

/** What each tab draws, by its id (left.tab). @type {Record<string, (panel: any, vm: any) => any[]>} */
export const TEXT = {
  description,
  plan: comment("plan"),
  summary: comment("summary"),
  testing,
};
