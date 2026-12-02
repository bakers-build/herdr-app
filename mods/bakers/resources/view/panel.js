// resources/view/panel: the Resources window (the route resources.panel, resources/state.js toggleResources): the
// shown agent's list in groups, a row's actions, Esc and Close.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, shared, setShared, closeOverlay } from "herdr";
import { currentAgent } from "../../shell/state.js";
import { chatOn } from "../../shell/store.js";
import { flockIcon, tokens } from "../../ui/theme.js";
import { SPIN_MS } from "../../ui/motion.js";
import {
  KEY_COLLAPSED,
  KEY_FRAME,
  KEY_OPEN,
  seenKey,
  removedKey,
  term,
  toggleGroup,
  openItem,
  removeItem,
  jumpTo,
  dataFor,
  pollResources,
  needsRefit,
  placeNow,
  openPanel,
  panelOpen,
} from "../state.js";
import {
  ACT_ICONS,
  iconOf,
  newest,
  visible,
  isNew,
  layoutGroups,
  ago,
  emptyText,
  loadingText,
} from "../presenter/groups.js";

/** @typedef {import("../presenter/groups.js").Item} Item */
/** @typedef {import("../presenter/groups.js").LaidGroup} LaidGroup */
/** @typedef {import("../presenter/groups.js").Loading} Loading */
/** @typedef {import("../presenter/groups.js").ResData} ResData */
/** @typedef {import("../state.js").Frame} Frame */
/** @typedef {import("../state.js").Note} Note */

export class ResourcesView {
  /** @param {unknown} _props @param {import("gpui-kit").Context | null | undefined} cx */
  init(_props, cx) {
    /** @type {import("gpui-kit").FocusHandle | null} */
    this.h = cx?.focus_handle?.() ?? null;
    /** @type {string | null} */
    this.address = currentAgent()?.address ?? null;
    // Opened again to fit (refit()): the dots and the keyboard as they were, no full read.
    const p = props() ?? {};
    // The "new" dots: newer than what was seen when the window opened.
    this.seenAtOpen = p.refit
      ? (p.seenAtOpen ?? null)
      : this.address
        ? (shared(seenKey(term(this.address))) ?? null)
        : null;
    this.inside = false; // the pointer is on the window
    /** @type {Note | null} */
    this.note = null; // why the last click did not open
    /** @type {string | null} */
    this.hover = null; // the row the pointer is on: its actions show
    /** @type {Set<string>} */
    this.expanded = new Set(p.refit && Array.isArray(p.expanded) ? p.expanded : []); // groups shown past ROW_LIMIT
    cx?.spawn?.((cx) => (p.refit ? pollResources(cx) : pollResources(cx, true, true)));
    cx?.timer?.every?.(1000, (cx) => this.tick(cx));
    // A window does not take the keyboard when it opens: focus it, after the first frame, so Esc reaches it.
    if (!p.refit || p.focus) cx?.timer?.after?.(16, () => this.h?.focus?.());
  }

  /** @param {import("gpui-kit").Context} cx */
  tick(cx) {
    if (!chatOn()) return this.closeSelf(); // the chat view went off: Resources goes with it
    const a = currentAgent()?.address ?? null;
    // Another agent: its list from memory at once, then a full read (a doc it named may be there now; a delta from
    // its cursor would not say so when its log did not change).
    if (a !== this.address) {
      this.address = a;
      this.seenAtOpen = a ? (shared(seenKey(term(a))) ?? null) : null;
      this.note = null;
      this.expanded = new Set();
      cx?.notify?.();
      if (a) cx?.spawn?.((cx) => pollResources(cx, true, true));
    }
    cx?.spawn?.((cx) => pollResources(cx));
    this.markSeen();
    this.refit();
  }

  // The window's size changed (the list does not change it: one height): open it again at its new size (no way to
  // resize an open window). At most once a tick.
  refit() {
    if (!panelOpen()) return;
    const p = placeNow([...this.expanded]);
    if (
      !needsRefit(
        /** @type {Frame | undefined} */ (shared(KEY_FRAME)),
        p,
        this.inside || this.hover !== null,
      )
    )
      return;
    openPanel(
      p,
      {
        refit: true,
        focus: Boolean(this.h?.is_focused?.()),
        seenAtOpen: this.seenAtOpen,
        expanded: [...this.expanded],
      },
      props()?.overlay ?? shared(KEY_OPEN),
    );
  }

  // Shown is seen: the badge goes.
  markSeen() {
    const d = dataFor(this.address);
    if (!d) return;
    const k = seenKey(term(this.address)),
      n = newest(d.items);
    if (/** @type {number} */ (shared(k) ?? 0) < n) setShared(k, n);
  }

