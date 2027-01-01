// ticket/view/testing: the tab Testing of the open ticket's text, as the web ticket page has it
// (ticket/placement.js testing), only while the ticket carries ready-to-test: the newest testing
// instruction, read-only, and the test links, each opening with the system's opener. view/canvas.js
// has it among the tabs. The web's addon card beside it is a named deviation (README).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { markdown } from "../../ui/components/markdown.js";
import { heading } from "../../ui/components/text.js";
import { openUrl } from "../../ui/open-url.js";
import { row, space, tokens, type } from "../../ui/theme.js";
import { READY_TO_TEST } from "../presenter/context.js";
import { getStore } from "../store.js";

/** Whether the ticket may be tested. @param {string} id */
export function testable(id) {
  const store = getStore();
  const ticket = store.cached(id)?.ticket ?? store.partial(id)?.ticket;
  return (ticket?.labels ?? []).includes(READY_TO_TEST);
}

/** The steps one below the other, each with its number. @param {string[]} list */
const steps = (list) =>
  v_flex()
    .id("testing-steps")
    .gap(space.inline_xs)
    .children(
      list.map((text, i) =>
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
          ),
      ),
    );

/** What the tab draws. @param {any} _panel @param {any} vm @returns {any[]} */
export function testing(_panel, { testing: s }) {
  const t = tokens();
  return [
    v_flex()
      .id("zone-testing")
      .gap(space.inline_xs)
      .children([
        ...(s.steps ? [steps(s.steps)] : []),
        ...(s.instruction && !s.steps ? [markdown("testing-md", s.instruction)] : []),
        ...(s.empty ? [div().text_color(t.muted).child(s.empty)] : []),
        ...(s.links.length
          ? [
              v_flex()
                .id("testing-links")
                .py(space.inline)
                .gap(space.inline_xs)
                .child(heading("Test links"))
                .children(
                  s.links.map((/** @type {any} */ l, /** @type {number} */ i) =>
                    div()
                      .id(`testing-link-${i}`)
                      .text_color(t.accent)
                      .cursor_pointer()
                      .on_click(() => openUrl(l.href))
                      .child(l.title),
                  ),
                ),
            ]
          : []),
      ]),
  ];
}
