// ticket/view/context: the right panel's ticket child (route ticket.context, half of the work area,
// also while a run shows below it; cmd-shift-T), the ticket's work area. It follows the selected ticket
// (shared bakers.selected), loads it and its activity and draws, top to bottom in one scroll: the
// document's header, title and Needs-you card, then the canvas zones (view/canvas.js) and the
// inspector groups below them (view/inspector.js), in the order of ticket/placement.js, the web
// ticket page's places; nothing is pinned below it. The tabs Overview, Testing (only while the
// ticket carries ready-to-test) and Runs sit above them (view/testing.js); Testing or Runs takes
// their place when chosen. The document part and its keys (A, D, T and the ticket's action keys) are
// view/document.js. The panel never takes the focus; its keys work once clicked into. It
// publishes the ticket it shows as shared bakers.panelTicket ({ id, state }).
import { v_flex } from "gpui-base";
import { setShared, shared } from "herdr";
import { classify } from "../../core/errors.js";
import { runReason, runTerminal } from "../terminal.js";
import { selectedTicket } from "../tabs.js";
import { ready } from "../store.js";
import { TicketDocument } from "./document.js";
import { CANVAS } from "./canvas.js";
import { INSPECTOR } from "./inspector.js";
import { testingView, ticketTabs } from "./testing.js";
import { runsView } from "./canvas.js";
import { PANEL_PLACEMENT } from "../placement.js";
import { full } from "../presenter/full.js";
import { tokens, UI_FONT } from "../../ui/theme.js";
import { failureView, loading } from "../../ui/components/state.js";
import { listActivity } from "../repository.js";
import { context } from "../presenter/context.js";

const CHECK_MS = 300;

/**
 * The region's items drawn by their renderers, in the placement's order; a zone with nothing to
 * show is left out. An item without a renderer is a mistake in the placement: it throws.
 * @param {string[]} items @param {Record<string, (panel: any, vm: any, page: any) => any>} renderers
 * @param {any} panel @param {any} vm @param {any} page
 */
function place(items, renderers, panel, vm, page) {
  return items.flatMap((item) => {
    const draw = renderers[item];
    if (!draw) throw new Error(`No renderer for the panel's ${item}`);
    const el = draw(panel, vm, page);
    return el ? [el] : [];
  });
}

export default class Panel {
  /** @type {string | null} what the last load was for: ticket and refresh time */
  key = null;
  /** @type {string | null} the followed ticket */
  id = null;
  /** @type {TicketDocument | null} the followed ticket's document */
  doc = null;
  /** @type {any[] | null} */
  activity = null;
  activityServed = true;
  /** @type {string | null} the ticket and state last published as bakers.panelTicket */
  shown = null;
  /** @type {import("gpui-kit").FocusHandle} init sets it; never focused from here */
  handle = /** @type {any} */ (null);

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.check(cx);
    cx.timer.every(CHECK_MS, (cx) => this.check(cx));
  }

  following() {
    return selectedTicket();
  }

  /** Reloads when the followed ticket or the last refresh changed; no call otherwise. @param {import("gpui-kit").Context} cx */
  check(cx) {
    const id = this.following();
    const key = `${id}|${/** @type {any} */ (shared("bakers.needs"))?.updated ?? null}`;
    if (key === this.key) return;
    this.key = key;
    if (id !== this.id) {
      this.id = id;
      this.activity = null;
      this.activityServed = true;
      this.doc = id ? new TicketDocument(id, () => this.load(id)) : null;
    }
    if (!id) {
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      await this.load(id, cx);
      cx.notify();
    });
  }

  /** Loads the document and the activity of the followed ticket. @param {string} id @param {import("gpui-kit").Context} [cx] redraws as each part lands */
  async load(id, cx) {
    const doc = this.doc;
    if (!doc || doc.id !== id) return;
    // The detail and the activity (by identifier) are read together; each lands on its own.
    const draw = () => cx?.notify();
    await Promise.all([doc.load().then(draw), this.loadActivity(id).then(draw)]);
  }

  /** @param {string} id */
  async loadActivity(id) {
    let activity = null;
    let served = true;
    try {
      await ready();
      activity = await listActivity(id);
    } catch (e) {
      served = classify(e)?.kind !== "api";
    }
    // Another ticket may be followed by now: its activity is not this one's.
    if (this.id !== id) return;
    this.activity = activity;
    this.activityServed = served;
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
    const t = tokens();
    const root = v_flex()
      .id("ticket-panel")
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .font_family(UI_FONT)
      .text_size(12)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => {
        if (!this.doc?.onKey(e, cx)) return;
        cx.stop_propagation();
        cx.notify();
      });
    const doc = this.doc;
    if (!this.id || !doc) return root.child(loading("No ticket selected"));
    const d = doc.detail;
    if (!d || d.ticket?.identifier !== this.id || (d.partial && doc.failure))
      return root.child(
        doc.failure ? failureView(doc.failure, null) : loading(`Loading ${this.id}...`),
      );
    const terminal = runTerminal(this.id, d.ticket.id);
    const now = Date.now();
    const vm = context(d, {
      terminal,
      reason: runReason({ runs: d.runs, claim_machine: d.ticket.claim_machine }, terminal),
      now,
      activity: this.activity,
      activityServed: this.activityServed,
    });
    const page = full(d, { terminal, now });
    // The list's row is all there is yet: header and title only; edits wait for the read.
    if (d.partial)
      return root.child(
        v_flex()
          .id("panel-scroll")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .p(12)
          .child(
            v_flex()
              .id("panel-content")
              .flex_none()
              .gap(14)
              .child(doc.header(page))
              .child(doc.title(page))
              .child(loading("Loading...")),
          ),
      );
    this.publish(page.id, page.state);
    const card = doc.card(page.needs);
    const tab = doc.shownTab();
    return root.child(
      v_flex()
        .id("panel-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(12)
        // One column of its own height: children of the scrolling flex would shrink instead.
        .child(
          v_flex()
            .id("panel-content")
            .flex_none()
            .gap(14)
            .child(doc.header(page))
            .child(doc.title(page))
            .when(Boolean(card), (el) => el.child(card ?? ""))
            .child(ticketTabs(doc, tab))
            .children(
              tab === "testing"
                ? [testingView(vm)]
                : tab === "runs"
                  ? [runsView(vm)]
                  : [
                      ...place(PANEL_PLACEMENT.canvas, CANVAS, this, vm, page),
                      ...place(PANEL_PLACEMENT.inspector, INSPECTOR, this, vm, page),
                    ],
            ),
        ),
    );
  }
}
