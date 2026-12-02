// chat/view/summary-settings: the Bakery settings' part WHAT AGENTS DID (route chat.summary-settings): Summaries,
// the program that writes them, and its model, a line of text with the program's models under it. The settings
// dialog draws it with its controls and its settings (render's `kit`). Another program empties the model.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState } from "gpui-base";
import { shared, setShared } from "herdr";
import { hasCommand } from "../../core/helper.js";
import { setting, setSetting } from "../../shell/store.js";
import { picks } from "../../ui/components/settings.js";
import { summaryModels, summaryUsage } from "../repository.js";

/** @typedef {import("../../ui/components/settings.js").Setting} Setting */
/** A model the helper lists. @typedef {{ id: string, note?: string }} Model */
/** The helper's count of the summary runs of a time. @typedef {{ runs: number, failed?: number, sent: number, got: number }} Usage */

// Summaries on: what is sent, under the row.
const SUMMARY_SENT =
  "When an agent stops, the end of its last turn and your message that started it go to the model. A model can be wrong; the line from the log stays on the card.";
// The model: a line of text with the program's models under it, not choices. `empty`: what runs when no model is named.
const MODEL = {
  key: "summary_model",
  title: "Model",
  about: "Pick one from the list, or type a name.",
};
/** @type {Record<string, string>} */
const MODEL_EMPTY = {
  claude: "claude-haiku-5-5",
  codex: "the model Codex uses by default",
  pi: "the model pi uses by default",
};
/** @type {Record<string, string>} */
const MODEL_SOURCE = {
  "built-in":
    "Claude Code has no command that lists its models. This is a short list kept in Flockbook; you can type another name.",
  file: "From Codex's own list on this computer.",
  program: "From pi --list-models.",
};
// "Today: 42 runs of a model, about 96,000 characters sent and 5,100 back.\nLast 7 days: 210 runs, …" from the
// helper's count, a line for each time; "" when there is none. Characters, not tokens: the programs do not all say their tokens.
/** @param {number} n */
const about = (n) =>
  (n >= 10000
    ? Math.round(n / 1000) * 1000
    : n >= 1000
      ? Math.round(n / 100) * 100
      : n
  ).toLocaleString("en-US");
/** @param {{ today?: Usage, week?: Usage } | null | undefined} u */
export function usageText(u) {
  if (!u?.today || !u?.week) return "";
  /** @param {Usage} x */
  const part = (x) =>
    `${x.runs} ${x.runs === 1 ? "run" : "runs"} of a model${x.failed ? ` (${x.failed} failed)` : ""}, about ${about(x.sent)} characters sent and ${about(x.got)} back`;
  if (!u.week.runs) return "No model ran for a summary in the last 7 days.";
  return `Today: ${part(u.today)}.\nLast 7 days: ${part(u.week)}.`;
}
export const KEY_USAGE = "bakery.summary.usage"; // { today, week }: the helper's summary-usage lines, or null
export const KEY_MODELS = "bakery.summary.models"; // { [program]: { models: [{ id, note }], source } | { error } }
const MODELS_SHOWN = 8;
// The models to show for what the field holds: all of them while it holds the saved name (or nothing), else those
// with the typed text in their name.
/** @param {Model[]} models @param {unknown} typed @param {unknown} saved */
export function modelMatches(models, typed, saved) {
  const q = String(typed ?? "")
    .trim()
    .toLowerCase();
  return !q || q === String(saved ?? "").toLowerCase()
    ? models
    : models.filter((m) => m.id.toLowerCase().includes(q));
}

export class SummarySettings {
  /** @param {unknown} _props @param {import("gpui-kit").Context} _cx */
  init(_props, _cx) {
    // The summary's model: saved on Enter or when the field loses the keys.
    /** @type {InputState} */
    this.model = InputState.new({ placeholder: "Default" });
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const saveModel = (_e, cx) => this.pickModel(this.model.value(), cx);
    this.model.on("submit", saveModel);
    this.model.on("blur", saveModel);
    // The list under the field follows what is typed.
    this.model.on("change", (_e, cx) => cx.notify?.());
  }

  // The dialog read the file: the field shows the saved model.
  loaded() {
    this.model.set_value(setting("summary_model"));
  }

  // After the dialog redrew: the models and the count are asked.
  /** @param {import("gpui-kit").Context} cx */
  async load(cx) {
    await this.loadModels(cx);
    await this.loadUsage(cx);
  }

  modelInput() {
    return Input.new(this.model).w_full();
  }

  // Another program: the model named for the one before is not its model, so the field is emptied.
  /** @param {string} key @param {unknown} value @param {import("gpui-kit").Context} cx */
  choose(key, value, cx) {
    cx.spawn(async (cx) => {
      const other = key === "summary_by" && value !== setting("summary_by");
      await setSetting(key, value);
      if (other && setting("summary_model")) {
        await setSetting("summary_model", "");
        this.model.set_value("");
      }
      cx.notify();
      if (key === "summary_by" || key === "summaries") {
        await this.loadModels(cx);
        await this.loadUsage(cx);
      }
    });
  }

  /** @param {unknown} name @param {import("gpui-kit").Context} cx */
  pickModel(name, cx) {
    const v = String(name ?? "").trim();
    if (this.model.value() !== v) this.model.set_value(v);
    if (v === setting("summary_model")) {
      cx.notify?.();
      return;
    }
    cx.spawn(async (cx) => {
      await setSetting("summary_model", v);
      cx.notify();
    });
  }

