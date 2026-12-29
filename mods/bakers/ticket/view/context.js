// ticket/view/context: the right panel's ticket child (route ticket.context, 70 % of the work
// area, also while a run shows below it; cmd-shift-T), the ticket's work area. It follows the selected ticket
// (shared bakers.selected), loads it and its activity and draws, top to bottom in one scroll: the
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
import { setShared, settings, shared } from "herdr";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { projectOf } from "../../project/state.js";
import { runReason, runTerminal } from "../terminal.js";
import { selectedTicket } from "../tabs.js";
import { needsYou } from "../needs.js";
import { getStore, ready } from "../store.js";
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
import { fieldNote, lastNote } from "../fields.js";
import { InlineField } from "./inline-field.js";
import { context } from "../presenter/context.js";

const CHECK_MS = 300;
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
  /** @type {string | null} what the last load was for: ticket, refresh time and save */
  key = null;
  /** The content of the ticket that shows (the store's rev). */
  rev = 0;
  /** @type {string | null} the followed ticket */
  id = null;
  /** @type {TicketDocument | null} the followed ticket's document */
  doc = null;
  /** @type {any[] | null} */
  activity = null;
  activityServed = true;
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
  /** Whether a save's note was showing at the last check. */
  noteShowing = false;

  /** @type {InlineField} Estimate and Origin edited in place; init makes it */
  inline = /** @type {any} */ (null);

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.inline = new InlineField(async (/** @type {any} */ cx) => {
      if (this.id) await this.load(this.id, cx);
      cx?.notify?.();
    });
    this.check(cx);
    cx.timer.every(CHECK_MS, (cx) => this.check(cx));
  }

  following() {
    return selectedTicket();
  }

  /** Reloads when the followed ticket, its content or the last refresh changed; no call otherwise. @param {import("gpui-kit").Context} cx */
  check(cx) {
    const id = this.following();
    // A save's note (ticket/fields.js) opens Relations for one of its fields; the value saved comes
    // with the ticket's next read.
    // A note shows for a while (ticket/fields.js NOTE_MS): its going redraws, without a read.
    const note = id ? fieldNote(id) : null;
    const last = id ? lastNote(id) : null;
    const showing = Boolean(note);
    const flipped = showing !== this.noteShowing;
    this.noteShowing = showing;
    const key = `${id}|${/** @type {any} */ (shared("bakers.myRuns"))?.updated ?? null}|${last?.field ?? ""}|${last?.at ?? ""}`;
    const rev = id ? getStore().rev(id) : 0;
    if (key === this.key && rev === this.rev) {
      if (flipped) cx.notify();
      return;
    }
    this.key = key;
    this.rev = rev;
    if (id !== this.id) {
      this.id = id;
      this.inline?.cancel();
      this.activity = null;
      this.activityServed = true;
      this.doc = id ? new TicketDocument(id, () => this.load(id)) : null;
    }
    if (!id) {
      cx.notify();
      return;
    }
    const noted = note ? `${note.ticket}|${note.at}` : null;
    if (note && noted !== this.noted && PANEL_PLACEMENT.relations.includes(note.field))
      this.doc?.disclosed.add("relations");
    if (noted) this.noted = noted;
    cx.spawn(async (cx) => {
      await this.load(id, cx, true);
      cx.notify();
    });
  }

  /** Loads the document and the activity of the followed ticket. @param {string} id @param {import("gpui-kit").Context} [cx] redraws as each part lands
   *  @param {boolean} [known] a detail already read since the last refresh will do */
  async load(id, cx, known = false) {
    const doc = this.doc;
    if (!doc || doc.id !== id) return;
    // The detail and the activity (by identifier) are read together; each lands on its own.
    const draw = () => cx?.notify();
    const document = doc.load(known).then(() => {
      if (this.id === id) this.rev = getStore().rev(id);
      draw();
    });
    await Promise.all([document, this.loadActivity(id).then(draw)]);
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
    if (!known || (d.partial && doc.failure)) {
      if (!doc.failure) return root.child(loading(`Loading ${this.id}...`));
      // The list's row may name the project although the ticket's own read failed.
      const back = known ? projectLink(d.ticket) : [];
      return root
        .children(back.map((link) => h_flex().flex_none().px(12).pt(12).child(link)))
        .child(failureView(doc.failure, null));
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
    const top = [...projectLink(d.ticket), doc.header(page), doc.title(page), ticketTabs(doc, tab)];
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
