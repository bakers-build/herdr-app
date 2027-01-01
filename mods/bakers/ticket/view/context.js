// ticket/view/context: the open ticket's own text in the middle (route ticket.context, the block
// ticket-body; cmd-shift-T), below its tabs; what it is stands in the header (presenter/head.js), what can
// be done with it in its menu and beside it. It has the selected ticket read and draws the chosen tab
// (view/canvas.js). The keys are view/document.js's. It publishes the ticket it shows as shared
// bakers.panelTicket ({ id, state }).
import { setShared } from "herdr";
import { chosenLeft } from "../../core/left.js";
import { lasting } from "../../core/signal.js";
import { invalidate } from "../../core/stale.js";
import { failureView, loading } from "../../ui/components/state.js";
import { keyboardTaker } from "../../ui/keyboard.js";
import { getStore, needsLoad, ready, serve } from "../store.js";
import { TEXT } from "./canvas.js";
import { Follower, scrolled } from "./follower.js";

export default class Panel extends Follower {
  /** @type {string | null} what the last read was for: ticket, refresh (the store's epoch) and how often
   *  a round told that the ticket had changed */
  key = null;
  /** @type {string | null} the ticket and state last published as bakers.panelTicket */
  shown = null;
  takeKeyboard = keyboardTaker("detail");

  /** Takes what the store has of the followed ticket. Asks for the ticket when it was selected, the
   *  tickets were refreshed or it changed, and it was not read since: a failure is not read again until
   *  then. With nothing but its comments stale it asks for those, once it is in front.
   *  @param {import("gpui-kit").Context} cx */
  check(cx) {
    serve(cx); // what a save here or an overlay asked for, also without a list or a status block
    const selected = super.check(cx);
    if (this.inFront) this.takeKeyboard(this.handle);
    const id = this.id;
    if (!id) return selected;
    const store = getStore();
    const key = this.readFor(id);
    const stale = key !== this.key && !store.isFresh(id);
    this.key = key;
    if (this.inFront && store.staleOf(id) === "comments") invalidate("comments", id);
    // It may run later, when another ticket shows: then it is not this panel's any more.
    if (stale)
      lasting(cx, () => {
        if (this.id === id) this.read(id);
      });
    return selected;
  }

  /** What a read of the ticket now is for. @param {string} id */
  readFor(id) {
    const store = getStore();
    return `${id}|${store.epoch()}|${store.outdated(id)}`;
  }

  /** Has the ticket read, unless that is under way. @param {string} id */
  read(id) {
    if (needsLoad()) {
      void ready();
      this.key = this.readFor(id); // that load reads the selected ticket too
    }
    const over = () => {};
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
    const known = d?.ticket?.identifier === id && !d.partial;
    const retry = () => this.read(id);
    if (!known)
      return root.child(doc.failure ? failureView(doc.failure, retry) : loading("Loading..."));
    this.publish(id, d.ticket.state);
    const draw = TEXT[chosenLeft("ticket", id)?.id ?? ""];
    return root.child(
      scrolled("panel", [
        ...(doc.failure ? [failureView(doc.failure, retry)] : []),
        ...(draw?.(this, this.view()) ?? []),
      ]),
    );
  }
}
