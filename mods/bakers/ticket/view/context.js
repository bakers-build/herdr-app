// ticket/view/context: the right panel's ticket child (route ticket.context, 70 % of the work
// area, also while a run shows below it; cmd-shift-T), the ticket's work area. It follows the selected ticket
// (shared bakers.selected), has it and its activity read and draws, top to bottom in one scroll: the
// link to its project, the document's header and title, then the canvas zones
// (view/canvas.js) and the inspector groups (view/inspector.js), in the order of ticket/placement.js, the web ticket page's
// places. From INSPECTOR_BESIDE_MIN wide on, the inspector is a column beside the canvas and each
// scrolls on its own, as on the web; a narrower panel stacks it below the canvas in one scroll. The tabs Overview, Testing (only while the
// ticket carries ready-to-test) and Runs sit above them (view/testing.js); Testing or Runs takes
// their place when chosen. The document part and its keys (D, T and the ticket's action keys) are
// view/document.js. The panel never takes the focus; its keys work once clicked into. It
// publishes the ticket it shows as shared bakers.panelTicket ({ id, state }).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { setShared, settings } from "herdr";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { follow, lasting, signal } from "../../core/signal.js";
import { projectOf } from "../../project/state.js";
import { runReason, runTerminal } from "../terminal.js";
import { selectedTicket } from "../tabs.js";
import { needsYou } from "../needs.js";
import { getStore, needsLoad, ready, serve } from "../store.js";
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
import { endNote, fieldNote, NOTE_MS } from "../fields.js";
import { InlineField } from "./inline-field.js";
import { context } from "../presenter/context.js";

/** The inspector column's width, as the web's inspector beside its canvas. */
export const INSPECTOR_WIDTH = 320;
/** From this panel width on the inspector is a column beside the canvas; below it, the canvas
 *  would be narrower than about 440 pixels, so the inspector stacks below the canvas. */
export const INSPECTOR_BESIDE_MIN = 760;

/** One column of the wide Overview, scrolling on its own. @param {string} id @param {any[]} items */
function column(id, items) {
  return v_flex()
    .id(id)
    .min_h(0)
    .overflow_y_scrollbar()
    .p(12)
    .child(v_flex().id(`${id}-content`).flex_none().gap(14).children(items));
}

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

export default class Panel {
  /** @type {string | null} what the last read was for: ticket and refresh (the store's epoch) */
  key = null;
  /** The content of the ticket that shows (the store's rev). */
  rev = 0;
  /** @type {object | null} the first read of a ticket just selected: the activity is read beside it */
  opening = null;
  /** @type {string | null} the followed ticket */
  id = null;
  /** @type {TicketDocument | null} the followed ticket's document */
  doc = null;
  /** @type {any[] | null} */
  activity = null;
  activityServed = true;
  /** Counts the activity reads; an older one landing later is dropped. */
  activityReads = 0;
  /** @type {string | null} the ticket and state last published as bakers.panelTicket */
  shown = null;
  /** @type {number | null} the panel's laid-out width; null before the first layout */
  width = null;
  /** @type {import("gpui-kit").FocusHandle} init sets it; never focused from here */
  handle = /** @type {any} */ (null);

  /** @type {string | null} the last save's note handled (ticket and time): only a new one opens Relations */
  noted = null;
  /** @type {Set<string>} the fields whose save from the panel itself (a label's ×) is under way */
  saving = new Set();

