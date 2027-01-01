// ui/components/text: an identifier in the monospaced font; an upper-case section heading.
import { div } from "gpui-kit";

import { tokens, type } from "../theme.js";

/** @param {string} text */
export function mono(text) {
  return div().map(type.data).child(text);
}

/** Muted, upper case. @param {string} text */
export function heading(text) {
  const t = tokens();
  return div().map(type.eyebrow).text_color(t.muted).child(text.toUpperCase());
}
