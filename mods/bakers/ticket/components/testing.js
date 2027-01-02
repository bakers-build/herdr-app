// ticket/components/testing: the testing instruction, as numbered steps when it has them, and the test links.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { markdown } from "../../ui/components/markdown.js";
import { heading, muted } from "../../ui/components/text.js";
import { row, space, tokens, type } from "../../ui/theme.js";
import { zone } from "./text.js";

/** @param {string} text @param {number} i */
const step = (text, i) =>
  h_flex()
    .min_h(row.bar_sm)
    .py(space.inline_xs)
    .gap(space.inline)
    .items_center()
    .child(
      div()
        .w(16)
        .flex_none()
        .map(type.label)
        .text_color(tokens().muted)
        .child(String(i + 1)),
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .child(markdown(`testing-step-${i}`, text)),
    );

/** @param {{ title: string, open: () => void }} o @param {number} i */
const link = ({ title, open }, i) =>
  div()
    .id(`testing-link-${i}`)
    .text_color(tokens().accent)
    .cursor_pointer()
    .on_click(() => open())
    .child(title);

/**
 * @param {{ steps: string[] | null, instruction: string | null, empty: string | null,
 *   links: { title: string, open: () => void }[] }} o
 *   instruction: shown where it has no steps; empty: what stands there without one
 */
export const testingZone = ({ steps, instruction, empty, links }) =>
  zone("testing", [
    ...(steps ? [v_flex().id("testing-steps").gap(space.inline_xs).children(steps.map(step))] : []),
    ...(instruction && !steps ? [markdown("testing-md", instruction)] : []),
    ...(empty ? [muted(empty)] : []),
    ...(links.length
      ? [
          v_flex()
            .id("testing-links")
            .py(space.inline)
            .gap(space.inline_xs)
            .child(heading("Test links"))
            .children(links.map(link)),
        ]
      : []),
  ]);
