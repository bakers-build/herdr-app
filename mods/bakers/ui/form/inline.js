// ui/form/inline: a form drawn in place (the title and description editor): the text fields,
// the message, then the hint. Its keys send and cancel it (form/keys.js); it has no buttons.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";

import { field, message } from "./inputs.js";
import { space, tokens, type } from "../theme.js";

/**
 * @param {string} id
 * @param {any} def
 * @param {import("./inputs.js").FormInputs} inputs
 */
export function inlineForm(id, def, inputs) {
  const t = tokens();
  const fields = def.fields ?? [];
  const msg = message(inputs.state);
  return v_flex()
    .id(id)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()) // the frame around it would take the keyboard
    .w_full()
    .gap(space.inline)
    .children(fields.map((/** @type {any} */ f) => field(f, inputs)))
    .when(Boolean(msg), (el) => el.child(msg ?? ""))
    .when(Boolean(def.hint), (el) =>
      el.child(div().map(type.meta).text_color(t.muted).child(def.hint)),
    );
}