  // Asks the helper how many times a model ran for a summary, today and in the last 7 days. An older helper
  // without the command: no line.
  /** @param {import("gpui-kit").Context | undefined} cx */
  async loadUsage(cx) {
    if (setting("summaries") !== "on" || !(await hasCommand("summary-usage"))) return;
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    const r = await summaryUsage([day.getTime(), day.getTime() - 6 * 86400000]);
    const l = r.error ? [] : r.lines.filter((x) => x.type === "summary-usage");
    setShared(KEY_USAGE, l.length === 2 ? { today: l[0], week: l[1] } : null);
    cx?.notify?.();
  }

  // Asks the helper for the chosen program's models, once per program while the app runs. An older helper
  // without the command: the field alone.
  /** @param {import("gpui-kit").Context | undefined} cx */
  async loadModels(cx) {
    const by = setting("summary_by");
    if (
      setting("summaries") !== "on" ||
      by === "own" ||
      /** @type {Record<string, any> | undefined} */ (shared(KEY_MODELS))?.[by]?.models
    )
      return;
    if (!(await hasCommand("summary-models"))) return;
    const r = await summaryModels(by);
    const l = r.error ? null : r.lines.find((x) => x.type === "models");
    setShared(KEY_MODELS, {
      ...(shared(KEY_MODELS) ?? {}),
      [by]: l ? { models: l.models ?? [], source: l.source } : { error: true },
    });
    cx?.notify?.();
  }

  // The rows: Summaries, and while it is on the program and (unless each agent's own) its model. Only the
  // settings dialog draws it, with its controls; alone it draws nothing.
  /** @param {import("gpui-kit").Context} _cx @param {import("../../ui/components/settings.js").Kit} [kit] */
  render(_cx, kit) {
    if (!kit) return [];
    const { t, seg, row, note, stacked, next, def } = kit;
    /** @param {Setting} s */
    const byRow = (s) =>
      stacked(
        s.key,
        s.title,
        s.about,
        seg(s.key, s.choices, (v, cx) => this.choose(s.key, v, cx)),
        [note(/** @type {Record<string, string>} */ (s.notes)[setting(s.key)])],
      );
    // The model: the field, and under it the program's models (those that match what is typed). A click picks one.
    const modelRow = () => {
      const by = setting("summary_by"),
        saved = setting("summary_model"),
        got = /** @type {Record<string, any> | undefined} */ (shared(KEY_MODELS))?.[by];
      const all = got?.models ?? [],
        hits = modelMatches(all, this.model.value(), saved),
        shown = hits.slice(0, MODELS_SHOWN);
      /** @param {string} id @param {string} name @param {string} text @param {boolean} on */
      const pick = (id, name, text, on) =>
        h_flex()
          .id(id)
          .w_full()
          .h(28)
          .px(10)
          .gap(10)
          .items_center()
          .rounded(6)
          .tab_index(next())
          .when(on, (el) => el.bg(t.selected))
          .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
          .focus((x) => x.border(1).border_color(t.accent))
          .on_click((_e, cx) => this.pickModel(name, cx))
          .on_key_down((e, cx) => {
            if (picks(e)) {
              cx.stop_propagation?.();
              this.pickModel(name, cx);
            }
          })
          .child(
            div()
              .flex_none()
              .text_size(12)
              .font_family("Menlo")
              .text_color(t.foreground)
              .child(name || "Default"),
          )
          .child(
            div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(text),
          );
      const field = h_flex()
        .id("set-summary_model-field")
        .w(360)
        .h(30)
        .flex_none()
        .px(10)
        .items_center()
        .rounded(6)
        .bg(t.background)
        .border(1)
        .border_color(t.border)
        .text_size(12)
        .child(this.modelInput());
      /** @type {import("gpui-kit").Element[]} */
      const under = [];
      if (all.length) {
        under.push(
          v_flex()
            .id("set-summary_model-list")
            .w_full()
            .gap(1)
            .child(pick("set-model-default", "", MODEL_EMPTY[by], !saved))
            .children(
              shown.map((m, i) => pick(`set-model-${i}`, m.id, m.note ?? "", m.id === saved)),
            ),
        );
        if (hits.length > shown.length)
          under.push(
            note(`${hits.length - shown.length} more. Type a part of a name to see fewer.`),
          );
        if (!hits.length)
          under.push(
            note("No model in the list has this in its name. The name is used as you typed it."),
          );
        under.push(note(MODEL_SOURCE[got.source] ?? ""));
      } else {
        under.push(
          note(
            `Empty: ${MODEL_EMPTY[by]}.${got?.error ? " The list of models could not be read." : ""}`,
          ),
        );
      }
      return stacked(MODEL.key, MODEL.title, MODEL.about, field, under);
    };
    // The rows under Summaries show only while it is on; each agent's own program runs its default model.
    /** @param {string} k */
    const shows = (k) =>
      (k !== "summary_by" && k !== MODEL.key) ||
      (setting("summaries") === "on" && (k !== MODEL.key || setting("summary_by") !== "own"));
    /** @param {string} k */
    const rowFor = (k) => {
      if (k === MODEL.key) return modelRow();
      const s = def(k);
      if (s.notes) return byRow(s);
      /** @param {Setting} s */
      const plain = (s) => row(s, (v, cx) => this.choose(s.key, v, cx));
      return k === "summaries" && setting(k) === "on"
        ? plain({
            ...s,
            about: [
              SUMMARY_SENT,
              usageText(/** @type {{ today?: Usage, week?: Usage } | null} */ (shared(KEY_USAGE))),
            ]
              .filter(Boolean)
              .join("\n"),
          })
        : plain(s);
    };
    return ["summaries", "summary_by", MODEL.key].filter(shows).map(rowFor);
  }
}
