// ui/components/text: the kinds of text: an identifier in the monospaced font, headings, what is muted.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { space, strong, tokens, type } from "../theme.js";
import { count } from "./count.js";

/** @param {string} text */
export function mono(text) {
  return div().map(type.data).child(text);
}

/** A value in the mono font: a branch, an address, a key. An identifier is mono().
 *  @param {string} text @param {{ muted?: boolean }} [o] */
export const plainMono = (text, { muted = false } = {}) =>
  div()
    .map(type.data_plain)
    .when(muted, (el) => el.text_color(tokens().muted))
    .child(text);

/** Cut where its place ends. @param {string} text */
export const oneLine = (text) => div().truncate().child(text);

/** The name of a part. @param {string} text */
export const title = (text) => div().map(type.item_title).child(text);

/** Muted, in the style of what stands around it. @param {string} text */
export const muted = (text) => div().text_color(tokens().muted).child(text);

/** Muted, with the room of a row: in place of rows or above them. @param {string} text */
export const hint = (text) => muted(text).p(space.inline);

/** A short one beside or above a value, on one line. @param {string} text */
export const fact = (text) =>
  div().map(type.label).text_color(tokens().muted).whitespace_nowrap().child(text);

/** A small line below something.
 *  @param {string} text @param {string} [tone] a theme token @param {{ id?: string }} [o] */
export const note = (text, tone = "muted", { id } = {}) =>
  div()
    .when(Boolean(id), (el) => el.id(id ?? ""))
    .map(type.meta)
    .text_color(tokens()[tone])
    .child(text);

/** What stands in place of a list's rows. @param {string} text @param {{ tall?: boolean }} [o] tall: with
 *  the room of a row above and below it */
export const emptyNote = (text, { tall = false } = {}) =>
  muted(text)
    .px(space.inline_xs)
    .when(tall, (el) => el.py(space.inline));

/** The name of a list with how many it has. @param {string} id @param {string} text @param {number} n */
export const countedTitle = (id, text, n) =>
  h_flex()
    .id(id)
    .flex_none()
    .px(space.stack)
    .pt(space.stack)
    .gap(space.inline)
    .items_center()
    .child(div().map(type.label).map(strong).child(text))
    .children(n ? [count(n)] : []);

/** Muted, upper case. @param {string} text */
export function heading(text) {
  const t = tokens();
  return div().map(type.eyebrow).text_color(t.muted).child(text.toUpperCase());
}
