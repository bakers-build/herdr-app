// ui/form/inputs: the retained text inputs of one form (created once, never in
// render) and the drawing of each field. Every change goes into the form's state.
import { div } from "gpui-kit";
import { h_flex, Input, InputState, Textarea, TextareaState, v_flex } from "gpui-base";

import { heading } from "../components/text.js";
import { radius, row, space, strong, tokens, type } from "../theme.js";

/**
 * A field: { name, type: "input" | "textarea" | "checkbox" | "choice" | "multi", label?, heading?,
 * value?, placeholder?, rows?, style?, options?, one?, note? }. A choice holds one option,
 * a multi a list of them; there, options with the same one(option) exclude each other.
 */
export class FormInputs {
  /** @type {string | undefined} the field that has the keyboard, or had it last */
  last = undefined;
  /** Whether one of them has the keyboard. */
  focused = false;

  /** @param {any} def @param {import("../../form/state.js").FormState} state @param {() => void} [onType] */
  constructor(def, state, onType) {
    this.state = state;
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
        onType?.();
        cx?.notify?.();
      });
      input.on("focus", () => {
        this.last = f.name;
        this.focused = true;
      });
      input.on("blur", () => {
        if (this.last === f.name) this.focused = false;
      });
      this.inputs[f.name] = input;
    }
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

/** The options of a choice or a multi as pills. @param {any} f @param {FormInputs} inputs */
function options(f, inputs) {
  const t = tokens();
  const state = inputs.state;
  const chosen = () => {
    const v = state.values[f.name];
    return f.type === "multi" ? v : [v];
  };
  /** What a press on an option leaves chosen. @param {string} o */
  const pressed = (o) => {
    if (f.type !== "multi") return o;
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

/** A field as drawn, its note muted below. @param {any} f @param {FormInputs} inputs */
export function field(f, inputs) {
  const el = control(f, inputs);
  if (!f.note) return el;
  return v_flex()
    .gap(space.inline_xs)
    .child(el)
    .child(div().map(type.meta).text_color(tokens().muted).child(f.note));
}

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
  if (f.type === "choice" || f.type === "multi") {
    const pills = options(f, inputs);
    return f.heading ? v_flex().gap(space.inline_xs).child(heading(f.heading)).child(pills) : pills;
  }
  const input = inputs.input(f.name);
  const box = div()
    .id(`field-${f.name}`)
    .on_mouse_down("left", () => input.focus()) // also a press beside the text
    .p(space.inline)
    .rounded(radius.sm)
    .border(1)
    .border_color(error ? t.blocked : t.border)
    .bg(t.surface)
    .text_color(t.foreground)
    .map(styleOf(f))
    .child(f.type === "input" ? Input.new(input).w_full() : Textarea.new(input).w_full());
  return v_flex()
    .gap(space.inline_xs)
    .when(Boolean(f.heading), (el) => el.child(heading(f.heading)))
    .when(Boolean(f.label), (el) =>
      el.child(div().map(type.label).text_color(t.muted).child(f.label)),
    )
    .child(box)
    .when(Boolean(error), (el) =>
      el.child(div().map(type.meta).text_color(t.blocked).child(error)),
    );
}

/** The form's message (a failure or the conflict warning). @param {import("../../form/state.js").FormState} state */
export function message(state) {
  const t = tokens();
  return state.message
    ? div().id("form-message").map(type.meta).text_color(t.blocked).child(state.message.message)
    : null;
}
