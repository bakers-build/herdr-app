// ticket/view/comment (route ticket.comment, a dialog; props.ticket, props.comment): one comment's
// full text. One read without its text (an older plan, spec or summary) is read here. Esc closes it.
import { closeOverlay, props } from "herdr";
import { markdown } from "../../ui/components/markdown.js";
import { scrolled } from "../../ui/components/panel.js";
import { failureView, loading } from "../../ui/components/state.js";
import { commentDialog } from "../components/comment.js";
import { comments } from "../presenter/full.js";
import { TicketDocument } from "./document.js";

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
      ? scrolled("comment", [markdown(`comment-md-${c.key}`, c.body)], "text")
      : loading("Loading...");
  }

  render() {
    const c = comments(this.doc.detail ?? {}, Date.now()).find(
      (/** @type {any} */ x) => x.key === this.key,
    );
    return commentDialog({
      meta: c?.meta ?? ["Comment"],
      onClose: () => void closeOverlay(props().overlay),
      body: c ? this.body(c) : loading("This comment is not there any more."),
    });
  }
}
