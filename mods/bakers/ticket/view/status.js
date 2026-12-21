// ticket/view/status: the status item of the ticket module: the project choice (All projects,
// the one chosen, or how many), the need-you count among them and the last update (or "bakers
// offline"); a click opens the Tickets tab on Needs me. The shell's status block draws it
// (status.item "ticket").
import { div } from "gpui-kit";
import { classify } from "../../core/errors.js";
import { loadChoices, projectChoices } from "../../project/state.js";
import { tokens } from "../../ui/theme.js";
import { scopeLabel, statusParts } from "../presenter/counts.js";
import { currentProjects, DEFAULT_FILTER, setFilter } from "../filter.js";
import { getStore, loadError } from "../store.js";
import { ensureTicketsTab } from "../tabs.js";

export default class TicketStatus {
  /** The names of the chosen projects come from the project list; the block draws again after. */
  init() {
    return loadChoices().catch(() => null);
  }

  render() {
    const t = tokens();
    const store = getStore();
    const chosen = currentProjects();
    const parts = statusParts({
      scope: scopeLabel(chosen, projectChoices()),
      count: store.needs(chosen).count,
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
    setFilter({ ...DEFAULT_FILTER, needsMe: true });
    ensureTicketsTab();
  }
}
