// project/view/overview: the parts of the open project's overview: its figures in a period and its epics.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { runDot } from "../../ui/components/dot.js";
import { openMenu } from "../../ui/components/menu.js";
import { failureView } from "../../ui/components/state.js";
import { mono } from "../../ui/components/text.js";
import { icons, own, radius, row, space, tokens, type } from "../../ui/theme.js";
import { chosenPeriod } from "../detail.js";
import { epicRows, PERIODS, periodItems, tiles } from "../presenter/overview.js";
import { retry } from "./fact.js";

/** @typedef {import("../detail.js").Part} Part */

const title = (/** @type {string} */ text) => div().map(type.item_title).child(text);
const muted = (/** @type {string} */ text) =>
  div().map(type.label).text_color(tokens().muted).whitespace_nowrap().child(text);

/** @param {string} uuid */
function periodButton(uuid) {
  const t = tokens();
  const period = chosenPeriod();
  return h_flex()
    .id("project-period")
    .h(row.item)
    .px(space.inline)
    .gap(space.inline_sm)
    .items_center()
    .rounded(radius.sm)
    .map(type.label)
    .text_color(t.muted)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() => openMenu(periodItems(uuid, period)))
    .child(PERIODS[period])
    .child(svg(icons.down).size(12));
}

/** @param {{ label: string, value: string, unit?: string }} o */
const tile = ({ label, value, unit }) =>
  v_flex()
    .gap(space.inline_xs)
    .child(muted(label))
    .child(
      h_flex()
        .items_end()
        .gap(space.inline_xs)
        .child(div().map(type.figure).child(value))
        .children(unit ? [muted(unit).pb(space.hair)] : []), // brings both lines of letters level,
    );

/** The figures; nothing for a reader who may not see them. @param {string} uuid @param {Part} part */
export function statistics(uuid, part) {
  const shown = tiles(uuid, part.data);
  const failure = classify(part.error);
  if (!shown && !failure) return [];
  return [
    v_flex()
      .id("project-statistics")
      .px(space.group)
      .gap(space.stack)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .child(title("Statistics"))
          .child(periodButton(uuid)),
      )
      .children(failure ? [failureView(failure, retry(uuid))] : [])
      .children(
        shown && !(failure && !part.data)
          ? [
              h_flex()
                .flex_wrap()
                .justify_between()
                .gap(space.gutter)
                .pr(space.inline)
                .children(shown.map(tile)),
            ]
          : [],
      ),
  ];
}

/** @param {ReturnType<typeof epicRows>[number]} e */
function epic(e) {
  const t = tokens();
  return h_flex()
    .id(`epic-${e.id}`)
    .p(space.inline)
    .gap(space.group)
    .items_center()
    .rounded(radius.sm)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() => void perform(e.action))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline_xs)
        .child(
          h_flex()
            .h(16)
            .gap(space.inline)
            .items_center()
            .child(mono(e.id).flex_none().text_color(t.muted))
            .children(e.dot ? [runDot(e.dot.state, { title: e.dot.title })] : []),
        )
        .child(div().min_w(0).truncate().child(e.title)),
    )
    .children(
      e.part === null
        ? []
        : [
            div()
              .id("epic-bar")
              .flex()
              .flex_none()
              .w(BAR)
              .h(6)
              .rounded_full()
              .bg(t.selected)
              .child(
                div()
                  .h(6)
                  .w(BAR * e.part)
                  .rounded_full()
                  .bg(own().run_running),
              ),
          ],
    )
    .child(muted(e.progress).flex_none().min_w(72).text_right());
}

/** How wide an epic's progress is when all is done. */
const BAR = 160;

/** The open epics; nothing without one. @param {string} uuid @param {Part} part */
export function epics(uuid, part) {
  const failure = classify(part.error);
  const rows = epicRows(part.data ?? []);
  if (!rows.length && !failure) return [];
  return [
    v_flex()
      .id("project-epics")
      .px(space.inline)
      .gap(space.hair)
      .child(div().px(space.inline).pb(space.inline_xs).child(title("Epics")))
      .children(failure ? [failureView(failure, retry(uuid))] : [])
      .children(rows.map(epic)),
  ];
}
