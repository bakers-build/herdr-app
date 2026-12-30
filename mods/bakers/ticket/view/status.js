// ticket/view/status: the status item of the ticket module: the My runs count and the last update (or
// "bakers offline"); a click goes to the tree on My runs. The shell's status block draws it
// (status.item "ticket").
import { div } from "gpui-kit";
import { classify } from "../../core/errors.js";
import { showTree } from "../../core/front.js";
import { tokens } from "../../ui/theme.js";
import { statusParts } from "../presenter/counts.js";
import { DEFAULT_FILTER, setFilter } from "../filter.js";
import { getStore, loadError } from "../store.js";

export default class TicketStatus {
  render() {
    const t = tokens();
    const store = getStore();
    const parts = statusParts({
      count: store.myRuns().count,
      updated: store.updated,
      failure: classify(loadError()),
      now: Date.now(),
    });
    return parts.map((p) =>
      div()
        .truncate()
        .when(Boolean(p.tone), (el) => el.text_color(t[p.tone ?? "foreground"]))
        .when(Boolean(p.strong), (el) => el.font_semibold())
        .child(p.text),
    );
  }

  click() {
    setFilter({ ...DEFAULT_FILTER, myRuns: true });
    showTree();
  }
}
