// runner/view/project: the controls of a project's runners in the modal Spaces (view/spaces.js), one
// runner at a time. Each has its state and Start or Stop; a click on its name unfolds autostart and
// assignment. Stop asks in place, naming the tickets with an active run. The start or stop itself runs
// in the window (runner/store.js), so it survives the closed modal.
import { classify } from "../../core/errors.js";
import { Fields } from "../../ui/form/field.js";
import { setAutostart, setField } from "../commands.js";
import { runnerCard } from "../components/runner.js";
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
/** The modal may stay open for hours: an older answer is read again before anything stops. */
const ANSWER_MS = 60_000;

export default class ProjectRunners {
  /** The runners whose settings are unfolded. @type {Set<string>} */
  open = new Set();
  /** @type {Ask | null} one question at a time */
  ask = null;
  fields = new Fields({ after: requestLoad });

  /** Called before every drawing: ends a question about a runner stopped or gone meanwhile. */
  settle() {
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
    enqueue("stop", ask.uuid, { toast: true }); // the modal may be closed by then
  }

  /** @param {Runner} r @returns {import("../../ui/form/field.js").Field[]} */
  settings(r) {
    const { me } = getRunners();
    return [
      {
        name: `${r.uuid}-autostart`,
        label: "Autostart",
        of: r.label,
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
        of: r.label,
        value: r.assignment,
        text: ASSIGNMENT.find((o) => o.value === r.assignment)?.label,
        locked: whyLocked("assignment", r, me),
        options: ASSIGNMENT,
        save: (v) => setField(r.uuid, "assignment", v),
      },
    ];
  }

  /** @param {Ask} ask @returns {import("../components/runner.js").Question} */
  question(ask) {
    return {
      text: stopText(ask),
      ready: ask.at !== null,
      onStop: (_e, cx) => {
        if (this.ask?.uuid === ask.uuid) this.confirm(this.ask, cx);
        cx.notify();
      },
      onKeep: (_e, cx) => {
        if (this.ask?.uuid === ask.uuid) this.ask = null;
        cx.notify();
      },
    };
  }

  /** @param {Runner} r */
  runner(r) {
    const s = runnerStatus(r.uuid);
    // while it starts or stops, that is also why the button is off
    const lines = [...new Set([s.busy, s.reason])].filter((text) => text !== null);
    const open = this.open.has(r.uuid);
    return runnerCard({
      uuid: r.uuid,
      label: r.label,
      online: r.online,
      status: { ...s, text: s.text.toLowerCase() },
      open,
      onFold: (_e, cx) => {
        if (!this.open.delete(r.uuid)) this.open.add(r.uuid);
        cx.notify();
      },
      onButton: (_e, cx) => {
        if (s.kind === "start") enqueue("start", r.uuid, { toast: true });
        else this.askStop(r.uuid, cx);
        cx.notify();
      },
      lines: [
        ...lines.map((text) => ({ text })),
        ...(s.error ? [{ text: s.error, tone: "blocked" }] : []),
      ],
      question: this.ask?.uuid === r.uuid ? this.question(this.ask) : null,
      settings: open ? this.settings(r).map((f) => this.fields.draw(f)) : [],
    });
  }
}
