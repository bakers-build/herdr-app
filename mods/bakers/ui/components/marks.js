// ui/components/marks: the small pieces the views share: a status light, label chips, the kind chip.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { flockIcon } from "../theme.js";
import { SPIN_MS } from "../motion.js";

// The lights: orange (the theme's "blocked", as every "needs you" badge) needs you now, yellow waits for
// you (plan, review), green spinner works, a ring rests. RED is for real errors only.
export const RED = "#ff453a",
  YELLOW = "#ffd60a";

/** @param {string} light @param {import("../theme.js").Theme} t */
export function lightMark(light, t) {
  if (light === "working")
    return svg(flockIcon("spinner")).size(13).flex_none().text_color(t.working).spin(SPIN_MS);
  if (light === "blocked") return div().size(9).m(2).flex_none().rounded(5).bg(t.blocked);
  if (light === "waiting") return div().size(9).m(2).flex_none().rounded(5).bg(YELLOW);
  if (light === "running") return div().size(9).m(2).flex_none().rounded(5).bg(t.done);
  return div().size(12).m(0.5).flex_none().rounded(6).border(1.3).border_color(t.dim);
}

/** @param {string} text @param {import("../theme.js").Theme} t */
export const labelChip = (text, t) =>
  div()
    .flex_none()
    .h(18)
    .px(6)
    .rounded(9)
    .flex()
    .items_center()
    .text_size(10.5)
    .text_color(t.muted)
    .bg(t.raised)
    .border(1)
    .border_color(t.border)
    .child(text);

/** @type {Record<string, [string, string]>} */
const KIND = {
  question: ["QUESTION", "blocked"],
  plan_ready: ["PLAN", YELLOW],
  review: ["REVIEW", "muted"],
  blocked: ["APPROVAL", "blocked"],
  turn: ["REPLY", YELLOW],
};
/** @param {string} kind @param {import("../theme.js").Theme} t */
export function kindChip(kind, t) {
  const [text, c] = KIND[kind] ?? [String(kind).toUpperCase(), "muted"];
  const color = t[c] ?? c;
  return div()
    .flex_none()
    .h(17)
    .px(6)
    .rounded(4)
    .flex()
    .items_center()
    .text_size(10)
    .font_semibold()
    .bg(color)
    .text_color("#111111")
    .child(text);
}

/** @param {string} text @param {import("../theme.js").Theme} t */
export const mono = (text, t) =>
  div().flex_none().font_family("Menlo").text_size(11.5).text_color(t.muted).child(text);

/** @param {...any} children */
export const row = (...children) => h_flex().gap(8).items_center().children(children);

// A segmented control: a list's two scopes, a detail page's three tabs.
// options: [key, label, disabled?, badge count?]: a count shows as the sidebar's orange badge.
/**
 * @param {import("../theme.js").Theme} t @param {string} value
 * @param {[string, string, boolean?, number?][]} options @param {(key: string) => void} onPick
 * @param {string} [id] @param {Record<string, string> | null} [tips]
 */
export function segmented(t, value, options, onPick, id = "seg", tips = null) {
  /** @param {[string, string, boolean?, number?]} o */
  const opt = ([key, label, off, n]) =>
    h_flex()
      .id(`${id}-${key}`)
      .h(26)
      .px(12)
      .gap(6)
      .items_center()
      .rounded(7)
      .text_size(12.5)
      .text_color(off ? t.dim : value === key ? t.foreground : t.muted)
      .when(value === key, (el) => el.bg(t.selected))
      .when(Boolean(off), (el) => el.opacity(0.45))
      .when(value !== key && !off, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => {
            onPick(key);
            cx.notify();
          }),
      )
      .when(Boolean(tips?.[key]), (el) =>
        el.tooltip(/** @type {Record<string, string>} */ (tips)[key]),
      )
      .child(label)
      .when(/** @type {number} */ (n) > 0, (el) =>
        el.child(
          div()
            .min_w(18)
            .h(18)
            .px(5)
            .rounded(9)
            .flex()
            .items_center()
            .justify_center()
            .text_size(11)
            .font_semibold()
            .bg(t.blocked)
            .text_color(String(t.background).length > 7 ? "#0b0f14" : t.background)
            .child(String(n)),
        ),
      );
  return h_flex()
    .flex_none()
    .p(2)
    .gap(2)
    .rounded(9)
    .bg(t.chrome)
    .border(1)
    .border_color(t.border)
    .children(options.map(opt));
}

// A small outline button (as on a sidebar row).
/** @param {string} id @param {string} label @param {import("../theme.js").Theme} t @param {() => void} onClick
 *  @param {{ on?: boolean, off?: boolean }} [flags] */
export const outline = (id, label, t, onClick, { on = false, off = false } = {}) =>
  div()
    .id(id)
    .flex_none()
    .h(20)
    .px(7)
    .flex()
    .items_center()
    .rounded(6)
    .border(1)
    .text_size(11)
    .border_color(on ? t.accent : t.border)
    .text_color(off ? t.dim : on ? t.foreground : t.muted)
    .when(off, (el) => el.opacity(0.45))
    .when(!off, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick();
        }),
    )
    .child(label);
