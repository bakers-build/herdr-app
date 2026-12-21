// ticket/view/inline-field: Estimate and Origin edited in place in the inspector, as on the web.
// A click turns the value into an input; Enter or leaving it saves (ticket/fields.js saveField:
// Saved or why not shows at the field), Esc cancels. An unreadable text says how to write it at
// the field and writes nothing. One input, kept on the panel and reused for either field.
import { InputState } from "gpui-base";
import { clearNote, inlineText, readInline, saveField } from "../fields.js";

export class InlineField {
  input = InputState.new({});
  /** @type {{ ticket: string, field: string, base: any, error: string | null } | null} the field being edited */
  open = null;
  /** @type {(() => void) | null} what runs after a save: the panel's reload and redraw */
  after = null;

  /** @param {(cx: any) => void} after the panel's reload and redraw */
  constructor(after) {
    this.input.on("submit", (_e, cx) => this.commit(cx));
    this.input.on("blur", (_e, cx) => this.commit(cx));
    this.after = /** @type {any} */ (after);
  }

  /** @param {string} field */
  editing(field) {
    return this.open?.field === field;
  }

  /** Turns the field into the input, on the value shown. A field still open is saved first; when
   *  its text is unreadable it stays open with its error and nothing else starts.
   *  @param {string} ticket @param {string} field @param {any} base @param {any} [cx] */
  start(ticket, field, base, cx) {
    if (this.open && !this.editing(field)) this.commit(cx);
    if (this.open) return;
    clearNote(ticket);
    this.open = { ticket, field, base, error: null };
    this.input.set_value(String(inlineText(field, base)));
    this.input.focus();
  }

  cancel() {
    this.open = null;
  }

  /** Saves what was typed, unless it is unreadable or unchanged. @param {any} cx */
  commit(cx) {
    const o = this.open;
    if (!o) return;
    const read = readInline(o.field, this.input.value());
    if ("error" in read) {
      o.error = read.error;
      cx?.notify?.();
      return;
    }
    this.open = null;
    cx?.notify?.();
    if (read.value === (o.base ?? null)) return;
    cx?.spawn?.(async (/** @type {any} */ cx) => {
      await saveField(o.ticket, o.field, o.base, { value: read.value });
      /** @type {any} */ (this.after)?.(cx);
    });
  }
}
