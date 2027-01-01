// ticket/view/canvas: the ticket's own text in the middle, one tab at a time (core/left.js; view/context.js
// draws the chosen one): Description with the Acceptance criteria, Plan and Summary, each the newest
// comment of its type. It is read here and written nowhere: title and description change on the web.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { markdown } from "../../ui/components/markdown.js";
import { facts } from "../../ui/components/list-row.js";
import { failureView } from "../../ui/components/state.js";
import { space, tokens, type } from "../../ui/theme.js";

/** A zone of the text, `zone-<id>`. @param {string} id @param {any[]} content */
const zone = (id, content) => v_flex().id(`zone-${id}`).gap(space.inline_xs).children(content);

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
  const t = tokens();
  return [
    zone("description", [
      text.description
        ? markdown("text-md-description", text.description)
        : div().text_color(t.muted).child("None yet."),
    ]),
    ...(text.acceptance
      ? [
          zone("acceptance-criteria", [
            div().map(type.item_title).child("Acceptance criteria"),
            body(panel, text.acceptance),
          ]),
        ]
      : []),
  ];
}

/** What it is, who wrote it and when, then the comment. @param {string} id @returns {(panel: any, vm: any) => any[]} */
const comment = (id) => (panel, vm) => {
  const c = vm.text[id];
  if (!c) return [];
  const failure = panel.doc?.bodyFailure;
  return [
    zone(id, [facts(c.meta), ...(failure ? [failureView(failure, null)] : []), body(panel, c)]),
  ];
};

/** What each tab draws, by its id (left.tab). @type {Record<string, (panel: any, vm: any) => any[]>} */
export const TEXT = { description, plan: comment("plan"), summary: comment("summary") };
