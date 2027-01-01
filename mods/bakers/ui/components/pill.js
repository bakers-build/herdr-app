// ui/components/pill: a pill (state, Frozen, from and to in dialogs), optionally a button with a
// chevron. A tone fills it in one of our own colors.
import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";

import { icons, own, row, space, tokens, type } from "../theme.js";

/** The tones' fill and the text on it. @type {Record<string, [import("../theme.js").OwnName, import("../theme.js").OwnName]>} */
const TONES = {
  review: ["state_review", "state_ink"],
  done: ["state_done", "state_ink"],
  working: ["state_running_tint", "state_running_ink"],
};

/** @param {string} text @param {{ strong?: boolean, id?: string, chevron?: boolean, tone?: string | null, onClick?: (e: any, cx: any) => void }} [o] */
export function pill(text, o = {}) {
  const t = tokens();
  const tone = TONES[o.tone ?? ""];
  return h_flex()
    .when(Boolean(o.id), (el) => el.id(o.id ?? ""))
    .h(row.control_sm)
    .px(space.inline)
    .gap(space.inline_xs)
    .items_center()
    .rounded_full()
    .border(1)
    .border_color(o.strong ? t.foreground : t.border)
    .map(type.badge)
    .when(Boolean(o.onClick), (el) =>
      el
        .bg(t.surface)
        .cursor_pointer()
        .on_click(o.onClick ?? (() => {})),
    )
    .when(Boolean(tone), (el) => {
      const [fill, ink] = tone.map((name) => own()[name]);
      return el.bg(fill).border_color(fill).text_color(ink);
    })
    .child(text)
    .when(Boolean(o.chevron), (el) => el.child(svg(icons.down).size(10)));
}
