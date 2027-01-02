// ticket/view/active-runs (route ticket.active-runs, the block agents in the sidebar): the signed-in
// user's active runs. A click, or Enter on the selected one, opens the run's terminal in the overlay;
// what is in the middle stays. A run that cannot be opened says why, and is only selected. It is made of
// what the stores hold, so it asks for nothing itself; Retry asks for all of it.
import { ScrollHandle } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { treeNarrow, treeShown } from "../../core/herdr.js";
import { follow, poll } from "../../core/signal.js";
import { invalidate } from "../../core/stale.js";
import { UNKNOWN_USER } from "../../machine/model.js";
import { getRunners, requestLoad } from "../../runner/store.js";
import { entryRow } from "../../ui/components/entry-row.js";
import { panel, scrollList } from "../../ui/components/panel.js";
import { failureView } from "../../ui/components/state.js";
import { countedTitle, emptyNote } from "../../ui/components/text.js";
import { keyboardHolder } from "../../ui/keyboard.js";
import { activeRuns } from "../presenter/active-runs.js";
import { getStore } from "../store.js";
import { ticketTerminals } from "../terminal.js";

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

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    follow(cx, keyboardHolder("runs", this.handle, treeShown));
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

  /** @param {ActiveRun} r */
  row(r) {
    return entryRow(`active-${r.key}`, {
      form: "single",
      name: r.ticket,
      title: r.title,
      dot: r.dot,
      tooltip: `${r.ticket} ${r.title}`,
      notes: [
        ...(r.needs ? [{ text: r.needs, tone: "foreground" }] : []),
        ...(r.reason ? [{ text: r.reason, tone: "muted" }] : []),
      ],
      on: r.key === this.selected,
      press: (_e, cx) => {
        this.open(r);
        cx.notify();
      },
    });
  }

  /** The selected row comes into view when another one is selected. */
  reveal() {
    if (this.selected === this.scrolled) return;
    this.scrolled = this.selected;
    if (this.selected !== null) this.scroll.scroll_to_item(this.at);
  }

  parts() {
    const { rows, failure, empty } = result();
    this.look(rows);
    this.reveal();
    return [
      countedTitle("active-runs-head", "Active runs", rows.length),
      scrollList("active-runs-rows", this.scroll, [
        ...rows.map((r) => this.row(r)),
        ...(failure ? [failureView(failure, getStore().loading ? null : retry)] : []),
        ...(empty ? [emptyNote(empty)] : []),
      ]),
    ];
  }

  render() {
    return panel("active-runs", {
      ground: "chrome",
      focus: this.handle,
      onKey: (e, cx) => this.onKey(e, cx),
      children: treeNarrow() ? [] : this.parts(),
    });
  }
}
