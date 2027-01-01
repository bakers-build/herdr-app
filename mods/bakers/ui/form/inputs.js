// ui/form/inputs: the retained text inputs of one form (created once, never in
// render), which choice has its list open, and the drawing of each field. Every change goes into the form's state.
import { div, svg } from "gpui-kit";
import { h_flex, Input, InputState, Popup, Textarea, TextareaState, v_flex } from "gpui-base";

import { icons, radius, row, space, strong, tokens, type } from "../theme.js";

/** The width inside a dialog of 460 px, its border and padding taken off, and a half of it. */
const FULL_W = 418;
const HALF_W = (FULL_W - space.stack) / 2;
/** A press that closes the list and the same press on the field below it are this close. */
const SAME_PRESS_MS = 100;

/**
 * A field: { name, type: "input" | "textarea" | "checkbox" | "choice" | "multi", label?, half?,
 * value?, placeholder?, rows?, style?, options?, one?, note? }. A choice holds one option, chosen from a
 * list that opens below it; a multi a list of them, as pills; there, options with the same one(option)
 * exclude each other. Two fields in a row with half stand side by side.
 */
export class FormInputs {
  /** @type {string | undefined} the field that has the keyboard, or had it last */
  last = undefined;
  /** @type {{ name: string, at: number } | null} the choice whose list is open, and the option the keys are on */
  list = null;
  /** What takes the keyboard while a list is open: a text field keeps Up and Down.
   *  @type {{ focus(): void } | null} */
  keys = null;
  /** When a press beside the list closed it: the same press on its field opens it no more. */
  shutAt = 0;
  /** Whether the list was open as the press on its field began. */
  wasOpen = false;

  /** @param {any} def @param {import("../../form/state.js").FormState} state */
  constructor(def, state) {
    this.state = state;
    this.fields = def.fields ?? [];
    /** @type {Record<string, any>} */
    this.inputs = {};
    for (const f of def.fields ?? []) {
      if (f.type !== "input" && f.type !== "textarea") continue;
      const value = String(state.values[f.name] ?? "");
      const input =
        f.type === "input"
          ? InputState.new({ value, placeholder: f.placeholder ?? "" })
          : TextareaState.new({ value, placeholder: f.placeholder ?? "", rows: f.rows ?? 3 });
      input.on("change", (_e, cx) => {
        state.set(f.name, input.value());
        cx?.notify?.();
      });
      input.on("focus", () => {
        this.last = f.name;
      });
      this.inputs[f.name] = input;
    }
  }

  /** Opens a choice's list on what is chosen, or closes it. @param {any} f */
  toggle(f) {
    const open = this.list?.name === f.name || this.wasOpen;
    this.wasOpen = false;
    if (open) return this.shut();
    this.list = { name: f.name, at: Math.max(0, f.options.indexOf(this.state.values[f.name])) };
    this.keys?.focus();
  }

  /** Closes the list and gives the keyboard back to the text. */
  shut() {
    this.list = null;
    this.focus();
  }

  /** @param {any} f @param {string} option */
  take(f, option) {
    this.state.set(f.name, option);
    this.shut();
  }

  /** The keys of an open list; true when one acted. Esc is not among them: Herdr closes the whole dialog on
   *  it, before the mod hears of it. @param {string} k */
  onKey(k) {
    const f = this.fields.find((/** @type {any} */ f) => f.name === this.list?.name);
    if (!f || !this.list) return false;
    const n = f.options.length;
    if (k === "down" || k === "up") this.list.at = (this.list.at + (k === "down" ? 1 : n - 1)) % n;
    else if (k === "enter") this.take(f, f.options[this.list.at]);
    else return false;
    return true;
  }

  /** @param {string} name */
  input(name) {
    return this.inputs[name];
  }

  /** @param {string} name @param {string} value */
  setText(name, value) {
    this.inputs[name]?.set_value(value);
    this.state.values[name] = value;
  }

  /** Without a name the field typed into last, else the first. @param {string} [name] */
  focus(name = this.last ?? Object.keys(this.inputs)[0]) {
    this.inputs[name]?.focus();
  }
}

/** The options of a multi as pills. @param {any} f @param {FormInputs} inputs */
function pills(f, inputs) {
  const t = tokens();
  const state = inputs.state;
  const chosen = () => state.values[f.name];
  /** What a press on an option leaves chosen. @param {string} o */
  const pressed = (o) => {
    if (chosen().includes(o)) return chosen().filter((/** @type {string} */ c) => c !== o);
    const rival = (/** @type {string} */ c) => f.one && f.one(c) === f.one(o);
    return [...chosen().filter((/** @type {string} */ c) => !rival(c)), o];
  };
  return h_flex()
    .flex_wrap()
    .gap(space.inline)
    .children(
      f.options.map((/** @type {string} */ o) => {
        const on = chosen().includes(o);
        return h_flex()
          .id(`${f.name}-${o}`)
          .h(row.control_sm)
          .px(space.inline)
          .items_center()
          .rounded_full()
          .border(1)
          .border_color(on ? t.foreground : t.border)
          .map(type.label)
          .when(on, strong)
          .cursor_pointer()
          .on_click((_e, cx) => {
            state.set(f.name, pressed(o));
            cx.notify();
          })
          .child(o);
      }),
    );
}

/** The list's height before it scrolls: ten options. */
const LIST_MAX_H = 308;

