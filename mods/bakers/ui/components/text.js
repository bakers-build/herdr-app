// ui/components/text: the kinds of text: an identifier in the monospaced font, headings, what is muted.
import { div } from "gpui-kit";
import { tokens, type } from "../theme.js";

/** @param {string} text */
export function mono(text) {
  return div().map(type.data).child(text);
}

/** A value in the mono font: a branch, an address, a key. An identifier is mono(). @param {string} text */
export function plainMono(text) {
  return div().map(type.data_plain).child(text);
}

/** The name of a part. @param {string} text */
export const title = (text) => div().map(type.item_title).child(text);

/** Muted, in the style of what stands around it. @param {string} text */
export const muted = (text) => div().text_color(tokens().muted).child(text);

/** A short one beside or above a value, on one line. @param {string} text */
export const fact = (text) =>
  div().map(type.label).text_color(tokens().muted).whitespace_nowrap().child(text);

/** A small line below something. @param {string} text @param {string} [tone] a theme token */
export const note = (text, tone = "muted") =>
  div().map(type.meta).text_color(tokens()[tone]).child(text);

/** Muted, upper case. @param {string} text */
export function heading(text) {
  const t = tokens();
  return div().map(type.eyebrow).text_color(t.muted).child(text.toUpperCase());
}
