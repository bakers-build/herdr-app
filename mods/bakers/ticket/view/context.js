// ticket/view/context: the open ticket in the middle (route ticket.context, the block detail-ticket;
// cmd-shift-T), its text and documents; what can be done with it stands in the tabs beside it. It has
// the selected ticket and its activity read and draws, top to bottom in one scroll: the link to its
// project, the document's header and title, then the canvas zones (view/canvas.js) in the order of
// ticket/placement.js, the web ticket page's places. The document part and its keys (D, T and the
// ticket's action keys) are view/document.js. It publishes the ticket it shows as shared
// bakers.panelTicket ({ id, state }).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { setShared } from "herdr";
import { perform } from "../../core/actions.js";
import { lasting, share } from "../../core/signal.js";
import { invalidate } from "../../core/stale.js";
import { projectOf } from "../../project/state.js";
import { failureView, loading } from "../../ui/components/state.js";
import { keyboardTaker } from "../../ui/keyboard.js";
import { space, tokens } from "../../ui/theme.js";
import { needsYou } from "../needs.js";
import { PANEL_PLACEMENT } from "../placement.js";
import { full } from "../presenter/full.js";
import { getStore, needsLoad, ready, serve } from "../store.js";
import { runTerminal } from "../terminal.js";
import { CANVAS } from "./canvas.js";
import { Follower, scrolled } from "./follower.js";
import { place } from "./place.js";

/** The ticket's project, a link that opens it: the way back for a ticket opened from there.
 *  @param {any} ticket @returns {any[]} none while its project is not known */
function projectLink(ticket) {
  const uuid = ticket?.project;
  if (!uuid) return [];
  const t = tokens();
  return [
    div()
      .id("ticket-project")
      .self_start()
      .max_w_full()
      .truncate()
      .text_color(t.muted)
      .cursor_pointer()
      .hover((s) => s.text_color(t.foreground))
      .on_click(() => void perform(["project.open", uuid]))
      .child(`‹ ${projectOf(uuid)?.name ?? "Project"}`),
  ];
}

export default class Panel extends Follower {
  /** @type {string | null} what the last read was for: ticket, refresh (the store's epoch) and how often
   *  a round told that the ticket had changed */
  key = null;
  /** @type {import("../store.js").Activity | null} the activity asked for since the ticket was selected */
  asked = null;
  /** @type {string | null} the ticket and state last published as bakers.panelTicket */
  shown = null;
  takeKeyboard = keyboardTaker("detail");

  /** Takes what the store has of the followed ticket. Asks for the ticket when it was selected, the
   *  tickets were refreshed or it changed, and it was not read since: a failure is not read again until
   *  then. With nothing but its comments stale it asks for those, once it is in front.
   *  Asks for its activity when none is known for the content it now has; one that could not be read
   *  is asked for again when the ticket is selected again.
   *  @param {import("gpui-kit").Context} cx */
  check(cx) {
    serve(cx); // what a save here or an overlay asked for, also without a list or a status block
    const selected = super.check(cx);
    if (selected) share("bakers.docTab", null); // another ticket starts on its first document
    if (this.inFront) this.takeKeyboard(this.handle, this.doc?.editor?.inputs);
    if (selected) this.asked = null;
    const id = this.id;
    if (!id) return selected;
    const store = getStore();
    const key = this.readFor(id);
    const stale = key !== this.key && !store.isFresh(id);
    this.key = key;
    if (this.inFront && store.staleOf(id) === "comments") invalidate("comments", id);
    const has = this.asked ?? store.activity(id);
    const wanted = !has || (selected && has.failed) || (!has.beside && has.rev !== store.rev(id));
    const asked = wanted ? store.newActivity(id, selected && stale) : null;
    if (asked) this.asked = asked;
    // Either may run later, when another ticket shows: then it is not this panel's any more.
    if (stale)
      lasting(cx, () => {
        if (this.id === id) this.read(id, asked);
      });
    if (asked)
      lasting(cx, () => {
        if (this.asked === asked) void store.readActivity(id, asked);
      });
    return selected;
  }

  /** What a read of the ticket now is for. @param {string} id */
  readFor(id) {
    const store = getStore();
    return `${id}|${store.epoch()}|${store.outdated(id)}`;
  }

  /** Has the ticket read, unless that is under way. @param {string} id
   *  @param {import("../store.js").Activity | null} [activity] what is read beside it */
  read(id, activity = null) {
    if (needsLoad()) {
      void ready();
      this.key = this.readFor(id); // that load reads the selected ticket too
    }
    const over = () => {
      if (!activity?.beside) return;
      activity.beside = false;
      activity.rev = getStore().rev(id); // the rise of this read asks for no second activity
    };
    getStore().ensure(id).then(over, over); // the failure is the store's to tell (failureOf)
  }

  /** Publishes the ticket the panel shows, read in full, as shared bakers.panelTicket ({ id, state }):
   *  what the window shows without pixels (the E2E test reads it from shared.json). Only on a
   *  change, since a shared write redraws every copy. @param {string} id @param {string} state */
  publish(id, state) {
    const key = `${id}|${state}`;
    if (key === this.shown) return;
    this.shown = key;
    setShared("bakers.panelTicket", { id, state });
  }

  render() {
    const root = this.frame("ticket-panel");
    const doc = this.doc;
    const id = this.id;
    if (!id || !doc) return root.child(loading("No ticket selected"));
    const d = doc.detail;
    const known = d?.ticket?.identifier === id;
    const retry = () => this.read(id);
    if (!known || (d.partial && doc.failure)) {
      if (!doc.failure) return root.child(loading(`Loading ${id}...`));
      // The list's row may name the project although the ticket's own read failed.
      const back = known ? projectLink(d.ticket) : [];
      return root
        .children(
          back.map((link) => h_flex().flex_none().px(space.stack).pt(space.stack).child(link)),
        )
        .child(failureView(doc.failure, retry));
    }
    const page = full(d, {
      terminal: runTerminal(id, d.ticket.id),
      now: Date.now(),
      needs: needsYou(id, d.ticket.id),
    });
    // The list's row is all there is yet: header and title only; edits wait for the read.
    if (d.partial)
      return root.child(
        scrolled("panel", [
          ...projectLink(d.ticket),
          doc.header(page),
          doc.title(page),
          loading("Loading..."),
        ]),
      );
    this.publish(page.id, page.state);
    return root.child(
      scrolled("panel", [
        ...projectLink(d.ticket),
        ...(doc.failure ? [failureView(doc.failure, retry)] : []),
        doc.header(page),
        doc.title(page),
        ...place(PANEL_PLACEMENT.canvas, CANVAS, this, this.view()),
      ]),
    );
  }
}
