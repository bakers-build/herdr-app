// ticket/view/testing: the ticket's tabs and its Testing tab, as the web ticket page has them
// (ticket/placement.js tabs, testing): Overview, Testing (only while offered: the label
// ready-to-test) and Runs; a click on a tab or T (view/document.js) switches. Testing
// draws the newest testing instruction, read-only, and the test links, each opening with the
// system's opener. The web's addon card beside it is a named deviation (README).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { tokens } from "../../ui/theme.js";
import { markdown } from "../../ui/components/markdown.js";
import { heading } from "../../ui/components/text.js";
import { openUrl } from "../../ui/open-url.js";

/** The tab names, in the placement's order. */
const LABELS = { overview: "Overview", testing: "Testing", runs: "Runs" };

/** The tab bar (the tabs offered, doc.tabs()); a click picks the tab. @param {any} doc the TicketDocument @param {string} shown */
export function ticketTabs(doc, shown) {
  const t = tokens();
  return h_flex()
    .id("ticket-tabs")
    .gap(16)
    .border_b(1)
    .border_color(t.border)
    .children(
      doc.tabs().map((/** @type {"overview" | "testing" | "runs"} */ key) =>
        div()
          .id(`tab-${key}`)
          .pb(4)
          .cursor_pointer()
          .font_semibold()
          .when(key === shown, (el) =>
            el.border_b_2().border_color(t.accent).text_color(t.foreground),
          )
          .when(key !== shown, (el) => el.text_color(t.muted))
          .on_click((_e, cx) => {
            doc.tab = key;
            cx.notify();
          })
          .child(LABELS[key]),
      ),
    );
}

/** The Testing tab: the instruction (or why there is none) and the test links. @param {any} vm */
export function testingView(vm) {
  const t = tokens();
  const s = vm.testing;
  return v_flex()
    .id("testing")
    .gap(14)
    .child(
      s.instruction
        ? markdown("testing-md", s.instruction)
        : div()
            .text_color(t.muted)
            .child(/** @type {string} */ (s.empty)),
    )
    .when(s.links.length > 0, (el) =>
      el.child(
        v_flex()
          .id("testing-links")
          .gap(4)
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
      ),
    );
}
