// ticket/view/comments (route ticket.comments): the tab Comments beside the open ticket: all of them,
// newest last, each by its type, author, age and first line; the question the agent waits on has its
// dot. A click opens the full text in an overlay (view/comment.js). Comments are neither written nor
// edited from here.
import { div } from "gpui-kit";
import { openRoute } from "../../core/router.js";
import { listRow, ruled } from "../../ui/components/list-row.js";
import { space, tokens } from "../../ui/theme.js";
import { needsYou } from "../needs.js";
import { getStore } from "../store.js";
import { Follower } from "./follower.js";

/** How many there are, once they were read. @param {string} id */
export const commentCount = (id) => getStore().cached(id)?.comments?.length ?? 0;

export default class Comments extends Follower {
  /** The newest question while the run's agent waits for its answer. @param {any[]} comments */
  asked(comments) {
    const id = /** @type {string} */ (this.id);
    const needs = needsYou(id, this.doc?.detail?.ticket?.id);
    if (needs?.kind !== "question") return null;
    const key = comments.filter((c) => c.type === "question").at(-1)?.key;
    return { key, dot: { state: /** @type {const} */ ("attention"), title: needs.text } };
  }

  render() {
    return this.tab("comments", ({ comments }) => {
      if (!comments.length)
        return [div().p(space.inline).text_color(tokens().muted).child("No comments yet")];
      const asked = this.asked(comments);
      return ruled(
        comments.map((/** @type {any} */ c) =>
          listRow(`comment-${c.key}`, {
            meta: c.meta,
            title: c.loaded ? c.firstLine : "Click to read",
            dot: asked && asked.key === c.key ? asked.dot : null,
            onClick: () => openRoute("ticket.comment", { ticket: this.id, comment: c.key }),
          }),
        ),
      );
    });
  }
}