  /** @type {InlineField} Estimate and Origin edited in place; init makes it */
  inline = /** @type {any} */ (null);

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.inline = new InlineField();
    follow(cx, (cx) => this.check(cx));
    this.check(cx);
  }

  following() {
    return selectedTicket();
  }

  /** Takes what the store has of the followed ticket. Asks for the ticket when it was selected or
   *  the tickets were refreshed and it was not read since: a failure is not read again until then.
   *  Asks for its activity when it was selected or a read brought new content.
   *  @param {import("gpui-kit").Context} cx */
  check(cx) {
    serve(cx); // what a save here or an overlay asked for, also without a list or a status block
    const id = this.following();
    const selected = id !== this.id;
    if (selected) {
      this.id = id;
      this.inline?.cancel();
      this.activity = null;
      this.activityServed = true;
      this.opening = null;
      this.doc = id ? new TicketDocument(id) : null;
    }
    if (!id) return;
    this.doc?.take();
    this.takeNote(id, cx);
    const store = getStore();
    const key = `${id}|${store.epoch()}`;
    const stale = key !== this.key && !store.isFresh(id);
    this.key = key;
    const rev = store.rev(id);
    const changed = rev !== this.rev && !this.opening;
    this.rev = rev;
    // Either may run later, when another ticket shows: then it is not this panel's any more.
    if (stale)
      lasting(cx, () => {
        if (this.id === id) this.read(id, selected);
      });
    if (selected || changed)
      lasting(cx, () => {
        if (this.id === id) void this.loadActivity(id);
      });
  }

  /** Has the ticket read, unless that is under way. @param {string} id
   *  @param {boolean} [first] it was just selected */
  read(id, first = false) {
    const own = first ? {} : null;
    if (own) this.opening = own;
    if (needsLoad()) {
      void ready();
      this.key = `${id}|${getStore().epoch()}`; // that load reads the selected ticket too
    }
    const over = () => {
      if (!own || this.opening !== own) return;
      this.opening = null;
      this.rev = getStore().rev(id); // the rise of this read asks for no second activity
    };
    getStore().ensure(id).then(over, over); // the failure is the store's to tell (failureOf)
  }

  /** A save's note (ticket/fields.js) opens Relations for one of its fields, once, and goes after
   *  NOTE_MS. @param {string} id @param {import("gpui-kit").Context} cx */
  takeNote(id, cx) {
    const note = fieldNote(id);
    const noted = note ? `${note.ticket}|${note.field}|${note.at}` : null;
    if (!note || noted === this.noted) return;
    this.noted = noted;
    if (PANEL_PLACEMENT.relations.includes(note.field)) this.doc?.disclosed.add("relations");
    const rest = Math.max(0, note.at + NOTE_MS - Date.now());
    lasting(cx, (cx) => void cx.timer.after(rest, () => endNote(note)));
  }

  /** @param {string} id */
  async loadActivity(id) {
    const read = ++this.activityReads;
    let activity = null;
    let served = true;
    try {
      activity = await listActivity(id);
    } catch (e) {
      served = classify(e)?.kind !== "api";
    }
    // Read again meanwhile, or another ticket selected whose own read may still wait.
    if (read !== this.activityReads || this.id !== id) return;
    this.activity = activity;
    this.activityServed = served;
    signal();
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

  /** The inspector fits beside the canvas: the panel is at least INSPECTOR_BESIDE_MIN wide. */
  beside() {
    return (this.width ?? 0) >= INSPECTOR_BESIDE_MIN;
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
      .on_size_change((size, cx) => {
        // Sizes are window pixels; the threshold and widths are the script's: divide by the zoom.
        const width = size.width / (Number(settings().zoom) || 1);
        if (width === this.width) return;
        this.width = width;
        cx.notify();
      })
      .on_key_down((e, cx) => {
        // While Estimate or Origin is edited in place, keys are the input's; Esc cancels.
        if (this.inline?.open) {
          if (e.key !== "escape") return;
          this.inline.cancel();
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (!this.doc?.onKey(e, cx)) return;
        cx.stop_propagation();
        cx.notify();
      });
    const doc = this.doc;
    if (!this.id || !doc) return root.child(loading("No ticket selected"));
    const d = doc.detail;
    const known = d?.ticket?.identifier === this.id;
    const id = this.id;
    const retry = () => this.read(id);
    if (!known || (d.partial && doc.failure)) {
      if (!doc.failure) return root.child(loading(`Loading ${this.id}...`));
      // The list's row may name the project although the ticket's own read failed.
      const back = known ? projectLink(d.ticket) : [];
      return root
        .children(back.map((link) => h_flex().flex_none().px(12).pt(12).child(link)))
        .child(failureView(doc.failure, retry));
    }
    const terminal = runTerminal(this.id, d.ticket.id);
    const now = Date.now();
    const needs = needsYou(this.id, d.ticket.id);
    const vm = context(d, {
      terminal,
      reason: runReason({ runs: d.runs, claim_machine: d.ticket.claim_machine }, terminal),
      now,
      activity: this.activity,
      activityServed: this.activityServed,
      needs,
    });
    const page = full(d, { terminal, now, needs });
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
              .children(projectLink(d.ticket))
              .child(doc.header(page))
              .child(doc.title(page))
              .child(loading("Loading...")),
          ),
      );
    this.publish(page.id, page.state);
    const tab = doc.shownTab();
    const top = [
      ...projectLink(d.ticket),
      ...(doc.failure ? [failureView(doc.failure, retry)] : []),
      doc.header(page),
      doc.title(page),
      ticketTabs(doc, tab),
    ];
    // Wide: the canvas column carries header, title and tabs, so all of it scrolls; the inspector
    // column beside it scrolls on its own. The row stretches them: h_flex centres by default.
    if (tab === "overview" && this.beside())
      return root.child(
        h_flex()
          .id("panel-columns")
          .flex_1()
          .min_h(0)
          .items_stretch()
          .child(
            column("canvas-scroll", [
              ...top,
              ...place(PANEL_PLACEMENT.canvas, CANVAS, this, vm, page),
            ])
              .flex_1()
              .min_w(0),
          )
          .child(
            column("inspector-scroll", place(PANEL_PLACEMENT.inspector, INSPECTOR, this, vm, page))
              .flex_none()
              .w(INSPECTOR_WIDTH)
              .border_l(1)
              .border_color(t.border),
          ),
      );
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
            .children(top)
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
