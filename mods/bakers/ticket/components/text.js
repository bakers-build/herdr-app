// ticket/components/text: the ticket's own text in the middle: its zones, who wrote a comment, and what has
// one read that came without its text.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { title as heading } from "../../ui/components/text.js";
import { space, tokens, type } from "../../ui/theme.js";

/** A part of the text, `zone-<id>`. @param {string} id @param {any[]} children
 *  @param {{ title?: string, loose?: boolean }} [o] loose: with more room between its parts */
export const zone = (id, children, { title, loose = false } = {}) =>
  v_flex()
    .id(`zone-${id}`)
    .gap(loose ? space.inline : space.inline_xs)
    .children([...(title ? [heading(title)] : []), ...children]);

/** Who wrote it, what it is and when. @param {string[]} texts */
export const byline = (texts) =>
  h_flex()
    .gap(space.inline)
    .map(type.meta)
    .text_color(tokens().muted)
    .children(texts.map((text) => div().child(text)));

/** @param {(e: any, cx: import("gpui-kit").Context) => void} onRead */
export const unread = (onRead) =>
  div()
    .id("text-read")
    .text_color(tokens().muted)
    .cursor_pointer()
    .on_click(onRead)
    .child("Click to read");