/** The open list of a choice. @param {any} f @param {FormInputs} inputs */
function options(f, inputs) {
  const t = tokens();
  return v_flex()
    .id(`${f.name}-list`)
    .w(f.half ? HALF_W : FULL_W)
    .max_h(LIST_MAX_H)
    .overflow_y_scroll()
    .mt(space.inline_sm)
    .p(space.inline_xs)
    .rounded(radius.sm)
    .border(1)
    .border_color(t.border)
    .bg(t.popover)
    .shadow_lg()
    .map(type.body)
    .text_color(t.foreground)
    .on_mouse_down_out((_e, cx) => {
      inputs.shutAt = Date.now();
      inputs.shut();
      cx.notify();
    })
    .children(
      f.options.map((/** @type {string} */ o, /** @type {number} */ i) =>
        h_flex()
          .id(`${f.name}-${o}`)
          .h(row.menu)
          .flex_none()
          .px(space.inline)
          .items_center()
          .rounded(radius.xs)
          .cursor_pointer()
          .when(inputs.list?.at === i, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            inputs.take(f, o);
            cx.notify();
          })
          .child(div().min_w(0).truncate().child(o)),
      ),
    );
}

/** A choice: what is chosen, and its list while that is open. @param {any} f @param {FormInputs} inputs */
function choice(f, inputs) {
  const t = tokens();
  const open = inputs.list?.name === f.name;
  const shown = h_flex()
    .id(`${f.name}-select`)
    .w_full()
    .p(space.inline)
    .gap(space.inline)
    .items_center()
    .justify_between()
    .rounded(radius.sm)
    .border(1)
    .border_color(border(inputs.state.errors[f.name], open))
    .bg(t.surface)
    .cursor_pointer()
    .accessibility_label(`${f.label}: ${inputs.state.values[f.name]}`)
    .on_mouse_down("left", () => {
      inputs.wasOpen = Date.now() - inputs.shutAt < SAME_PRESS_MS;
    })
    .on_click((_e, cx) => {
      inputs.toggle(f);
      cx.notify();
    })
    .child(
      div()
        .min_w(0)
        .truncate()
        .child(String(inputs.state.values[f.name] ?? "")),
    )
    .child(svg(icons.down).size(12).flex_none().text_color(t.muted));
  return Popup.new(`${f.name}-popup`, shown)
    .anchor("top_left") // below its field
    .when(open, (/** @type {any} */ el) => el.content(options(f, inputs)));
}

/** A field as drawn, its note muted below. @param {any} f @param {FormInputs} inputs */
export function field(f, inputs) {
  const el = control(f, inputs);
  if (!f.note) return el;
  return v_flex()
    .gap(space.inline_xs)
    .child(el)
    .child(div().map(type.meta).text_color(tokens().muted).child(f.note));
}

/** A field's border: its error, its open list, else plain. @param {unknown} error @param {boolean} open */
const border = (error, open) => {
  const t = tokens();
  return error ? t.blocked : open ? t.accent : t.border;
};

/** The text style a field names, else a view's default.
 *  @param {{ style?: import("../theme.js").StyleName }} f */
const styleOf = (f) => type[f.style ?? "body"];

/** @param {any} f @param {FormInputs} inputs */
function control(f, inputs) {
  const t = tokens();
  const state = inputs.state;
  const error = state.errors[f.name];
  if (f.type === "checkbox") {
    const on = Boolean(state.values[f.name]);
    return h_flex()
      .id(f.name)
      .gap(space.inline_xs)
      .items_center()
      .map(type.label)
      .text_color(t.muted)
      .cursor_pointer()
      .on_click((_e, cx) => {
        state.set(f.name, !on);
        cx.notify();
      })
      .child(
        div()
          .size(12)
          .rounded(radius.xs)
          .border(1)
          .border_color(on ? t.accent : t.border)
          .when(on, (d) => d.bg(t.accent)),
      )
      .child(f.label);
  }
  const body =
    f.type === "choice"
      ? choice(f, inputs)
      : f.type === "multi"
        ? pills(f, inputs)
        : text(f, inputs);
  return v_flex()
    .gap(space.inline_xs)
    .when(Boolean(f.label), (el) =>
      el.child(div().map(type.label).text_color(t.muted).child(f.label)),
    )
    .child(body)
    .when(Boolean(error), (el) =>
      el.child(div().map(type.meta).text_color(t.blocked).child(error)),
    );
}

/** The box of a text field. @param {any} f @param {FormInputs} inputs */
function text(f, inputs) {
  const t = tokens();
  const input = inputs.input(f.name);
  return div()
    .id(`field-${f.name}`)
    .on_mouse_down("left", () => input.focus()) // also a press beside the text
    .p(space.inline)
    .rounded(radius.sm)
    .border(1)
    .border_color(border(inputs.state.errors[f.name], false))
    .bg(t.surface)
    .text_color(t.foreground)
    .map(styleOf(f))
    .child(f.type === "input" ? Input.new(input).w_full() : Textarea.new(input).w_full());
}

/** The fields in their rows: two halves in a row stand side by side.
 *  @param {any[]} list @param {FormInputs} inputs */
export function fields(list, inputs) {
  /** @type {any[][]} */
  const rows = [];
  for (const f of list) {
    const before = rows.at(-1);
    if (f.half && before?.length === 1 && before[0].half) before.push(f);
    else rows.push([f]);
  }
  return rows.map((r) =>
    r.length === 1
      ? field(r[0], inputs)
      : h_flex()
          .gap(space.stack)
          .items_start()
          .children(r.map((f) => field(f, inputs).w(HALF_W).min_w(0))),
  );
}

/** The form's message (a failure or the conflict warning). @param {import("../../form/state.js").FormState} state */
export function message(state) {
  const t = tokens();
  return state.message
    ? div().id("form-message").map(type.meta).text_color(t.blocked).child(state.message.message)
    : null;
}
