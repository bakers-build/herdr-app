// ui/form/field: the fields of one object, changed in place and saved one at a time. A choice saves
// on the click. A field that cannot be changed shows its value and why. "Saved", or why not, shows
// at the field until the next change. A write runs to its end also when its overlay is closed meanwhile;
// a failure is then told in a message.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { notify } from "herdr";
import { classify } from "../../core/errors.js";
import { finishing } from "../../core/signal.js";
import { radius, row, space, tokens, type } from "../theme.js";

/** What a field shows when the server does not tell its value. */
const UNKNOWN = "Not reported by bakers";

/**
 * @typedef {{ name: string, label: string, of: string, value: any, text?: string | null,
 *   locked?: string | null, hint?: string | null,
 *   options: { key: string, label: string, value: any }[],
 *   save: (value: any) => Promise<unknown> }} Field
 *   of: whose field it is, for a message; text: the value in words; locked: why it is read only; hint: a line under it
 */

export class Fields {
  /** @type {{ name: string, text: string, error: boolean } | null} */
  note = null;
  /** True while a change is being written: one at a time. */
  saving = false;

  /** @param {{ after?: () => void }} [o] after: runs after a change was written */
  constructor(o = {}) {
    this.o = o;
  }

  /** @param {Field} field @param {any} value @param {any} cx */
  save(field, value, cx) {
    if (this.saving) return;
    this.saving = true;
    const note = { name: field.name, text: "Saving…", error: false };
    this.note = note;
    /** The task of the copy that shows the note: done early when that closed.
     *  @type {{ is_done(): boolean } | null} */
    let shown = null;
    const written = finishing(cx, async () => {
      try {
        await field.save(value);
        note.text = "Saved";
      } catch (e) {
        note.text = classify(e)?.message ?? String(e);
        note.error = true;
        if (shown?.is_done())
          notify({
            title: `${field.of}: ${field.label} was not saved`,
            body: note.text,
            level: "error",
          });
      }
      this.saving = false;
      this.o.after?.();
    });
    shown = cx.spawn(async (/** @type {any} */ cx) => {
      await written;
      cx.notify();
    });
  }

  /** The field as drawn, `field-<name>`: its label, its value, and why it is read only or its
   *  hint, and its note. @param {Field} f */
  draw(f) {
    const t = tokens();
    const under = [f.locked || f.hint || null];
    const note = this.note?.name === f.name ? this.note : null;
    // one change at a time; the last object's may still be on its way
    if (this.saving && !f.locked && !note) under.push("Another change is being saved…");
    return v_flex()
      .id(`field-${f.name}`)
      .gap(space.hair)
      .child(div().map(type.label).text_color(t.muted).child(f.label))
      .child(f.locked ? this.value(f) : this.choice(f))
      .children(
        under.filter(Boolean).map((line) =>
          div()
            .map(type.meta)
            .text_color(t.muted)
            .child(line ?? ""),
        ),
      )
      .when(Boolean(note), (el) =>
        el.child(
          div()
            .map(type.meta)
            .text_color(note?.error ? t.blocked : t.muted)
            .child(note?.text ?? ""),
        ),
      );
  }

  /** @param {Field} f */
  value(f) {
    const t = tokens();
    const known = f.value !== null && f.value !== undefined;
    return div()
      .id(`field-value-${f.name}`)
      .when(!known, (e) => e.text_color(t.muted))
      .child(f.text ?? (known ? `${f.value}` : UNKNOWN));
  }

  /** @param {Field} f */
  choice(f) {
    const t = tokens();
    return h_flex()
      .gap(space.inline)
      .children(
        f.options.map((o) => {
          const on = o.value === f.value;
          return h_flex()
            .id(`field-${f.name}-${o.key}`)
            .h(row.control_sm)
            .px(space.inline)
            .items_center()
            .rounded(radius.sm)
            .border(1)
            .border_color(on ? t.accent : t.border)
            .bg(on ? t.selected : t.surface)
            .selected(on)
            .map(type.label)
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
