// ticket/view/comments (route ticket.comments): the tab Comments beside the open ticket: all of them,
// newest last, each by its author, type, age and first line. A click opens the full text in an
// overlay (view/comment.js). Comments are neither written nor edited from here.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openRoute } from "../../core/router.js";
import { radius, space, strong, tokens, type } from "../../ui/theme.js";
import { getStore } from "../store.js";
import { Follower } from "./follower.js";

/** The tab's words: how many there are, once they were read. @param {string} id */
export function commentsLabel(id) {
  const n = getStore().cached(id)?.comments?.length ?? 0;
  return n ? `Comments ${n}` : "Comments";
}

/** Author, type and age. @param {string[]} meta */
export function byline([author, ...rest]) {
  const t = tokens();
  return h_flex()
    .min_w(0)
    .gap(space.inline)
    .map(type.meta)
    .text_color(t.muted)
    .child(
      div()
        .map(strong)
        .text_color(t.foreground)
        .child(author ?? ""),
    )
    .children(rest.map((m) => div().child(m)));
}

export default class Comments extends Follower {
  /** @param {any} c a comment (presenter/full.js comments) */
  row(c) {
    const t = tokens();
    return v_flex()
      .id(`comment-${c.key}`)
      .min_w(0)
      .gap(space.hair)
      .px(space.inline)
      .py(space.inline_xs)
      .rounded(radius.sm)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => openRoute("ticket.comment", { ticket: this.id, comment: c.key }))
      .child(byline(c.meta))
      .child(
        div()
          .min_w(0)
          .truncate()
          .child(c.loaded ? c.firstLine : "Click to read"),
      );
  }

  render() {
    return this.tab("comments", (vm) =>
      vm.comments.length
        ? vm.comments.map((/** @type {any} */ c) => this.row(c))
        : [div().text_color(tokens().muted).child("No comments yet")],
    );
  }
}
