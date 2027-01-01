// ticket/view/properties (route ticket.properties): the tab Properties beside the open ticket, its rows in
// the order of ticket/placement.js (view/inspector.js).
import { lasting } from "../../core/signal.js";
import { endNote, fieldNote, NOTE_MS } from "../fields.js";
import { needsYou } from "../needs.js";
import { dotOf } from "../presenter/head.js";
import { propertyParts } from "../presenter/properties.js";
import { runnerLine } from "../presenter/runner.js";
import { Follower } from "./follower.js";
import { properties } from "./inspector.js";

export default class Properties extends Follower {
  /** @type {string | null} the last save's note whose end is waited for (ticket, field and time) */
  noted = null;

  /** @param {import("gpui-kit").Context} cx */
  check(cx) {
    const other = super.check(cx);
    if (this.id) this.takeNote(this.id, cx);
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

  render() {
    return this.tab("properties", (vm) => {
      const detail = /** @type {any} */ (this.doc).detail;
      const runner = runnerLine(detail.ticket);
      const o = {
        runs: detail.runs ?? [],
        now: Date.now(),
        runner,
        since: needsYou(vm.id, detail.ticket.id)?.since ?? null,
        dot: dotOf(vm.id, detail),
      };
      return [properties(vm.id, propertyParts(detail.ticket, o))];
    });
  }
}
