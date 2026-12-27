// shell/view/manage (route shell.manage, a window): Manage bakers. Left the lists the modules
// register as manage.section, with a search field; right the detail view of the chosen row
// (section.route). It draws what the modules hold in memory and asks for a fresh load
// (section.request); the window's tasks read. Esc ends what the detail has under way, then closes.
import { div } from "gpui-kit";
import { h_flex, Input, InputState, v_flex } from "gpui-base";
import { closeOverlay, props, setShared, shared } from "herdr";
import { classify } from "../../core/errors.js";
import { fuzzyScore } from "../../core/fuzzy.js";
import { all } from "../../core/registry.js";
import { viewOf } from "../../core/router.js";
import { button } from "../../ui/components/button.js";
import { failureView, loading } from "../../ui/components/state.js";
import { claimLater } from "../../ui/keyboard.js";
import { tokens, UI_FONT } from "../../ui/theme.js";

/** @typedef {{ id: string, label: string, note: string }} Row */

/** The rows by name, or with a text the matching ones, best first. @param {Row[]} rows @param {string} q */
function filter(rows, q) {
  const sorted = rows
    .map((r) => ({ r, k: r.label.toLowerCase() }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
    .map((x) => x.r);
  if (!q) return sorted;
  return sorted
    .map((r) => ({ r, s: fuzzyScore(q, r.label) }))
    .filter((x) => x.s !== null)
    .sort((a, b) => (b.s ?? 0) - (a.s ?? 0))
    .map((x) => x.r);
}

export default class Manage {
  /** @type {import("gpui-kit").FocusHandle} init sets it before the first render */
  handle = /** @type {any} */ (null);
  input = InputState.new({ placeholder: "Search..." });
  /** @type {string | null} the list shown */
  list = null;
  /** @type {string | null} the chosen object */
  id = null;
  /** An object was asked for (props.id): the list holding it is shown once it is read. */
  wanted = false;
  /** One detail view per list, made once: text inputs must not be made while drawing. @type {Map<string, any>} */
  details = new Map();
  mounted = false;
  closed = false;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    const p = /** @type {any} */ (props()) ?? {};
    const lists = all("manage.section").map((s) => s.id);
    const last = p.id ? null : shared("bakers.manageList");
    this.list = [p.list, last].find((l) => lists.includes(l)) ?? lists[0] ?? null;
    this.id = p.id ?? null;
    this.wanted = Boolean(p.id);
    for (const s of all("manage.section")) {
      const View = viewOf(s.route);
      if (View) this.details.set(s.id, new View({ id: null, focus: () => this.takeKeyboard() }));
    }
    this.input.on("change", (_e, cx) => cx.notify());
    this.request();
    this.takeKeyboard();
    claimLater(cx, () => this.takeKeyboard());
  }

  /** The search field takes the keyboard, unless a field of the detail has it. */
  takeKeyboard() {
    if (!this.closed && !this.detail()?.typing()) this.input.focus();
  }

  /** Asks for a fresh load of every list. */
  request() {
    for (const s of all("manage.section")) s.request?.();
  }

  detail() {
    return this.details.get(this.list ?? "") ?? null;
  }

  section() {
    return all("manage.section").find((s) => s.id === this.list) ?? null;
  }

  /** @returns {Row[]} */
  rows() {
    return filter(this.section()?.rows() ?? [], this.input.value().trim());
  }

  /** The row to show: the chosen one while it is listed, else the first. @param {Row[]} rows */
  chosen(rows) {
    if (this.id && rows.some((r) => r.id === this.id)) return this.id;
    // asked for by name: its detail says when it is not known, no other object takes its place
    if (this.wanted && !this.input.value().trim()) return this.id;
    return rows[0]?.id ?? null;
  }

  /** @param {string} list */
  show(list) {
    if (list === this.list) return;
    this.list = list;
    this.id = null;
    this.wanted = false;
    this.input.set_value("");
    setShared("bakers.manageList", list);
    this.takeKeyboard();
  }

  /** @param {number} dir */
  move(dir) {
    const rows = this.rows();
    const i = rows.findIndex((r) => r.id === this.chosen(rows)) + dir;
    if (!rows[i]) return;
    this.id = rows[i].id;
    this.wanted = false;
  }

  close() {
    this.closed = true;
    closeOverlay(/** @type {any} */ (props())?.overlay);
  }

  /** @param {Record<string, import("gpui-kit").Color>} t */
  lists(t) {
    return h_flex()
      .id("manage-lists")
      .gap(4)
      .children(
        all("manage.section").map((s) => {
          const on = s.id === this.list;
          return h_flex()
            .id(`manage-list-${s.id}`)
            .h(26)
            .px(8)
            .items_center()
            .rounded(6)
            .bg(on ? t.selected : t.surface)
            .text_color(on ? t.foreground : t.muted)
            .aria_selected(on)
            .cursor_pointer()
            .on_click((_e, cx) => {
              this.show(s.id);
              cx.notify();
            })
            .child(s.label);
        }),
      );
  }

  /** @param {Record<string, import("gpui-kit").Color>} t @param {Row} r @param {boolean} on */
  row(t, r, on) {
    return v_flex()
      .id(`manage-row-${r.id}`)
      .px(8)
      .py(5)
      .rounded(4)
      .selected(on)
      .bg(on ? t.selected : t.popover)
      .cursor_pointer()
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => {
        this.id = r.id;
        this.wanted = false;
        cx.notify();
      })
      .child(div().truncate().child(r.label))
      .child(div().truncate().text_size(11).text_color(t.muted).child(r.note));
  }

  /** The rows, or why there are none; a failed refresh keeps them and says so above.
   *  @param {Record<string, import("gpui-kit").Color>} t @param {Row[]} rows @param {string | null} chosen @returns {any[]} */
  body(t, rows, chosen) {
    const { loaded, error } = this.section()?.state() ?? { loaded: true, error: null };
    const failure = classify(error);
    const out = [];
    if (failure) out.push(failureView(failure, () => this.request()));
    else if (!loaded) return [loading("Loading...")];
    if (rows.length) out.push(...rows.map((r) => this.row(t, r, r.id === chosen)));
    else if (!failure)
      out.push(
        div()
          .p(8)
          .text_color(t.muted)
          .child(this.input.value().trim() ? "Nothing matches." : "None."),
      );
    return out;
  }

  render(/** @type {any} */ cx) {
    const t = tokens();
    if (this.wanted) {
      const home = all("manage.section").find((s) =>
        s.rows().some((/** @type {Row} */ r) => r.id === this.id),
      );
      if (home) {
        this.list = home.id;
        this.wanted = false;
      }
    }
    const rows = this.rows();
    const chosen = this.chosen(rows);
    // stays with the object when a load adds a row above it
    if (!this.id) this.id = chosen;
    const detail = this.detail();
    detail?.show(chosen);
    return (
      h_flex()
        .id("manage")
        .size_full()
        .items_start()
        .bg(t.popover)
        .font_family(UI_FONT)
        .text_size(12)
        .text_color(t.foreground)
        .track_focus(this.handle)
        .on_size_change(() => {
          if (this.mounted) return;
          this.mounted = true;
          this.takeKeyboard();
        })
        // Herdr drags a window by a press it gets; one off a field would leave the keyboard nowhere.
        .on_mouse_down("left", (_e, cx) => {
          this.takeKeyboard();
          cx.stop_propagation();
        })
        .on_key_down((e, cx) => {
          if (e.key === "escape") {
            if (detail?.escape()) this.takeKeyboard();
            else this.close();
          } else if (detail?.typing()) return;
          else if (e.key === "down") this.move(1);
          else if (e.key === "up") this.move(-1);
          else return;
          cx.stop_propagation();
          cx.notify();
        })
        .child(
          v_flex()
            .w(280)
            .h_full()
            .flex_none()
            .p(10)
            .gap(8)
            .border_r(1)
            .border_color(t.border)
            .child(this.lists(t))
            .child(
              h_flex()
                .id("manage-search")
                .h(30)
                .px(8)
                .items_center()
                .rounded(6)
                .border(1)
                .border_color(t.border)
                .bg(t.surface)
                .child(Input.new(this.input).w_full()),
            )
            .child(
              v_flex()
                .id("manage-rows")
                .flex_1()
                .min_h(0)
                .overflow_y_scrollbar()
                .children(this.body(t, rows, chosen)),
            ),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .h_full()
            .child(
              h_flex()
                .px(16)
                .pt(10)
                .justify_between()
                .items_center()
                .child(div().text_size(11).text_color(t.muted).child("Manage bakers"))
                .child(button("manage-close", "Close", () => this.close(), { h: 24, size: 11 })),
            )
            .child(
              v_flex()
                .id("manage-detail")
                .flex_1()
                .min_h(0)
                .p(16)
                .overflow_y_scrollbar()
                .when(Boolean(detail && chosen), (el) => el.child(detail.render(cx))),
            ),
        )
    );
  }
}
