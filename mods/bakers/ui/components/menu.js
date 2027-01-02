// ui/components/menu: the popup menu everything opens (the "..." menus, the view menu, the state
// menu, Type and Recipe). Items carry actions (core/actions.js). Up, Down, Enter and Esc
// as in Herdr's menu mod (v0.1.15 defaults/mods/menu).
import { div, svg } from "gpui-kit";
import { h_flex, Input, Scrollbar, ScrollHandle, v_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { perform } from "../../core/actions.js";
import { pressedPast } from "../../core/overlays.js";
import { openRoute } from "../../core/router.js";
import { claimLater } from "../keyboard.js";
import { icons, own, radius, row, space, strong, tokens, type } from "../theme.js";
import { chip } from "./chip.js";

/** @typedef {import("../../core/actions.js").MenuItem} MenuItem */

/**
 * @param {MenuItem[]} items
 * @param {{ footer?: string, footerApi?: boolean, width?: number, tall?: boolean,
 *   at?: { x: number, y: number } | null }} [o] tall: rows of 30 px with lines between the groups
 */
export function openMenu(items, o = {}) {
  return openRoute(
    "menu",
    {
      items,
      ...(o.footer ? { footer: o.footer, footerApi: o.footerApi } : {}),
      ...(o.width ? { width: o.width } : {}),
      ...(o.tall ? { tall: true } : {}),
    },
    { ...(o.at ? { at: o.at } : {}), ...(o.width ? { width: o.width } : {}) },
  );
}

/** A row's label with the reason it is off below it. @param {any} t @param {any} it */
function label(t, it) {
  const name = h_flex()
    .gap(space.inline_xs)
    .items_center()
    .when(Boolean(it.danger) && !it.disabled, (el) => el.text_color(own().danger))
    .child(it.label)
    .when(Boolean(it.api), (el) => el.child(chip()));
  if (!it.reason) return name;
  return v_flex()
    .min_w(0)
    .child(name)
    .child(div().map(type.meta).text_color(t.muted).child(it.reason));
}

/** The × at the end of a row; the row below it does not hear the press.
 *  @param {any} t @param {{ key: string, remove: { label: string, run: (cx: any) => void } }} it */
const removal = (t, { key, remove }) =>
  h_flex()
    .id(`remove-${key}`)
    .flex_none()
    .size(row.control_sm)
    .items_center()
    .justify_center()
    .rounded(radius.xs)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip("Remove filter")
    .accessibility_label(remove.label)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      remove.run(cx);
      cx.notify();
    })
    .child(svg(icons.close).size(12).text_color(t.muted));

/** A list's row: what it names, its value cut where its place ends, and its ×. @param {any} t @param {any} it */
const spacedRow = (t, it) => (/** @type {any} */ el) =>
  el
    .h(row.control)
    .py(0)
    .pr(it.remove ? space.hair : space.inline)
    .items_center()
    .when(Boolean(it.quiet), (/** @type {any} */ e) => e.text_color(t.muted))
    .when(Boolean(it.value), (/** @type {any} */ e) =>
      e.child(
        div()
          .id(`value-${it.key}`)
          .flex_1()
          .min_w(0)
          .truncate()
          .text_right()
          .map(type.label_strong)
          .tooltip(it.value)
          .child(it.value),
      ),
    )
    .children(it.remove ? [removal(t, it)] : []);

/** Draws one menu row; shared with the pickers of the slices. @param {any} t @param {any} it @param {boolean} hot @param {(cx: any) => void} choose */
function menuRow(t, it, hot, choose) {
  const line = Boolean(it.separator);
  const el = h_flex()
    .id(`pick-${it.key}`)
    .px(space.inline)
    .py(space.inline_xs)
    .gap(space.inline)
    .rounded(radius.xs)
    .justify_between()
    .when(Boolean(it.tall), (el) => el.min_h(row.menu).items_center())
    .when(line && !it.tall && !it.spaced, (el) => el.border_t(1).border_color(t.border))
    .when(Boolean(it.sub), (el) => el.pl(space.group))
    .when(Boolean(it.heading), (el) => el.pt(space.inline).pb(space.hair).map(type.meta))
    .when(hot, (el) => el.bg(t.selected))
    .when(Boolean(it.current), strong)
    .when(Boolean(it.disabled) && !it.current, (el) => el.text_color(t.muted))
    .when(!it.disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          choose(cx);
          cx.notify(); // the choice may keep the popup open and show other rows
        }),
    )
    .child(label(t, it))
    .when(Boolean(it.hint), (el) =>
      el.child(div().map(type.body).text_color(t.muted).child(it.hint)),
    )
    .when(Boolean(it.keys), (el) =>
      el.child(div().flex_none().map(type.data_plain).text_color(t.muted).child(it.keys)),
    );
  if (it.spaced) el.map(spacedRow(t, it));
  if (!line || !(it.tall || it.spaced)) return el;
  // one child of the scroll area with its line, or reveal() would count wrong
  return v_flex()
    .child(
      div()
        .h(1)
        .flex_none()
        .my(it.spaced ? space.hair : space.inline_xs)
        .bg(t.border),
    )
    .child(el);
}

