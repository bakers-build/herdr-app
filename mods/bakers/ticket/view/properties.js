// ticket/view/properties (route ticket.properties): the tab Properties beside the open ticket: the
// inspector's groups (view/inspector.js) in the order of ticket/placement.js, edited in place.
import { lasting } from "../../core/signal.js";
import { endNote, fieldNote, NOTE_MS } from "../fields.js";
import { PANEL_PLACEMENT } from "../placement.js";
import { Follower } from "./follower.js";
import { InlineField } from "./inline-field.js";
import { INSPECTOR } from "./inspector.js";
import { place } from "./place.js";

export default class Properties extends Follower {
  /** @type {string | null} the last save's note handled (ticket and time): only a new one opens Relations */
  noted = null;
  /** @type {Set<string>} the fields whose save from here (a label's ×) is under way */
  saving = new Set();
  /** @type {InlineField} Estimate and Origin edited in place; init makes it */
  inline = /** @type {any} */ (null);

  /** @param {unknown} props @param {import("gpui-kit").AsyncContext} cx */
  init(props, cx) {
    this.inline = new InlineField();
    super.init(props, cx);
  }

  /** @param {import("gpui-kit").Context} cx */
  check(cx) {
    const other = super.check(cx);
    if (other) this.inline.cancel();
    if (this.id) this.takeNote(this.id, cx);
    return other;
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

  /** While Estimate or Origin is edited in place, keys are the input's; Esc cancels.
   *  @param {any} e @param {any} cx */
  onKey(e, cx) {
    if (!this.inline.open) return super.onKey(e, cx);
    if (e.key !== "escape") return false;
    this.inline.cancel();
    return true;
  }

  render() {
    return this.tab("properties", (vm) => place(PANEL_PLACEMENT.inspector, INSPECTOR, this, vm));
  }
}
