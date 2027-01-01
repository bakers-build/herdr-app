// ticket/view/active-runs (route ticket.active-runs, the block agents in the sidebar): the signed-in
// user's active runs. A click, or Enter on the selected one, opens the run's terminal in the overlay;
// what is in the middle stays. A run that cannot be opened says why, and is only selected. It is made of
// what the stores hold, so it asks for nothing itself; Retry asks for all of it.
import { div } from "gpui-kit";
import { h_flex, ScrollHandle, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { treeNarrow } from "../../core/herdr.js";
import { follow, poll } from "../../core/signal.js";
import { invalidate } from "../../core/stale.js";
import { UNKNOWN_USER } from "../../machine/model.js";
import { getRunners, requestLoad } from "../../runner/store.js";
import { count } from "../../ui/components/count.js";
import { runDot } from "../../ui/components/dot.js";
import { failureView } from "../../ui/components/state.js";
import { mono } from "../../ui/components/text.js";
import { keyboardTaker } from "../../ui/keyboard.js";
import { space, strong, tokens, type } from "../../ui/theme.js";
import { activeRuns } from "../presenter/active-runs.js";
import { getStore } from "../store.js";
import { ticketTerminals } from "../terminal.js";
import { line } from "./tree-rows.js";

/** @typedef {import("../presenter/active-runs.js").ActiveRun} ActiveRun */

/** The rows, and what stands in place of missing ones. */
function result() {
  const store = getStore();
  const { me, runner, machine, error, updated } = getRunners();
  const rows = activeRuns({
    records: store.records(),
    me: me?.uuid ?? null,
    runner,
    machine,
    terminals: ticketTerminals,
    now: Date.now(),
  });
  if (rows.length) return { rows, failure: null, empty: null };
  const read = store.updated !== null && updated !== null;
  const unknown = read && !me ? new Error(UNKNOWN_USER) : null; // that read tells no failure of its own
  const failure = classify(store.listError() ?? error ?? unknown);
  return { rows, failure, empty: failure ? null : read ? "No active runs" : "Loading…" };
}

/** Asks for the tickets and the runners again. */
function retry() {
  invalidate();
  requestLoad();
}

/** Below a run's title. @param {string} text */
const note = (text) => div().min_w(0).truncate().map(type.meta).child(text);

/** @param {ActiveRun} r @param {import("./tree-rows.js").Line} o */
function runLine(r, o) {
  const t = tokens();
  return line(`active-${r.key}`, o)
    .p(space.inline)
    .gap(space.inline)
    .tooltip(`${r.ticket} ${r.title}`)
    .children(r.dot ? [runDot(r.dot.state, { title: r.dot.title })] : [])
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline_xs)
        .child(
          h_flex()
            .min_w(0)
            .gap(space.inline)
            .items_center()
            .child(mono(r.ticket).flex_none().text_color(t.muted))
            .child(div().flex_1().min_w(0).truncate().child(r.title)),
        )
        .children(r.needs ? [note(r.needs).text_color(t.foreground)] : [])
        .children(r.reason ? [note(r.reason).text_color(t.muted)] : []),
    );
}

export default class ActiveRuns {
  /** @type {import("gpui-kit").FocusHandle} init sets it before the first render */
  handle = /** @type {any} */ (null);
  /** @type {import("gpui-base").ScrollHandle} */
  scroll = /** @type {any} */ (null);
  /** @type {string | null} the selected run */
  selected = null;
  /** Where it stood when it was last looked at: what stands there is selected once it ended. */
  at = 0;
  /** @type {string | null} the run last scrolled to */
  scrolled = null;
  takeKeyboard = keyboardTaker("runs");

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    follow(cx, () => this.takeKeyboard(this.handle));
    // nothing signals a runner that went offline or a machine Herdr lost
    poll(cx, result);
  }

  /** The rows, with the selection on its run wherever that stands by now. */
  rows() {
    const { rows } = result();
    this.look(rows);
    return rows;
  }

  /** @param {ActiveRun[]} rows */
  look(rows) {
    if (this.selected === null || !rows.length) return;
    const at = rows.findIndex((r) => r.key === this.selected);
    this.at = at < 0 ? Math.min(this.at, rows.length - 1) : at;
    this.selected = rows[this.at].key;
  }

  /** @param {ActiveRun | undefined} r */
  open(r) {
    if (!r) return;
    this.selected = r.key;
    if (r.terminal) void perform(["ticket.openActiveRun", r.ticket, r.terminal]);
  }

  /** Opens the selected run; when it has ended meanwhile, its place has another one the user has not seen. */
  openSelected() {
    const wanted = this.selected;
    this.open(this.rows().find((r) => r.key === wanted));
  }

  /** @param {number} delta */
  move(delta) {
    const rows = this.rows();
    if (!rows.length) return;
    const last = rows.length - 1;
    this.at = this.selected === null ? 0 : Math.min(last, Math.max(0, this.at + delta));
    this.selected = rows[this.at].key;
  }

  /** @param {any} e @param {import("gpui-kit").Context} cx */
  onKey(e, cx) {
    const k = e.keystroke;
    if (k === "down" || k === "up") this.move(k === "down" ? 1 : -1);
    else if (k === "enter") this.openSelected();
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** @param {number} n */
  head(n) {
    return h_flex()
      .id("active-runs-head")
      .flex_none()
      .px(space.stack)
      .pt(space.stack)
      .gap(space.inline)
      .items_center()
      .child(div().map(type.label).map(strong).child("Active runs"))
      .children(n ? [count(n)] : []);
  }

  /** The selected row comes into view when another one is selected. */
  reveal() {
    if (this.selected === this.scrolled) return;
    this.scrolled = this.selected;
    if (this.selected !== null) this.scroll.scroll_to_item(this.at);
  }

  render() {
    const t = tokens();
    const root = v_flex()
      .id("active-runs")
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .map(type.body)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => this.onKey(e, cx));
    if (treeNarrow()) return root;
    const { rows, failure, empty } = result();
    this.look(rows);
    this.reveal();
    return root.child(this.head(rows.length)).child(
      v_flex()
        .id("active-runs-rows")
        .flex_1()
        .min_h(0)
        .p(space.inline)
        .overflow_y_scrollbar()
        .track_scroll(this.scroll)
        .children(
          rows.map((r) =>
            runLine(r, {
              on: r.key === this.selected,
              press: (_e, cx) => {
                this.open(r);
                cx.notify();
              },
            }),
          ),
        )
        .children(failure ? [failureView(failure, getStore().loading ? null : retry)] : [])
        .children(empty ? [div().px(space.inline_xs).text_color(t.muted).child(empty)] : []),
    );
  }
}
