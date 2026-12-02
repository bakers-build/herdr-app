// The chat's "Since you left" card: what came into this conversation while its chat was not on screen.
// Its words and counts are presenter/since.js.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { flockIcon } from "../../ui/theme.js";
import { countLine } from "../presenter/since.js";

/** @typedef {import("../../ui/theme.js").Theme} Theme */
/** @typedef {import("../presenter/since.js").Left} Left */
/** @typedef {import("../presenter/since.js").Summary} Summary */

// The card. `summary`: { state, needs } from a model, when Summaries is on and one came (else null).
// `onJump(id)`: scroll the chat to the owner's message. `onHide`: take the card away.
/**
 * @param {Theme} t
 * @param {Left} s
 * @param {Summary | undefined} summary
 * @param {(id: string, cx: import("gpui-kit").Context) => void} onJump
 * @param {(cx: import("gpui-kit").Context) => void} onHide
 */
export function sinceCard(t, s, summary, onJump, onHide) {
  const small = (/** @type {string} */ text, color = t.muted) =>
    div().text_size(12.5).text_color(color).child(text);
  // Read only inside the `when(Boolean(...))` branches below, where they are set.
  const sum = /** @type {{ state: string, needs?: string | null }} */ (summary);
  const said = /** @type {NonNullable<Left["said"]>} */ (s.said);
  return v_flex()
    .id("since-card")
    .w_full()
    .max_w(760)
    .p(14)
    .gap(8)
    .rounded(12)
    .bg(t.raised)
    .border(1)
    .border_color(t.border)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(
          div()
            .flex_1()
            .min_w(0)
            .text_size(13.5)
            .font_semibold()
            .text_color(t.foreground)
            .child("Since you left"),
        )
        .child(
          div()
            .id("since-hide")
            .flex_none()
            .size(22)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(t.muted)
            .hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => onHide(cx))
            .child(svg(flockIcon("close")).size(11)),
        ),
    )
    .child(small(countLine(s)))
    .when(Boolean(summary?.state), (el) =>
      el.child(
        v_flex()
          .gap(4)
          .child(
            div()
              .text_size(11.5)
              .text_color(t.dim)
              .child("Summary · written by a model, may be wrong"),
          )
          .child(div().text_size(13).text_color(t.foreground).child(sum.state))
          .when(Boolean(sum.needs), (el) =>
            el.child(div().text_size(13).text_color(t.foreground).child(`Needs you: ${sum.needs}`)),
          ),
      ),
    )
    .when(Boolean(s.facts), (el) =>
      el.child(
        small(
          `${summary?.state ? "From the log, not from the summary" : "From the log"}: ${s.facts}`,
        ),
      ),
    )
    .when(Boolean(s.said), (el) =>
      el.child(
        h_flex()
          .gap(10)
          .items_center()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(12.5)
              .text_color(t.muted)
              .child(`You said${said.at ? ` at ${said.at}` : ""}: ${said.text}`),
          )
          .child(
            div()
              .id("since-jump")
              .flex_none()
              .px(10)
              .h(26)
              .flex()
              .items_center()
              .rounded(8)
              .text_size(12)
              .border(1)
              .border_color(t.border)
              .text_color(t.foreground)
              .hover((st) => st.bg(t.hover))
              .on_click((_e, cx) => onJump(said.id, cx))
              .child("Jump to that message"),
          ),
      ),
    );
}
