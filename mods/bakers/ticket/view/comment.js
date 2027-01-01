// ticket/view/comment (route ticket.comment, a dialog; props.ticket, props.comment): one comment's
// full text. One read without its text (an older plan, spec or summary) is read here. Esc closes it.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { button } from "../../ui/components/button.js";
import { facts } from "../../ui/components/list-row.js";
import { markdown } from "../../ui/components/markdown.js";
import { failureView, loading } from "../../ui/components/state.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";
import { comments } from "../presenter/full.js";
import { TicketDocument } from "./document.js";
import { scrolled } from "./follower.js";

export default class Comment {
  /** @type {TicketDocument} init makes it */
  doc = /** @type {any} */ (null);
  key = "";

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const { ticket, comment } = props();
    this.key = comment;
    this.doc = new TicketDocument(ticket);
    this.doc.readBody(comment, cx);
  }

  /** @param {any} c */
  body(c) {
    const failure = this.doc.bodyFailure;
    if (failure)
      return failureView(failure, (_e, cx) => {
        this.doc.readBody(this.key, cx);
        cx.notify();
      });
    return c.loaded
      ? scrolled("comment", [markdown(`comment-md-${c.key}`, c.body)])
      : loading("Loading...");
  }

  render() {
    const t = tokens();
    const c = comments(this.doc.detail ?? {}, Date.now()).find(
      (/** @type {any} */ x) => x.key === this.key,
    );
    return v_flex()
      .id("comment")
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .rounded(radius.sm) // as its frame
      .map(type.body)
      .text_color(t.foreground)
      .child(
        h_flex()
          .id("comment-head")
          .flex_none()
          .h(row.bar)
          .px(space.stack)
          .gap(space.inline)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(facts(c?.meta ?? ["Comment"]))
          .child(div().flex_1())
          .child(
            button("comment-close", "Close", () => closeOverlay(props().overlay), {
              h: row.control_sm,
            }),
          ),
      )
      .child(c ? this.body(c) : loading("This comment is not there any more."));
  }
}
