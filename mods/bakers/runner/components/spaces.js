// runner/components/spaces: the modal Spaces: its frame, and a row for each runner with its machine, its
// folder and the button for the space there.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { button } from "../../ui/components/button.js";
import { mono, note } from "../../ui/components/text.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";

/** @typedef {(e: any, cx: import("gpui-kit").Context) => void} Press */

/** Higher than this the rows scroll. */
const ROWS_MAX_H = 520;
const SMALL = { h: row.control_sm };

/**
 * @param {{ runner: string, label: string, head: any, owner: string | null, machine: string,
 *   folder: string | null, there: boolean, reason: string | null, onShow: Press }} o
 *   label: the runner's name, by which the layout window test finds the row; head: what shows it;
 *   there: whether its space is open; reason: why none can be made
 */
export function spaceRow(o) {
  const { runner, head, owner, machine, folder, there, reason, onShow } = o;
  const t = tokens();
  const off = !there && reason !== null;
  return v_flex()
    .id(`space-${runner}`)
    .gap(space.inline_xs)
    .py(space.inline)
    .border_t(1)
    .border_color(t.border)
    .child(head)
    .children(owner ? [note(`of ${owner}`)] : [])
    .child(
      h_flex()
        .min_w(0)
        .gap(space.inline)
        .items_center()
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(div().child(machine))
            .children(folder ? [mono(folder).min_w(0).truncate().text_color(t.muted)] : []),
        )
        .child(
          button(`space-${runner}-${there ? "show" : "open"}`, there ? "Show" : "Open", onShow, {
            ...SMALL,
            ...(off ? { disabled: true, reason: reason ?? "" } : {}),
          }),
        ),
    )
    .children(off ? [note(reason ?? "")] : []);
}

/** The rows below what could not be read. @param {{ failed: string[], rows: any[] }} o */
export const spacesBody = ({ failed, rows }) =>
  v_flex()
    .gap(space.inline)
    .children(failed.map((why) => note(why, "blocked")))
    .child(v_flex().id("spaces-rows").max_h(ROWS_MAX_H).overflow_y_scroll().children(rows));

/** @param {{ title: string, focus: import("gpui-kit").FocusHandle, onKey: Press, onClose: () => void,
 *   body: any }} o */
export function spacesDialog({ title, focus, onKey, onClose, body }) {
  const t = tokens();
  return v_flex()
    .id("spaces")
    .w_full()
    .p(space.block)
    .gap(space.stack)
    .bg(t.popover)
    .rounded(radius.sm) // as its frame
    .map(type.body)
    .text_color(t.foreground)
    .track_focus(focus)
    .on_mouse_down("left", () => focus.focus())
    .on_key_down(onKey)
    .child(
      h_flex()
        .gap(space.inline)
        .items_center()
        .child(div().flex_1().min_w(0).truncate().map(type.section_title).child(title))
        .child(button("spaces-close", "Close", () => onClose(), SMALL)),
    )
    .child(body);
}
