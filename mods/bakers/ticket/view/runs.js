// ticket/view/runs (route ticket.runs): the tab Run beside a ticket without a live run terminal: why
// a run that goes on is not here, then every run, the newest first. A click unfolds its result, agent,
// start, end and duration.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { tokens } from "../../ui/theme.js";
import { Follower } from "./follower.js";

export default class Runs extends Follower {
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
    const t = tokens();
    const muted = (/** @type {string} */ text) => div().text_color(t.muted).child(text);
    const open = this.open.has(r.key);
    return v_flex()
      .min_w(0)
      .child(
        h_flex()
          .id(`run-${r.key}`)
          .min_w(0)
          .h(26)
          .px(6)
          .gap(8)
          .items_center()
          .rounded(6)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            if (open) this.open.delete(r.key);
            else this.open.add(r.key);
            cx.notify();
          })
          .child(div().flex_none().font_semibold().child(r.title))
          .children(r.step ? [muted(r.step)] : [])
          .child(div().flex_1().min_w(0).truncate().child(r.state))
          .child(muted(r.age)),
      )
      .when(open, (el) =>
        el.child(
          v_flex()
            .id(`run-facts-${r.key}`)
            .px(6)
            .py(4)
            .gap(4)
            .children(
              r.facts.map((/** @type {[string, string]} */ [name, value]) =>
                h_flex().gap(8).child(muted(name).flex_none().w(64)).child(div().child(value)),
              ),
            ),
        ),
      );
  }

  render() {
    const muted = (/** @type {string} */ text) => div().text_color(tokens().muted).child(text);
    return this.tab("runs", ({ runs }) => [
      ...(runs.reason ? [muted(runs.reason)] : []),
      runs.empty
        ? muted(runs.empty)
        : v_flex()
            .id("runs")
            .children(runs.all.map((/** @type {any} */ r) => this.row(r))),
    ]);
  }
}
