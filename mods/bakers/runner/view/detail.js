// runner/view/detail (route runner.detail): a runner in the overlay: whether it is online, Start
// or Stop, and its fields. Stop asks in place, naming the tickets with an active run. The start or
// stop itself runs in the window (runner/store.js), so it survives a closed overlay.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { button } from "../../ui/components/button.js";
import { dot } from "../../ui/components/dot.js";
import { Fields } from "../../ui/form/field.js";
import { tokens } from "../../ui/theme.js";
import { setAutostart, setField } from "../commands.js";
import { whyLocked } from "../model.js";
import { AUTOSTART_HINT, runnerStatus, stopText } from "../presenter/detail.js";
import { activeRuns } from "../repository.js";
import { enqueue, getRunners, requestLoad } from "../store.js";

const ASSIGNMENT = [
  { key: "machine", label: "As its machine", value: "machine" },
  { key: "allow", label: "Allowed", value: "allow" },
  { key: "forbid", label: "Not allowed", value: "forbid" },
];

export default class RunnerDetail {
  /** @type {{ runs: { ticket: string }[] | null, error: string | null } | null} the pending stop */
  ask = null;

  /** @param {{ id: string | null, focus?: () => void }} p */
  constructor(p) {
    this.id = p.id;
    this.fields = new Fields({ focus: p.focus, after: requestLoad });
  }

  /** @param {string | null} id */
  show(id) {
    if (id === this.id) return;
    this.id = id;
    this.ask = null;
    this.fields.reset();
  }

  typing() {
    return this.fields.open !== null;
  }

  /** What Esc ends first: typing, then a pending stop; false when there is neither. */
  escape() {
    if (this.fields.cancel()) return true;
    const was = this.ask !== null;
    this.ask = null;
    return was;
  }

  /** Asks before stopping, once it knows which tickets are running. @param {string} id @param {any} cx */
  askStop(id, cx) {
    /** @type {{ runs: { ticket: string }[] | null, error: string | null }} */
    const ask = { runs: null, error: null };
    this.ask = ask;
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        ask.runs = await activeRuns(id);
      } catch (e) {
        ask.error = classify(e)?.message ?? String(e);
      }
      cx.notify();
    });
  }

  /** @param {import("../model.js").Runner} r @returns {import("../../ui/form/field.js").Field[]} */
  list(r) {
    const store = getRunners();
    const machine = store.machine(r.machine);
    const autostart = whyLocked("autostart", r, store.me);
    return [
      {
        name: "autostart",
        label: "Autostart",
        value: r.autostart,
        text: r.autostart === null ? null : r.autostart ? "On" : "Off",
        locked: autostart,
        hint: AUTOSTART_HINT,
        options: [
          { key: "on", label: "On", value: true },
          { key: "off", label: "Off", value: false },
        ],
        save: (v) => setAutostart(r.uuid, v),
      },
      {
        name: "assignment",
        label: "Assignment",
        value: r.assignment,
        text: ASSIGNMENT.find((o) => o.value === r.assignment)?.label,
        locked: whyLocked("assignment", r, store.me),
        options: ASSIGNMENT,
        save: (v) => setField(r.uuid, "assignment", v),
      },
      { name: "folder", label: "Folder", value: r.folder },
      {
        name: "machine",
        label: "Machine",
        value: machine?.name ?? null,
        hint: store.connection(r.machine)?.text,
        onClick: machine
          ? () => void perform(["manage.open", "machines", machine.uuid])
          : undefined,
      },
      { name: "project", label: "Project", value: r.project?.name ?? null },
      { name: "owner", label: "Owner", value: r.owner?.name ?? null },
    ];
  }

  /** @param {import("../model.js").Runner} r */
  status(r) {
    const t = tokens();
    const s = runnerStatus(r.uuid);
    return v_flex()
      .id("runner-status")
      .gap(6)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(dot(s.tone, !r.online))
          .child(s.text)
          .child(
            button(
              `runner-${s.kind}`,
              s.label,
              (_e, cx) => {
                if (s.kind === "start") enqueue("start", r.uuid);
                else this.askStop(r.uuid, cx);
                cx.notify();
              },
              { h: 24, size: 12, ...(s.reason ? { disabled: true, reason: s.reason } : {}) },
            ),
          ),
      )
      .when(Boolean(s.busy && s.busy !== s.reason), (el) =>
        el.child(
          div()
            .text_size(11)
            .text_color(t.muted)
            .child(s.busy ?? ""),
        ),
      )
      .when(Boolean(s.reason), (el) =>
        el.child(
          div()
            .text_size(11)
            .text_color(t.muted)
            .child(s.reason ?? ""),
        ),
      )
      .when(Boolean(s.error), (el) =>
        el.child(
          div()
            .text_size(11)
            .text_color(t.blocked)
            .child(s.error ?? ""),
        ),
      );
  }

  /** @param {import("../model.js").Runner} r @param {NonNullable<RunnerDetail["ask"]>} ask */
  question(r, ask) {
    const t = tokens();
    const reading = !ask.runs && !ask.error;
    const small = { h: 24, size: 12 };
    return v_flex()
      .id("runner-stop-ask")
      .gap(8)
      .p(10)
      .rounded(6)
      .border(1)
      .border_color(t.blocked)
      .child(div().child(stopText(ask)))
      .child(
        h_flex()
          .gap(8)
          .child(
            button(
              "runner-stop-yes",
              "Stop runner",
              (_e, cx) => {
                this.ask = null;
                enqueue("stop", r.uuid);
                cx.notify();
              },
              reading ? { ...small, disabled: true } : small,
            ),
          )
          .child(
            button(
              "runner-stop-no",
              "Keep running",
              (_e, cx) => {
                this.ask = null;
                cx.notify();
              },
              small,
            ),
          ),
      );
  }

  render() {
    const r = getRunners().runner(this.id);
    if (!r) return div().child("This runner is not known.");
    // stopped by someone else meanwhile: nothing to ask any more
    if (this.ask && !r.online) this.ask = null;
    const ask = this.ask;
    return v_flex()
      .gap(14)
      .child(div().text_size(15).font_semibold().child(r.label))
      .child(this.status(r))
      .when(Boolean(ask), (el) => (ask ? el.child(this.question(r, ask)) : el))
      .children(this.list(r).map((f) => this.fields.draw(f)));
  }
}