  closeSelf() {
    const id = props()?.overlay ?? shared(KEY_OPEN);
    if (shared(KEY_OPEN)) setShared(KEY_OPEN, null);
    if (id) closeOverlay(id);
  }

  // Only this window's own id is cleared: a refit opens the new one before this one closes.
  /** @param {import("gpui-kit").Context} _cx */
  close(_cx) {
    const id = props()?.overlay;
    if (id && shared(KEY_OPEN) === id) setShared(KEY_OPEN, null);
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    /** @param {unknown} _e @param {import("gpui-kit").Context | undefined} cx */
    const stop = (_e, cx) => cx?.stop_propagation?.();
    const address = this.address,
      tk = term(address);
    const d = dataFor(address);
    const removed = address ? shared(removedKey(tk)) : [];
    const items = d ? visible(d.items, removed) : [];
    const hidden = d ? d.items.length - items.length : 0;
    const now = Date.now();
    /** @param {string} id @param {string} name @param {string} tip @param {(e: any, cx: import("gpui-kit").Context) => unknown} action */
    const iconBtn = (id, name, tip, action) =>
      div()
        .id(id)
        .size(24)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(tip)
        .on_mouse_down("left", stop)
        .on_click((e, cx) => {
          cx?.stop_propagation?.();
          action(e, cx);
        })
        .child(svg(flockIcon(name)).size(13));

    const header = h_flex()
      .id("res-head")
      .h(46)
      .flex_none()
      .px(14)
      .gap(8)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .child(div().text_size(13).font_weight(600).text_color(t.foreground).child("Resources"))
      .child(
        div()
          .id("res-scope")
          .h(22)
          .px(8)
          .flex()
          .items_center()
          .rounded(11)
          .bg(t.selected)
          .text_size(11.5)
          .text_color(t.muted)
          .child("This agent"),
      )
      .child(div().flex_1())
      // The count (owner 11-25: here, not in a footer, so the list has the room).
      .child(
        div()
          .id("res-count")
          .flex_none()
          .text_size(11.5)
          .text_color(t.muted)
          .child(
            `${items.length} item${items.length === 1 ? "" : "s"}${hidden ? ` · ${hidden} removed` : ""}`,
          ),
      )
      .child(iconBtn("res-close", "close", "Close (Esc)", () => this.closeSelf()));

    /** @param {Item} it */
    const row = (it) => {
      const gone = it.kind === "doc" && it.exists !== true;
      const fresh = isNew(it, this.seenAtOpen);
      const sub = gone ? `${it.detail} · File not found` : it.detail;
      return h_flex()
        .id(`res-${it.id}`)
        .relative()
        .px(10)
        .py(7)
        .mx(4)
        .gap(10)
        .items_start()
        .rounded(8)
        .hover((s) => s.bg(t.hover))
        .on_hover((inside, cx) => {
          const was = this.hover;
          this.hover = inside ? it.id : this.hover === it.id ? null : this.hover;
          if (was !== this.hover) cx?.notify?.();
        })
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          // Started here: a web address opens with the click's cx, before the first await.
          const pending = openItem(it, address, cx);
          cx?.spawn?.(async (acx) => {
            const p = await pending;
            this.note = p.why
              ? { id: it.id, text: p.why }
              : p.copy
                ? { id: it.id, text: "Copied.", ok: true }
                : null;
            acx?.notify?.();
          });
        })
        .when(fresh, (el) =>
          el.child(
            div().id(`res-new-${it.id}`).absolute().left(1).top(16).size(6).rounded(3).bg(t.accent),
          ),
        )
        .child(
          div()
            .size(22)
            .flex_none()
            .mt(1)
            .rounded(6)
            .bg(t.raised)
            .flex()
            .items_center()
            .justify_center()
            .when(gone, (el) => el.opacity(0.5))
            .child(
              svg(flockIcon(iconOf(it)))
                .size(12)
                .text_color(t.muted),
            ),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(1)
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_size(13)
                    .font_weight(550)
                    .text_color(gone ? t.dim : t.foreground)
                    .when(gone, (el) => el.line_through())
                    .child(it.title || it.target),
                )
                .child(
                  div().flex_none().text_size(11).text_color(t.dim).child(ago(it.last_ts, now)),
                ),
            )
            .child(
              div()
                .truncate()
                .text_size(11.5)
                .text_color(t.muted)
                .when(it.kind === "doc" || it.kind === "cmd", (el) => el.font_family("mono"))
                .child(sub || it.target),
            )
            .when(this.note?.id === it.id, (el) =>
              el.child(
                div()
                  .text_size(11.5)
                  .text_color(/** @type {Note} */ (this.note).ok ? t.muted : t.blocked)
                  .child(/** @type {Note} */ (this.note).text),
              ),
            ),
        )
        .when(this.hover === it.id, (el) =>
          el.child(
            h_flex()
              .id(`res-acts-${it.id}`)
              .gap(2)
              .flex_none()
              // Only with the chat view on (an experiment, Bakery settings).
              .when(Boolean(chatOn()), (a) =>
                a.child(
                  iconBtn(`res-jump-${it.id}`, ACT_ICONS.jump, "Show in chat", () =>
                    jumpTo(it, tk),
                  ),
                ),
              )
              // A command's click copies it already.
              .when(it.kind !== "cmd", (a) =>
                a.child(
                  iconBtn(`res-copy-${it.id}`, ACT_ICONS.copy, "Copy", (_e, cx) =>
                    cx?.write_to_clipboard?.(it.target),
                  ),
                ),
              )
              .child(
                iconBtn(`res-remove-${it.id}`, ACT_ICONS.remove, "Remove from list", (_e, cx) => {
                  removeItem(it, tk);
                  cx?.notify?.();
                }),
              ),
          ),
        );
    };

    // A group's title folds it (a click anywhere on it); a long one draws ROW_LIMIT rows, then "Show N more".
    /** @param {LaidGroup} g */
    const title = (g) =>
      h_flex()
        .id(`res-group-head-${g.id}`)
        .px(10)
        .mx(4)
        .pt(8)
        .pb(3)
        .gap(4)
        .items_center()
        .rounded(6)
        .hover((s) => s.text_color(t.foreground))
        .text_color(t.muted)
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          cx?.stop_propagation?.();
          toggleGroup(g.id);
          cx?.notify?.();
        })
        .child(
          svg(flockIcon(g.collapsed ? "chevron-right" : "chevron-down"))
            .id(`res-chev-${g.id}`)
            .size(12)
            .flex_none(),
        )
        .child(div().flex_1().text_size(11).font_weight(600).child(g.label))
        .child(div().text_size(11).font_weight(600).child(String(g.items.length)));
    /** @param {LaidGroup} g */
    const more = (g) =>
      div()
        .id(`res-more-${g.id}`)
        .px(10)
        .mx(4)
        .py(6)
        .rounded(8)
        .text_size(12)
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          cx?.stop_propagation?.();
          this.expanded.add(g.id);
          cx?.notify?.();
        })
        .child(`Show ${g.rest} more`);
    const body = items.length
      ? v_flex()
          .id("res-list")
          .flex_1()
          .min_h(0)
          .py(4)
          .overflow_y_scrollbar()
          .children(
            layoutGroups(items, shared(KEY_COLLAPSED), [...this.expanded]).map((g) =>
              v_flex()
                .id(`res-group-${g.id}`)
                .child(title(g))
                .children(g.shown.map(row))
                .when(g.rest > 0, (el) => el.child(more(g))),
            ),
          )
          // Older parts still coming: a quiet line at the end (drawn only then: a hidden spinner still costs frames).
          .when(Boolean(d?.loading), (el) =>
            el.child(
              h_flex()
                .id("res-loading")
                .px(14)
                .py(8)
                .gap(6)
                .items_center()
                .text_size(11.5)
                .text_color(t.muted)
                .child(svg(flockIcon("spinner")).size(11).flex_none().spin(SPIN_MS))
                .child(loadingText(/** @type {Loading} */ (/** @type {ResData} */ (d).loading))),
            ),
          )
      : v_flex()
          .id("res-empty")
          .flex_1()
          .px(24)
          .py(28)
          .gap(6)
          .items_center()
          .justify_center()
          .when(Boolean(address) && (d === null || Boolean(d?.loading)), (el) =>
            el.child(svg(flockIcon("spinner")).size(14).text_color(t.muted).spin(SPIN_MS)),
          )
          .child(
            div()
              .text_size(13)
              .font_weight(600)
              .text_color(t.foreground)
              .child(emptyText(address, d?.error, d)[0]),
          )
          .child(
            div()
              .text_size(12)
              .text_color(t.muted)
              .text_center()
              .child(emptyText(address, d?.error, d)[1]),
          );

    const root = v_flex()
      .id("res-root")
      .size_full()
      .bg(t.background)
      .border(1)
      .border_color(t.border)
      .shadow_lg()
      .when(props()?.drawer !== true, (el) => el.rounded(14))
      .on_hover((inside) => {
        this.inside = Boolean(inside);
      })
      // A press it does not stop drags the window: every press is stopped, so it stays where the chat made room.
      .on_mouse_down("left", (_e, cx) => {
        cx?.stop_propagation?.();
        this.h?.focus?.();
      })
      .on_key_down((e, cx) => {
        if (e?.key === "escape") {
          cx?.stop_propagation?.();
          this.closeSelf();
        }
      });
    if (this.h) root.track_focus(this.h);
    return root.child(header).child(body);
  }
}
