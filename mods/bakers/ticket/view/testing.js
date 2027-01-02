// ticket/view/testing: the tab Testing of the open ticket's text, as the web ticket page has it
// (ticket/placement.js testing), only while the ticket carries ready-to-test: the newest testing
// instruction, read-only, and the test links, each opening with the system's opener. view/canvas.js
// has it among the tabs. The web's addon card beside it is a named deviation (README).
import { openUrl } from "../../ui/open-url.js";
import { testingZone } from "../components/testing.js";
import { READY_TO_TEST } from "../presenter/context.js";
import { getStore } from "../store.js";

/** Whether the ticket may be tested. @param {string} id */
export function testable(id) {
  const store = getStore();
  const ticket = store.cached(id)?.ticket ?? store.partial(id)?.ticket;
  return (ticket?.labels ?? []).includes(READY_TO_TEST);
}

/** What the tab draws. @param {any} _panel @param {any} vm @returns {any[]} */
export const testing = (_panel, { testing: { steps, instruction, empty, links } }) => [
  testingZone({
    steps,
    instruction,
    empty,
    links: links.map((/** @type {{ title: string, href: string }} */ { title, href }) => ({
      title,
      open: () => openUrl(href),
    })),
  }),
];