/** The search field above a popup's rows. @param {import("gpui-base").InputState} input */
export function searchBox(input) {
  const t = tokens();
  return div()
    .id("picker-search")
    .h(row.control)
    .px(space.inline)
    .mb(space.inline_xs)
    .flex()
    .items_center()
    .rounded(radius.sm)
    .border(1)
    .border_color(t.accent)
    .bg(t.surface)
    .child(Input.new(input).w_full());
}

/** The way back to the rows before these, above what else stands over them.
 *  @param {string} id @param {string} label @param {(cx: any) => void} onBack @param {any[]} below */
export function menuBack(id, label, onBack, below) {
  const t = tokens();
  const back = h_flex()
    .id(id)
    .px(space.inline)
    .py(space.inline_xs)
    .gap(space.inline_xs)
    .items_center()
    .rounded(radius.xs)
    .cursor_pointer()
    .text_color(t.muted)
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onBack(cx))
    .child("‹")
    .child(label);
  return div().child(back).children(below);
}

/** The rows' height before they scroll: about twelve rows. */
const ROWS_MAX_H = 320;

/** A popup frame with keyboard choice over `rows`; the slices' pickers use it too. */
export class PopupList {
  /** @type {any} */ handle = null;
  /** @type {import("gpui-base").ScrollHandle} the rows' scroll position; init makes it */
  scroll = /** @type {any} */ (null);
  /** True while the rows are higher than their area: some are hidden. */
  overflows = false;
  /** The popup's width; a picker with long rows takes more. */
  width = 220;
  /** Rows of 28 px that do not touch, which may have a value (`value`) and an × (`remove`). */
  spaced = false;
  /** @type {string | undefined} its own id: a save that closes it may run in another copy's call */
  overlay = undefined;
  /** The keyboard-selected row among the choosable ones. */
  at = 0;
  /** True while a text field of the popup has the keyboard: Enter belongs to it. */
  typing = false;
  /** True after the first layout, which takes the keyboard; a later resize leaves it. */
  mounted = false;
  /** True once the popup closed; the late claim then takes nothing. */
  closed = false;
  /** True after a press inside: the person placed the keyboard, and the late claim leaves it.
   *  The press propagates, so the row under it still gets its click. */
  pressed = false;

  /** @param {unknown} _props @param {any} cx */
  init(_props, cx) {
    this.overlay = props()?.overlay;
    this.scroll = ScrollHandle.new();
    this.overflows = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.at = 0;
    this.typing = false;
    this.mounted = false;
    this.closed = false;
    this.pressed = false;
    claimLater(cx, () => this.takeKeyboard());
  }

  close() {
    this.closed = true;
    closeOverlay(/** @type {string} */ (this.overlay));
  }

  /** Gives focusTarget() the keyboard, unless the popup closed or a press inside placed it. */
  takeKeyboard() {
    if (this.closed || this.pressed) return;
    this.focusTarget()?.focus();
  }

  /** What takes the keyboard: the popup itself, or a picker's text field.
   *  @returns {{ focus(): void }} */
  focusTarget() {
    return this.handle;
  }

  /** init's focus comes before the first frame and can land on nothing, so the first layout takes
   *  the keyboard again, and so does the late claim (ui/keyboard.js): after a Herdr start or after
   *  R both early claims can miss. Esc reaches the popup only on the focus path. */
  laidOut() {
    if (this.mounted) return;
    this.mounted = true;
    this.takeKeyboard();
  }

  /** @returns {any[]} rows with key, label and choose(cx) */
  items() {
    return [];
  }

  /** Keeps the keys on a row when rows went. @param {number} n how many can be chosen */
  keepWithin(n) {
    if (this.at >= n) this.at = Math.max(0, n - 1);
  }

  /** After the rows' layout: makes or takes back the room for the bar. @param {any} cx */
  measure(cx) {
    const overflows = this.scroll.content_size().height > this.scroll.viewport_size().height;
    if (overflows === this.overflows) return;
    this.overflows = overflows;
    cx.notify();
  }

