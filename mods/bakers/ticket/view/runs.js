// ticket/view/runs (route ticket.runs): the tab Run beside a ticket without a live run terminal: why
// a run that goes on is not here, then every run, the newest first. A click unfolds its result, agent,
// start, end and duration.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { facts, listRow, ruled } from "../../ui/components/list-row.js";
import { space, tokens } from "../../ui/theme.js";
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
    return v_flex()
      .min_w(0)
      .child(
        listRow(`run-${r.key}`, {
          meta: r.meta,
          title: r.state,
          onClick: (_e, cx) => {
            if (open) this.open.delete(r.key);
            else this.open.add(r.key);
            cx.notify();
          },
        }),
      )
      .when(open, (el) =>
        el.child(
          v_flex()
            .id(`run-facts-${r.key}`)
            .px(space.inline)
            .pb(space.stack)
            .gap(space.inline_xs)
            .children(
              r.facts.map((/** @type {[string, string]} */ [name, value]) =>
                h_flex()
                  .gap(space.inline)
                  .child(facts([name]).flex_none().w(104))
                  .child(div().child(value)),
              ),
            ),
        ),
      );
  }

  render() {
    const muted = (/** @type {string} */ text) =>
      div().p(space.inline).text_color(tokens().muted).child(text);
    return this.tab("runs", ({ runs }) => [
      ...(runs.reason ? [muted(runs.reason)] : []),
      runs.empty
        ? muted(runs.empty)
        : v_flex()
            .id("runs")
            .gap(space.inline_xs)
            .children(ruled(runs.all.map((/** @type {any} */ r) => this.row(r)))),
    ]);
  }
}
