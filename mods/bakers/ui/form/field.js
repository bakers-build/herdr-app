// ui/form/field: the fields of one object, edited in place and saved one at a time. A click turns
// a text into an input; Enter or leaving it saves, Esc (cancel) does not. A choice saves on the
// click. A field that cannot be changed shows its value and why. "Saved", or why not, shows at the
// field until the next change. One input, made once with the object's view and used for any field.
import { div } from "gpui-kit";
import { h_flex, Input, InputState, v_flex } from "gpui-base";
import { classify } from "../../core/errors.js";
import { tokens } from "../theme.js";

/** What a field shows when the server does not tell its value. */
export const UNKNOWN = "Not reported by bakers";

/**
 * @typedef {{ name: string, label: string, value: any, text?: string | null,
 *   locked?: string | null, hint?: string | null, onClick?: () => void,
 *   options?: { key: string, label: string, value: any }[],
 *   read?: (text: string) => { value: any } | { error: string },
 *   save?: (value: any) => Promise<unknown> }} Field
 *   text: the value in words; locked: why it is read only; hint: a line under it; onClick: what a
 *   plain value opens; options: a choice; read: a typed text as a value; without save it is plain
 */

/** Any text, trimmed; empty is null. @param {string} text */
const readText = (text) => ({ value: text.trim() || null });

export class Fields {
  input = InputState.new({});
  /** @type {{ field: Field, error: string | null } | null} the field being typed in */
  open = null;
  /** @type {{ name: string, text: string, error: boolean } | null} */
  note = null;
  /** True while a change is being written: one at a time. */
  saving = false;

  /** @param {{ focus?: () => void, after?: () => void }} [o] focus: gives the keyboard back when
   *  typing ended; after: runs after a change was written */
  constructor(o = {}) {
    this.o = o;
    this.input.on("submit", (_e, cx) => {
      this.commit(cx);
      if (!this.open) this.o.focus?.();
    });
    this.input.on("blur", (_e, cx) => this.commit(cx));
  }

  /** Ends typing without saving; false when nothing was typed in. */
  cancel() {
    const was = this.open !== null;
    this.open = null;
    return was;
  }

  /** Another object is shown: nothing of the last one stays. */
  reset() {
    this.open = null;
    this.note = null;
  }

  /** @param {Field} field @param {any} cx */
  start(field, cx) {
    if (this.open) this.commit(cx);
    if (this.open || this.saving) return;
    this.note = null;
    this.open = { field, error: null };
    this.input.set_value(field.value === null || field.value === undefined ? "" : `${field.value}`);
    this.input.focus();
  }

  /** Saves what was typed, unless it is unreadable (it says so and stays open) or unchanged.
   *  @param {any} cx */
  commit(cx) {
    const o = this.open;
    if (!o) return;
    const read = (o.field.read ?? readText)(this.input.value());
    if ("error" in read) o.error = read.error;
    else {
      this.open = null;
      if (read.value !== (o.field.value ?? null)) this.save(o.field, read.value, cx);
    }
    cx?.notify?.();
  }

  /** @param {Field} field @param {any} value @param {any} cx */
  save(field, value, cx) {
    if (this.saving) return;
    this.saving = true;
    const note = { name: field.name, text: "Saving…", error: false };
    this.note = note;
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        await field.save?.(value);
        note.text = "Saved";
      } catch (e) {
        note.text = classify(e)?.message ?? String(e);
        note.error = true;
      }
      this.saving = false;
      this.o.after?.();
      cx.notify();
    });
  }

  /** The field as drawn, `field-<name>`: its label, its value, and why it is read only or its
   *  hint, and its note. @param {Field} f */
  draw(f) {
    const t = tokens();
    const editable = Boolean(f.save) && !f.locked;
    const under = [f.locked || f.hint || null];
    const error = this.open?.field.name === f.name ? this.open.error : null;
    const note = this.note?.name === f.name ? this.note : null;
    // one change at a time; the last object's may still be on its way
    if (this.saving && editable && !note) under.push("Another change is being saved…");
    return v_flex()
      .id(`field-${f.name}`)
      .gap(2)
      .child(div().text_size(11).text_color(t.muted).child(f.label))
      .child(this.value(f, editable))
      .children(
        under.filter(Boolean).map((line) =>
          div()
            .text_size(11)
            .text_color(t.muted)
            .child(line ?? ""),
        ),
      )
      .when(Boolean(error), (el) =>
        el.child(
          div()
            .text_size(11)
            .text_color(t.blocked)
            .child(error ?? ""),
        ),
      )
      .when(Boolean(note), (el) =>
        el.child(
          div()
            .text_size(11)
            .text_color(note?.error ? t.blocked : t.muted)
            .child(note?.text ?? ""),
        ),
      );
  }

  /** @param {Field} f @param {boolean} editable */
  value(f, editable) {
    const t = tokens();
    const known = f.value !== null && f.value !== undefined;
    const text = f.text ?? (known ? `${f.value}` : UNKNOWN);
    if (editable && f.options) return this.choice(f);
    if (editable && this.open?.field.name === f.name)
      return h_flex()
        .id(`field-input-${f.name}`)
        .h(26)
        .w(320)
        .px(6)
        .items_center()
        .rounded(4)
        .border(1)
        .border_color(t.accent)
        .bg(t.surface)
        .child(Input.new(this.input).w_full());
    const el = div()
      .id(`field-value-${f.name}`)
      .when(!known, (e) => e.text_color(t.muted))
      .child(text);
    if (editable)
      return el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          this.start(f, cx);
          cx.notify();
        });
    return f.onClick
      ? el
          .cursor_pointer()
          .text_color(t.accent)
          .on_click(() => f.onClick?.())
      : el;
  }

  /** @param {Field} f */
  choice(f) {
    const t = tokens();
    return h_flex()
      .gap(6)
      .children(
        (f.options ?? []).map((o) => {
          const on = o.value === f.value;
          return h_flex()
            .id(`field-${f.name}-${o.key}`)
            .h(24)
            .px(10)
            .items_center()
            .rounded(6)
            .border(1)
            .border_color(on ? t.accent : t.border)
            .bg(on ? t.selected : t.surface)
            .selected(on)
            .when(this.saving, (el) => el.disabled(true).opacity(0.5))
            .when(!this.saving, (el) =>
              el.cursor_pointer().on_click((_e, cx) => {
                if (!on) this.save(f, o.value, cx);
                cx.notify();
              }),
            )
            .child(o.label);
        }),
      );
  }
}
