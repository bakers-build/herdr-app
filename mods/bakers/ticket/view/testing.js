// ticket/view/testing (route ticket.testing): the tab Testing beside the open ticket, as the web ticket
// page has it (ticket/placement.js testing), only while the ticket carries ready-to-test: the newest
// testing instruction, read-only, and the test links, each opening with the system's opener. The
// web's addon card beside it is a named deviation (README).
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { markdown } from "../../ui/components/markdown.js";
import { heading } from "../../ui/components/text.js";
import { openUrl } from "../../ui/open-url.js";
import { space, tokens } from "../../ui/theme.js";
import { READY_TO_TEST } from "../presenter/context.js";
import { getStore } from "../store.js";
import { Follower } from "./follower.js";

/** Whether the ticket may be tested. @param {string} id */
export function testable(id) {
  const store = getStore();
  const ticket = store.cached(id)?.ticket ?? store.partial(id)?.ticket;
  return (ticket?.labels ?? []).includes(READY_TO_TEST);
}

export default class Testing extends Follower {
  render() {
    const t = tokens();
    return this.tab("testing", ({ testing: s }) => [
      s.instruction
        ? markdown("testing-md", s.instruction)
        : div()
            .text_color(t.muted)
            .child(/** @type {string} */ (s.empty)),
      ...(s.links.length
        ? [
            v_flex()
              .id("testing-links")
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
    ]);
  }
}
