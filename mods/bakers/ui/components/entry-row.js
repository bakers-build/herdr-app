// ui/components/entry-row: the row of an entry with an identifier, a title and mostly a dot, in three forms,
// for a list as wide as the middle and for the two lists of the sidebar.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { radius, space, tokens } from "../theme.js";
import { runDot } from "./dot.js";
import { mono, note } from "./text.js";

/** @typedef {(e: any, cx: import("gpui-kit").Context) => void} Press */
/**
 * @typedef {{ form: "indented" | "wide" | "single", name: string, title: string,
 *   dot?: import("../../core/side.js").RowDot | null, on?: boolean, press: Press, tooltip?: string,
 *   notes?: { text: string, tone: string }[], after?: any[] }} Entry
 *   on: whether the keys are on it; indented and single show it
 */

/** The side of a tile that heads rows; the texts of those below it begin where it ends. */
export const TILE = 28;

/** What the rows of the sidebar share. @param {string} id @param {{ on?: boolean, press: Press }} o */
export function pressRow(id, { on = false, press }) {
  const t = tokens();
  return h_flex()
    .id(id)
    .flex_none()
    .min_w(0)
    .rounded(radius.sm)
    .cursor_pointer()
    .selected(on)
    .when(on, (el) => el.bg(t.selected))
    .hover((s) => (on ? s : s.bg(t.hover)))
    .on_click(press);
}

/** @param {Entry} o */
const mark = ({ dot }) => (dot ? [runDot(dot.state, { title: dot.title })] : []);
/** @param {Entry} o */
const name = (o) => mono(o.name).flex_none().text_color(tokens().muted);
const column = () => v_flex().flex_1().min_w(0).gap(space.inline_xs);
/** The identifier and the dot above the title. @param {Entry} o @param {boolean} [apart] the dot at the right */
const stacked = (o, apart = false) =>
  column()
    .child(
      h_flex()
        .h(16)
        .gap(space.inline)
        .items_center()
        .when(apart, (el) => el.justify_between())
        .child(name(o))
        .children(mark(o)),
    )
    .child(div().min_w(0).truncate().child(o.title));

/** @type {Record<Entry["form"], (id: string, o: Entry) => any>} */
const FORMS = {
  indented: (id, o) =>
    pressRow(id, o)
      .mt(space.hair)
      .p(space.inline)
      .gap(space.inline_xs)
      .child(div().w(TILE).flex_none())
      .child(stacked(o, true)),
  wide: (id, o) =>
    h_flex()
      .id(id)
      .p(space.inline)
      .gap(space.group)
      .items_center()
      .rounded(radius.sm)
      .cursor_pointer()
      .hover((s) => s.bg(tokens().hover))
      .on_click(o.press)
      .child(stacked(o))
      .children(o.after ?? []),
  single: (id, o) =>
    pressRow(id, o)
      .p(space.inline)
      .gap(space.inline)
      .when(Boolean(o.tooltip), (el) => el.tooltip(o.tooltip ?? ""))
      .children(mark(o))
      .child(
        column()
          .child(
            h_flex()
              .min_w(0)
              .gap(space.inline)
              .items_center()
              .child(name(o))
              .child(div().flex_1().min_w(0).truncate().child(o.title)),
          )
          .children((o.notes ?? []).map(({ text, tone }) => note(text, tone).min_w(0).truncate())),
      ),
};

/**
 * indented: the identifier left and the dot at the right edge, the title below; wide: the dot beside the
 * identifier, the title below, and `after` at the right end; single: the dot first, then identifier and
 * title in one line, the notes below.
 * @param {string} id @param {Entry} o
 */
export const entryRow = (id, o) => FORMS[o.form](id, o);
