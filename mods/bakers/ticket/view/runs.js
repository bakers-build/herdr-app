// ticket/view/runs (route ticket.runs): the tab Run beside a ticket without a live run terminal: why
// a run that goes on is not here, then every run, the newest first. A click unfolds its result, agent,
// start, end and duration, and its error log, which is read then (run/store.js). The newest run is
// unfolded by itself once it has failed.
import { div } from "gpui-kit";
import { h_flex, ScrollHandle, v_flex } from "gpui-base";
import { lasting } from "../../core/signal.js";
import { FAILED, mayHaveLog, newestFirst } from "../../run/model.js";
import { logPart } from "../../run/presenter/log.js";
import { hold, logOf, readLog } from "../../run/store.js";
import { facts, listRow, ruled } from "../../ui/components/list-row.js";
import { output } from "../../ui/components/output.js";
import { space, tokens } from "../../ui/theme.js";
import { Follower } from "./follower.js";

export default class Runs extends Follower {
  /** @type {Set<string>} the runs unfolded */
  open = new Set();
  /** @type {string | null} the failed run unfolded by itself: folded again, it stays so */
  met = null;
  /** @type {Map<string, { scroll: import("gpui-base").ScrollHandle, text: string | null }>} of each run
   *  whose log was drawn: its scroll position, and the text whose end was scrolled to */
  ends = new Map();

  /** @param {any} cx */
  check(cx) {
    const other = super.check(cx);
    if (other) {
      this.open.clear();
      this.ends.clear();
      this.met = null;
    }
    hold(this.id);
    if (this.ready) this.readLogs(cx, this.doc?.detail.runs ?? []);
    return other;
  }

  /** Unfolds the newest run when it failed, and has the logs of the unfolded ones read.
   *  @param {any} cx @param {import("../../run/model.js").Run[]} runs */
  readLogs(cx, runs) {
    const [newest] = newestFirst(runs);
    if (newest?.state === FAILED && newest.uuid !== this.met) {
      this.met = newest.uuid;
      this.open.add(newest.uuid);
    }
    for (const run of runs)
      if (this.open.has(run.uuid) && mayHaveLog(run)) lasting(cx, () => readLog(run));
  }

  /** A run's log read because a person asked for it. @param {any} r a run @param {any} cx */
  ask(r, cx) {
    lasting(cx, () => readLog({ uuid: r.key, state: r.state }, { again: true }));
    cx.notify();
  }

  /** @param {any} r a run @param {any} cx */
  toggle(r, cx) {
    if (this.open.delete(r.key)) {
      const end = this.ends.get(r.key);
      if (end) end.text = null; // unfolded again, it shows its end
    } else {
      this.open.add(r.key);
      if (r.log === "read") this.ask(r, cx);
    }
    cx.notify();
  }

  /** The scroll position of a run's log, at its end when the text is new. Made while drawing: what is made
   *  in check() would belong to the copy that woke this one.
   *  @param {string} key @param {string} text @param {number} last */
  end(key, text, last) {
    const end = this.ends.get(key) ?? { scroll: ScrollHandle.new(), text: null };
    this.ends.set(key, end);
    if (end.text !== text) end.scroll.scroll_to_item(last);
    end.text = text;
    return end.scroll;
  }

  /** The part "Error log" of an unfolded run. @param {any} r a run */
  log(r) {
    const log = logOf(r.key);
    const { note, lines, failure } = logPart(r.log, log);
    const text = log?.text ?? "";
    return output(`run-log-${r.key}`, {
      title: "Error log",
      note,
      lines,
      scroll: lines && this.end(r.key, text, lines.length),
      onCopy: lines && ((_e, cx) => cx.write_to_clipboard(text)),
      failure: failure === null ? null : { kind: "failed", message: failure, retry: true },
      onRetry: (_e, cx) => this.ask(r, cx),
    });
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
          onClick: (_e, cx) => this.toggle(r, cx),
        }),
      )
      .when(open, (el) =>
        el
          .child(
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
          )
          .children(r.log ? [this.log(r)] : []),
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
            .min_w(0)
            .gap(space.inline_xs)
            .children(ruled(runs.all.map((/** @type {any} */ r) => this.row(r)))),
    ]);
  }
}
