// project/components/epics: the open epics of a project, each with how much of it is done.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { entryRow } from "../../ui/components/entry-row.js";
import { fact, title } from "../../ui/components/text.js";
import { own, space, tokens } from "../../ui/theme.js";

/** @typedef {{ id: string, title: string, dot: import("../../core/side.js").RowDot | null, part: number | null,
 *   progress: string, open: () => void }} Epic part: how much is done, 0 to 1; null without a ticket */

/** How wide an epic's progress is when all is done. */
const BAR = 160;

/** @param {number} part */
const bar = (part) =>
  div()
    .id("epic-bar")
    .flex()
    .flex_none()
    .w(BAR)
    .h(6)
    .rounded_full()
    .bg(tokens().selected)
    .child(
      div()
        .h(6)
        .w(BAR * part)
        .rounded_full()
        .bg(own().run_running),
    );

/** @param {Epic} e */
const epic = (e) =>
  entryRow(`epic-${e.id}`, {
    form: "wide",
    name: e.id,
    title: e.title,
    dot: e.dot,
    press: () => e.open(),
    after: [
      ...(e.part === null ? [] : [bar(e.part)]),
      fact(e.progress).flex_none().min_w(72).text_right(),
    ],
  });

/** @param {{ rows: Epic[], failure: any }} o */
export const epics = ({ rows, failure }) =>
  v_flex()
    .id("project-epics")
    .px(space.inline)
    .gap(space.hair)
    .child(div().px(space.inline).pb(space.inline_xs).child(title("Epics")))
    .children(failure ? [failure] : [])
    .children(rows.map(epic));
