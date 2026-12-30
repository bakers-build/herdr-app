// ticket/view/field-picker (route ticket.field-picker): the picker of one inspector field
// (props.field of props.ticket; props.base, the value the panel showed). A single field saves
// the pick at once and closes; a list (reviewers, labels, blockers) toggles the row, saves it and
// stays open. The clear row empties the field. People, labels and tickets have a search field
// that only filters: no new label is made here. Up, Down, Enter and Esc as in every popup.
// A save goes on when the picker is closed meanwhile, with the read that follows it.
import { div } from "gpui-kit";
import { Input, InputState } from "gpui-base";
import { props } from "herdr";
import { classify } from "../../core/errors.js";
import { finishing } from "../../core/signal.js";
import { fieldOptions, matches, PICKS, saveField } from "../fields.js";
import { PopupList } from "../../ui/components/menu.js";

export default class FieldPicker extends PopupList {
  width = 280;
  /** The field picked (props.field). */
  field = "";
  /** @type {import("../fields.js").Pick} */
  pick = {};
  input = InputState.new({ placeholder: "Search" });
  /** @type {import("../fields.js").Option[] | null} null while loading */
  options = null;
  /** @type {string | null} a row that says why nothing is offered */
  note = null;
  /** The newest options read; an older answer landing later is dropped. */
  seq = 0;
  /** @type {any} the server's value as this picker last knew it: what a save compares */
  base = null;
  /** @type {Promise<unknown>} the saves under way, one after the other */
  saving = Promise.resolve();
  /** A single field's save is under way: further picks are ignored until it closes the picker. */
  busy = false;
  /** A list toggle was refused: the toggles queued after it are not sent. */
  refused = false;

  /** @param {import("gpui-shell").Props | undefined} p @param {import("gpui-kit").AsyncContext} cx */
  init(p, cx) {
    super.init(p, cx);
    const q = props();
    this.field = q.field;
    this.pick = PICKS[q.field] ?? {};
    this.base = q.base ?? (this.pick.multi ? [] : null);
    this.options = null;
    this.note = null;
    this.saving = Promise.resolve();
    this.busy = false;
    this.refused = false;
    if (this.pick.search) {
      this.typing = true;
      this.input.on("change", (_e, cx) => {
        this.at = 0;
        this.reveal();
        if (this.pick.remote) this.load(cx);
        cx.notify();
      });
      // Enter in the search picks the row under the keyboard
      this.input.on("submit", (_e, cx) => {
        this.reveal();
        const hot = this.items().filter((i) => !i.disabled)[this.at];
        hot?.choose(cx);
      });
      this.input.focus();
    }
    this.load(cx);
  }

  /** The search takes the keyboard; Esc there reaches the popup's root and closes it. */
  focusTarget() {
    return this.pick?.search ? this.input : this.handle;
  }

  /** Reads the choices for the text typed. @param {any} cx */
  load(cx) {
    const seq = ++this.seq;
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        const r = await fieldOptions(this.field, {
          ticket: props().ticket,
          base: this.base,
          query: this.input.value(),
        });
        if (seq !== this.seq) return;
        this.options = r.options;
        this.note = r.note;
      } catch (e) {
        if (seq !== this.seq) return;
        this.options = [];
        this.note = classify(e)?.message ?? String(e);
      }
      cx.notify();
    });
  }

  /** @param {any} value */
  isCurrent(value) {
    return this.pick.multi ? this.base.includes(value) : this.base === value;
  }

  /** Saves a change; a list picker keeps its base as the server now has it. @param {any} change @param {any} next @param {any} cx */
  save(change, next, cx) {
    const ticket = props().ticket;
    if (!this.pick.multi) {
      // a second pick would be compared with the value before the first: a false conflict
      if (this.busy) return;
      this.busy = true;
      void finishing(cx, async () => {
        await saveField(ticket, this.field, this.base, change);
        this.close();
      });
      return;
    }
    const base = this.base;
    this.base = next;
    cx.notify();
    const before = this.saving;
    this.saving = finishing(cx, async () => {
      await before;
      // a toggle refused before: the rest of the queue is dropped, its note stays
      if (this.refused) return;
      const outcome = await saveField(ticket, this.field, base, change);
      // refused: the panel says why and shows the server's value; this picker's view is stale
      if (outcome !== "saved") {
        this.refused = true;
        this.close();
      }
    });
  }

  /** @param {import("../fields.js").Option} o @param {any} cx */
  choose(o, cx) {
    if (!this.pick.multi) {
      if (this.isCurrent(o.value)) return this.close();
      return this.save({ value: o.value }, o.value, cx);
    }
    const on = this.isCurrent(o.value);
    const next = on
      ? this.base.filter((/** @type {any} */ v) => v !== o.value)
      : [...this.base, o.value].sort();
    this.save(on ? { remove: [o.value] } : { add: [o.value] }, next, cx);
  }

  /** @param {any} cx */
  clear(cx) {
    if (!this.pick.multi) {
      if (this.base == null) return this.close();
      return this.save({ value: null }, null, cx);
    }
    if (!this.base.length) return;
    this.save({ remove: [...this.base] }, [], cx);
  }

  /** @returns {any[]} */
  items() {
    const empty = this.pick.multi ? !this.base?.length : this.base == null;
    // while text is typed only matches are listed: Enter then never empties the field
    const q = this.input.value();
    const clear =
      this.pick.clear && !q.trim()
        ? [
            {
              key: "clear",
              label: this.pick.clear,
              current: empty,
              choose: (/** @type {any} */ cx) => this.clear(cx),
            },
          ]
        : [];
    if (!this.options) return [...clear, { key: "loading", label: "Loading...", disabled: true }];
    // a remote picker's rows are the server's answer to the text; the others filter here
    const shown = this.pick.remote ? this.options : this.options.filter((o) => matches(o.label, q));
    return [
      ...clear,
      ...shown.map((o) => ({
        key: o.key,
        label: o.label,
        current: this.isCurrent(o.value),
        hint: this.pick.multi && this.isCurrent(o.value) ? "✓" : undefined,
        choose: (/** @type {any} */ cx) => this.choose(o, cx),
      })),
      ...(this.note ? [{ key: "note", label: this.note, disabled: true }] : []),
    ];
  }

  /** @param {Record<string, import("gpui-kit").Color>} t */
  top(t) {
    if (!this.pick?.search) return null;
    return div()
      .id("picker-search")
      .h(28)
      .px(8)
      .mb(4)
      .flex()
      .items_center()
      .rounded(6)
      .border(1)
      .border_color(t.accent)
      .bg(t.surface)
      .child(Input.new(this.input).w_full());
  }
}
