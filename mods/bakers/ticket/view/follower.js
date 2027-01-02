// ticket/view/follower: what the views of the open ticket share, the middle (view/context.js) and the
// tabs beside it: they follow the selected ticket (shared bakers.selected), hold its document
// (view/document.js) with what the store has of it, and take the ticket's keys once clicked into.
// Only the middle has the ticket read; the tabs draw what came.
import { front } from "../../core/front.js";
import { tabShows } from "../../core/side.js";
import { follow } from "../../core/signal.js";
import { panel, scrolled } from "../../ui/components/panel.js";
import { failureView, loading } from "../../ui/components/state.js";
import { keyboardHolder } from "../../ui/keyboard.js";
import { context } from "../presenter/context.js";
import { requestTicket } from "../store.js";
import { selectedTicket } from "../tabs.js";
import { runReason, runRefused, runTerminal } from "../terminal.js";
import { TicketDocument } from "./document.js";

export class Follower {
  /** @type {string | null} the followed ticket */
  id = null;
  /** @type {TicketDocument | null} the followed ticket's document */
  doc = null;
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  /** @type {string | null} the tab beside the ticket it is drawn in; null: it is the middle, the detail */
  beside = null;
  /** @type {import("gpui-base").ScrollHandle | null} a tab's that brings its rows into sight itself */
  scroll = null;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    const take = keyboardHolder(
      this.beside ? `ticket-${this.beside}` : "detail",
      this.handle,
      () => this.onScreen,
    );
    follow(cx, (cx) => {
      this.check(cx);
      if (this.onScreen) take();
    });
    this.check(cx);
    if (this.onScreen) take();
  }

  /** Takes the selected ticket and what the store has of it. @param {any} _cx
   *  @returns {boolean} whether another one was selected */
  check(_cx) {
    const id = selectedTicket();
    const other = id !== this.id;
    if (other) {
      this.id = id;
      this.doc = id ? new TicketDocument(id) : null;
    }
    this.doc?.take();
    return other;
  }

  /** The ticket was read in full: before that the list's row is all there is. */
  get ready() {
    const d = this.doc?.detail;
    return d?.ticket?.identifier === this.id && !d.partial;
  }

  /** Whether this view's ticket is in front. */
  get inFront() {
    return this.id !== null && front() === "ticket";
  }

  /** Whether this view is on screen. */
  get onScreen() {
    return this.beside ? tabShows("ticket", this.beside) : this.inFront;
  }

  /** The ticket as drawn: its sections, properties, runs and what else the tabs show. */
  view() {
    const id = /** @type {string} */ (this.id);
    const d = /** @type {TicketDocument} */ (this.doc).detail;
    const terminal = runTerminal(id, d.ticket.id);
    return context(d, {
      reason: runRefused(id)
        ? "Herdr could not show its terminal; Show agent tries again"
        : runReason({ runs: d.runs, claim_machine: d.ticket.claim_machine }, terminal),
      now: Date.now(),
    });
  }

  /** A key pressed in the view: the ticket's keys; true when it acted.
   *  @param {any} e @param {any} cx @returns {boolean} */
  onKey(e, cx) {
    return this.doc?.onKey(e, cx) ?? false;
  }

  /** The view's frame, which takes the keyboard on a press and then the ticket's keys.
   *  @param {string} id @param {any[]} children */
  frame(id, children) {
    return panel(id, {
      focus: this.handle,
      onKey: (e, cx) => {
        if (!this.onKey(e, cx)) return;
        cx.stop_propagation();
        cx.notify();
      },
      children,
    });
  }

  /** A tab: `draw` once the ticket was read, before that why there is nothing.
   *  @param {string} name @param {(vm: any) => any[]} draw */
  tab(name, draw) {
    return this.frame(`side-${name}`, [this.within(name, draw)]);
  }

  /** What stands in a tab. @param {string} name @param {(vm: any) => any[]} draw */
  within(name, draw) {
    const id = this.id;
    if (!id) return loading("No ticket selected");
    if (this.ready) return scrolled(name, draw(this.view()), "list", this.scroll);
    const failure = this.doc?.failure;
    return failure ? failureView(failure, () => requestTicket(id)) : loading("Loading...");
  }
}
