// ticket/view/runs (route ticket.runs): the tab Run beside a ticket without a live run terminal: why
// a run that goes on is not here, then every run, the newest first. A click unfolds its result, agent,
// start, end and duration.
import { hint } from "../../ui/components/text.js";
import { runEntry, runList } from "../components/runs.js";
import { Follower } from "./follower.js";

export default class Runs extends Follower {
  beside = "run";

  /** @type {Set<string>} the runs unfolded */
  open = new Set();

  /** @param {any} cx */
  check(cx) {
    const other = super.check(cx);
    if (other) this.open.clear();
    return other;
  }

  /** @param {any} r a run (presenter/context.js runs) */
  row(r) {
    const open = this.open.has(r.key);
    return runEntry({
      key: r.key,
      meta: r.meta,
      title: r.state,
      facts: r.facts,
      open,
      onToggle: (_e, cx) => {
        if (open) this.open.delete(r.key);
        else this.open.add(r.key);
        cx.notify();
      },
    });
  }

  render() {
    return this.tab("runs", ({ runs }) => [
      ...(runs.reason ? [hint(runs.reason)] : []),
      runs.empty ? hint(runs.empty) : runList(runs.all.map((/** @type {any} */ r) => this.row(r))),
    ]);
  }
}
