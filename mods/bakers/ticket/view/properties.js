// ticket/view/properties (route ticket.properties): the tab Properties beside the open ticket, its rows in
// the order of ticket/placement.js (view/inspector.js). Up and Down go through what one can change, Enter
// opens it.
import { ScrollHandle } from "gpui-base";
import { machineIn } from "../../core/herdr.js";
import { lasting } from "../../core/signal.js";
import { endNote, fieldNote, NOTE_MS } from "../fields.js";
import { ticketDot, ticketStatus } from "../presenter/dot.js";
import { itsRuns } from "../presenter/head.js";
import { propertyParts } from "../presenter/properties.js";
import { runnerLine } from "../presenter/runner.js";
import { Cursor } from "../../ui/cursor.js";
import { runTerminal } from "../terminal.js";
import { EstimateField } from "./estimate-field.js";
import { Follower } from "./follower.js";
import { properties, propertyLines } from "./inspector.js";

export default class Properties extends Follower {
  beside = "properties";
  /** @type {Cursor<ReturnType<typeof propertyLines>[number]>} */
  cursor = new Cursor();

  estimate = new EstimateField(() => this.handle.focus());

  /** @type {string | null} the last save's note whose end is waited for (ticket, field and time) */
  noted = null;

  /** @param {unknown} props @param {import("gpui-kit").AsyncContext} cx */
  init(props, cx) {
    this.scroll = ScrollHandle.new();
    super.init(props, cx);
  }

  /** @param {import("gpui-kit").Context} cx */
  check(cx) {
    const other = super.check(cx);
    if (other) this.cursor.at = null;
    if (this.id) this.takeNote(this.id, cx);
    this.estimate.follow(cx, this.ready ? this.doc?.detail.ticket : null);
    return other;
  }

  /** A save's note (ticket/fields.js) goes after NOTE_MS. @param {string} id @param {import("gpui-kit").Context} cx */
  takeNote(id, cx) {
    const note = fieldNote(id);
    const noted = note ? `${note.ticket}|${note.field}|${note.at}` : null;
    if (!note || noted === this.noted) return;
    this.noted = noted;
    const rest = Math.max(0, note.at + NOTE_MS - Date.now());
    lasting(cx, (cx) => void cx.timer.after(rest, () => endNote(note)));
  }

  /** What is drawn, by part. @param {string} id */
  parts(id) {
    const detail = /** @type {any} */ (this.doc).detail;
    const now = Date.now();
    const its = itsRuns(id, detail);
    const status = ticketStatus(its, now);
    return propertyParts(detail.ticket, {
      runs: its.runs,
      now,
      runner: runnerLine(detail.ticket),
      since: status?.name === "blocked" ? status.since : null,
      machine: machineIn(runTerminal(id, its.uuid)?.address),
      dot: ticketDot(its, now),
    });
  }

  /** @param {any} e @param {any} cx @returns {boolean} */
  onKey(e, cx) {
    const k = e.keystroke;
    if (this.estimate.editing) {
      if (k !== "escape") return false; // the field's
      this.estimate.drop();
      return true;
    }
    if (k === "enter" && this.estimate.entered) return true;
    const lines =
      this.id && this.ready ? propertyLines(this.id, this.parts(this.id), this.estimate) : [];
    if (lines.length && (k === "up" || k === "down")) {
      this.cursor.move(lines, k === "down" ? 1 : -1);
      const at = this.cursor.line(lines);
      if (at) this.scroll?.scroll_to_item(at.index);
      return true;
    }
    const line = k === "enter" ? this.cursor.line(lines) : null;
    if (!line) return super.onKey(e, cx);
    line.press();
    return true;
  }

  render() {
    return this.tab("properties", ({ id }) =>
      properties(id, this.parts(id), { at: this.cursor.at, estimate: this.estimate }),
    );
  }
}