  /** Scrolls the keyboard-selected row into view; the scroll area counts headings too. */
  reveal() {
    const items = this.items();
    const row = items.filter((i) => !i.disabled)[this.at];
    if (row) this.scroll.scroll_to_item(items.indexOf(row));
  }

  /** A picker's own keys, tried before the list's; true when it took the key.
   *  @param {any} _e @returns {boolean} */
  onKey(_e) {
    return false;
  }

  /** @returns {any} drawn above the rows */
  top() {
    return null;
  }

  /** @returns {any} drawn below the rows */
  bottom() {
    return null;
  }

  render() {
    const t = tokens();
    const items = this.spaced ? this.items().map((i) => ({ ...i, spaced: true })) : this.items();
    const choosable = items.filter((i) => !i.disabled);
    const top = this.top();
    const bottom = this.bottom();
    return v_flex()
      .id("picker")
      .w(this.width)
      .p(space.inline_xs)
      .bg(t.popover)
      .rounded(radius.sm) // as its frame, which a square ground would cover at the corners
      .map(type.body)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_size_change(() => this.laidOut())
      .on_mouse_down("left", () => {
        this.pressed = true;
      })
      .on_mouse_down_out(() => pressedPast(this.overlay)) // Herdr closes the popup
      .on_key_down((e, cx) => {
        const n = choosable.length;
        if (this.onKey(e)) {
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (e.key === "escape") this.close();
        else if (e.key === "down" && n) this.at = (this.at + 1) % n;
        else if (e.key === "up" && n) this.at = (this.at + n - 1) % n;
        else if (e.key === "enter" && n && !this.typing) {
          // first: the choice can close the popup, and a list may have been wheeled away
          this.reveal();
          choosable[this.at].choose(cx);
        } else return;
        if (e.key === "down" || e.key === "up") this.reveal();
        cx.stop_propagation();
        cx.notify();
      })
      .when(Boolean(top), (el) => el.child(top))
      .child(
        // a long list (a workspace's labels) scrolls instead of running off the window; not with
        // overflow_y_scrollbar, whose wrapper gives max_h's area nothing to scroll (Herdr 0.1.21)
        div()
          .relative()
          .child(
            v_flex()
              .id("rows")
              .max_h(ROWS_MAX_H)
              .overflow_y_scroll()
              .track_scroll(this.scroll)
              .on_size_change((_size, cx) => this.measure(cx))
              // room for the scrollbar right of the rows, so it covers no hint
              .when(this.spaced, (el) => el.gap(space.hair))
              .when(this.overflows, (el) => el.pr(space.stack))
              .children(
                items.map((it) => menuRow(t, it, choosable[this.at] === it, (cx) => it.choose(cx))),
              ),
          )
          // always drawn while rows are hidden: it shows that the list goes on
          .child(Scrollbar.vertical("rows").mode("always").absolute().inset_0()),
      )
      .when(Boolean(bottom), (el) => el.child(bottom));
  }
}

/** What the border of a popup takes from its width, left and right together. The boards draw a menu inside
 *  its border, the filter and the pickers below theirs. */
export const FRAME = 2;

/** The view "menu": props.items with actions, an optional footer note with the API chip, and
 *  props.width for rows longer than usual. */
export default class Menu extends PopupList {
  /** @param {unknown} p @param {any} cx */
  init(p, cx) {
    super.init(p, cx);
    this.width = (props()?.width ?? 220) - FRAME;
  }

  items() {
    const p = props() ?? {};
    return (p.items ?? []).map((/** @type {any} */ it, /** @type {number} */ i) => ({
      ...it,
      tall: p.tall,
      disabled: Boolean(it.disabled || it.reason),
      key: it.key ?? String(i),
      choose: (/** @type {any} */ cx) => {
        this.close();
        // The menu is gone once an item is chosen; the action reports its own outcome.
        void perform(it.action, cx);
      },
    }));
  }

  bottom() {
    const t = tokens();
    const p = props() ?? {};
    if (!p.footer) return null;
    return h_flex()
      .flex_wrap()
      .gap(space.inline_xs)
      .items_center()
      .mt(space.hair)
      .px(space.inline)
      .pt(space.inline_xs)
      .pb(space.inline_xs)
      .border_t(1)
      .border_color(t.border)
      .map(type.meta)
      .text_color(t.muted)
      .child(p.footer)
      .when(Boolean(p.footerApi), (el) => el.child(chip()));
  }
}
