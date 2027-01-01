// ticket/view/status: the status item of the ticket module: the last update, or "bakers offline". The
// shell's status block draws it (status.item "ticket").
import { div } from "gpui-kit";
import { classify } from "../../core/errors.js";
import { statusText } from "../presenter/counts.js";
import { getStore, loadError } from "../store.js";

export default class TicketStatus {
  render() {
    const text = statusText({
      updated: getStore().updated,
      failure: classify(loadError()),
      now: Date.now(),
    });
    return div().truncate().child(text);
  }
}
