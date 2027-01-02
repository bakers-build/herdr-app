// ticket/view/canvas: the ticket's own text in the middle, one tab at a time (core/left.js; view/context.js
// draws the chosen one): Description with the Acceptance criteria, Plan and Summary, each the newest
// comment of its type, and Testing (view/testing.js). It is read here and written nowhere: title and
// description change on the web.
import { markdown } from "../../ui/components/markdown.js";
import { failureView } from "../../ui/components/state.js";
import { muted } from "../../ui/components/text.js";
import { byline, unread, zone } from "../components/text.js";
import { testing } from "./testing.js";

/** A comment's text, or what has it read when it came without one (one that is not the newest any more).
 *  @param {any} panel @param {any} c */
function body(panel, c) {
  if (c.loaded) return markdown(`text-md-${c.key}`, c.body);
  return unread((_e, cx) => panel.doc.readBody(c.key, cx));
}

/** @param {any} panel @param {any} vm */
function description(panel, { text }) {
  const none = () => muted("None yet.");
  const criteria = text.acceptance ? body(panel, text.acceptance) : none();
  return [
    zone("description", [
      text.description ? markdown("text-md-description", text.description) : none(),
    ]),
    zone("acceptance-criteria", [criteria], { title: "Acceptance criteria" }),
  ];
}

/** Who wrote it and when, then the comment. @param {string} id @returns {(panel: any, vm: any) => any[]} */
const comment = (id) => (panel, vm) => {
  const c = vm.text[id];
  if (!c) return [];
  const failure = panel.doc?.bodyFailure;
  const [, author, age] = c.meta;
  const by = byline([author, c.type, age].filter(Boolean));
  const text = [by, ...(failure ? [failureView(failure, null)] : []), body(panel, c)];
  return [zone(id, text, { loose: true })];
};

/** What each tab draws, by its id (left.tab). @type {Record<string, (panel: any, vm: any) => any[]>} */
export const TEXT = {
  description,
  plan: comment("plan"),
  summary: comment("summary"),
  testing,
};
