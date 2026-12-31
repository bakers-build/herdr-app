// runner/view/project (route runner.project): the runners of the open project, drawn by the project
// panel in place of plain rows. Each has its state and Start or Stop; a click on its name unfolds
// autostart and assignment. Stop asks in place, naming the tickets with an active run. The start or
// stop itself runs in the window (runner/store.js), so it survives a closed panel.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { classify } from "../../core/errors.js";
import { button } from "../../ui/components/button.js";
import { dot } from "../../ui/components/dot.js";
import { Fields } from "../../ui/form/field.js";
import { icons, radius, row, space, tokens, type } from "../../ui/theme.js";
import { setAutostart, setField } from "../commands.js";
import { whyLocked } from "../model.js";
import { AUTOSTART_HINT, runnerStatus, stopText } from "../presenter/detail.js";
import { activeRuns } from "../repository.js";
import { enqueue, getRunners, requestLoad } from "../store.js";

/** @typedef {import("../model.js").Runner} Runner */
/**
 * @typedef {{ uuid: string, runs: { ticket: string }[] | null, error: string | null,
 *   at: number | null }} Ask
 *   a pending stop; runs: null while read; at: when they were read, or failed to
 */

const ASSIGNMENT = [
  { key: "machine", label: "As its machine", value: "machine" },
  { key: "allow", label: "Allowed", value: "allow" },
  { key: "forbid", label: "Not allowed", value: "forbid" },
];
/** The panel stays open for hours: an older answer is read again before anything stops. */
const ANSWER_MS = 60_000;
const SMALL = { h: row.control_sm };

/** A small line under a runner. @param {string} text @param {string} [tone] */
const line = (text, tone = "muted") => div().map(type.meta).text_color(tokens()[tone]).child(text);

export default class ProjectRunners {
  /** @type {string | null} */
  project = null;
  /** The runners whose settings are unfolded. @type {Set<string>} */
  open = new Set();
  /** @type {Ask | null} one question at a time */
  ask = null;
  fields = new Fields({ after: requestLoad });

  /** The project to draw, told before every drawing. Nothing of the last one stays.
   *  @param {string} project */
  show(project) {
    if (project !== this.project) {
      this.project = project;
      this.open.clear();
      this.ask = null;
      this.fields.reset();
    }
    // stopped or gone meanwhile: nothing to ask any more
    if (this.ask && !getRunners().runner(this.ask.uuid)?.online) this.ask = null;
  }

  /** Asks before stopping, once it knows which tickets are running. @param {string} uuid @param {any} cx */
  askStop(uuid, cx) {
    /** @type {Ask} */
    const ask = { uuid, runs: null, error: null, at: null };
    this.ask = ask;
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        ask.runs = await activeRuns(uuid);
      } catch (e) {
        ask.error = classify(e)?.message ?? String(e);
      }
      ask.at = Date.now();
      cx.notify();
    });
  }

  /** Stops the runner, unless the answer shown is old: then it asks again. @param {Ask} ask @param {any} cx */
  confirm(ask, cx) {
    if (ask.at === null || Date.now() - ask.at > ANSWER_MS) return this.askStop(ask.uuid, cx);
    this.ask = null;
    enqueue("stop", ask.uuid);
  }

  /** @param {Runner} r @returns {import("../../ui/form/field.js").Field[]} */
  settings(r) {
    const { me } = getRunners();
    return [
      {
        name: `${r.uuid}-autostart`,
        label: "Autostart",
        value: r.autostart,
        text: r.autostart === null ? null : r.autostart ? "On" : "Off",
        locked: whyLocked("autostart", r, me),
        hint: AUTOSTART_HINT,
        options: [
          { key: "on", label: "On", value: true },
          { key: "off", label: "Off", value: false },
        ],
        save: (v) => setAutostart(r.uuid, v),
      },
      {
        name: `${r.uuid}-assignment`,
        label: "Assignment",
        value: r.assignment,
        text: ASSIGNMENT.find((o) => o.value === r.assignment)?.label,
        locked: whyLocked("assignment", r, me),
        options: ASSIGNMENT,
        save: (v) => setField(r.uuid, "assignment", v),
      },
    ];
  }

  /** The name with its state, and the button. @param {Runner} r @param {ReturnType<typeof runnerStatus>} s */
  head(r, s) {
    const t = tokens();
    const open = this.open.has(r.uuid);
    return h_flex()
      .min_w(0)
      .gap(space.inline)
      .items_center()
      .child(
        h_flex()
          .id(`runner-${r.uuid}-name`)
          .flex_1()
          .min_w(0)
          .gap(space.inline_xs)
          .items_center()
          .cursor_pointer()
          .hover((e) => e.bg(t.hover))
          .on_click((_e, cx) => {
            if (!this.open.delete(r.uuid)) this.open.add(r.uuid);
            cx.notify();
          })
          .child(
            svg(open ? icons.down : icons.right)
              .size(10)
              .flex_none(),
          )
          .child(dot(s.tone, !r.online))
          .child(div().min_w(0).truncate().child(r.label))
          .child(line(s.text.toLowerCase()).flex_none()),
      )
      .child(
        button(
          `runner-${r.uuid}-${s.kind}`,
          s.label,
          (_e, cx) => {
            if (s.kind === "start") enqueue("start", r.uuid);
            else this.askStop(r.uuid, cx);
            cx.notify();
          },
          { ...SMALL, ...(s.reason ? { disabled: true, reason: s.reason } : {}) },
        ),
      );
  }

  /** @param {Ask} ask */
  question(ask) {
    const t = tokens();
    const id = `runner-${ask.uuid}-ask`;
    return v_flex()
      .id(id)
      .gap(space.inline)
      .p(space.inline)
      .rounded(radius.sm)
      .border(1)
      .border_color(t.blocked)
      .child(div().child(stopText(ask)))
      .child(
        h_flex()
          .gap(space.inline)
          .child(
            button(
              `${id}-yes`,
              "Stop runner",
              (_e, cx) => {
                this.confirm(ask, cx);
                cx.notify();
              },
              { ...SMALL, disabled: ask.at === null },
            ),
          )
          .child(
            button(
              `${id}-no`,
              "Keep running",
              (_e, cx) => {
                this.ask = null;
                cx.notify();
              },
              SMALL,
            ),
          ),
      );
  }

  /** @param {Runner} r */
  runner(r) {
    const s = runnerStatus(r.uuid);
    // while it starts or stops, that is also why the button is off
    const lines = [...new Set([s.busy, s.reason])].filter((text) => text !== null);
    const el = v_flex()
      .id(`runner-${r.uuid}`)
      .gap(space.inline_xs)
      .child(this.head(r, s))
      .children(lines.map((text) => line(text)));
    if (s.error) el.child(line(s.error, "blocked"));
    if (this.ask?.uuid === r.uuid) el.child(this.question(this.ask));
    if (this.open.has(r.uuid))
      el.child(
        v_flex()
          .pl(space.group)
          .pb(space.inline_xs)
          .gap(space.inline)
          .children(this.settings(r).map((f) => this.fields.draw(f))),
      );
    return el;
  }

  render() {
    const its = getRunners().runners.filter(
      (r) => this.project && r.project?.uuid === this.project,
    );
    return v_flex()
      .gap(space.inline_xs)
      .children(its.map((r) => this.runner(r)));
  }
}
