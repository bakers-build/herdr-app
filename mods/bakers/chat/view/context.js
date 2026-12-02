// chat/view/context: the route chat.context.
// The "context" view: a dialog over the chat, as Tern's, with Claude Code's own /context for the
// agent's session: how much of the window is in use, what before auto-compaction is left, a bar
// split by category and the categories with tokens and share.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, setShared } from "herdr";
import { tokens } from "../../ui/theme.js";
import { contextReport, cwdOf } from "../repository.js";
import { modelName } from "../model.js";

/** @type {Record<string, import("gpui-kit").Color | null>} */
const COLORS = {
  "System prompt": "#0a84ff",
  "System tools": "#ffd60a",
  "System tools (deferred)": "#8a7a2a",
  "MCP tools": "#30d158",
  "MCP tools (deferred)": "#24693a",
  "MCP server instructions": "#64d2ff",
  "Custom agents": "#bf5af2",
  "Memory files": "#e5e5ea",
  Skills: "#34c759",
  Messages: "#ff9f0a",
  "Autocompact buffer": "#ffd60a",
  "Free space": null,
};
/** @param {string} name @param {import("../../ui/theme.js").Theme} t */
const colorOf = (name, t) => (COLORS[name] === undefined ? t.muted : COLORS[name]);

/** What contextReport gives (chat/repository.js): the numbers, or only an `error` line.
 *  @typedef {{ error?: string, model: string | null, used: number, window: number, usedText: string,
 *    windowText: string, pct: number, categories: { name: string, tokens: number, tokensText: string, pct: number }[] }} Report */
/** @typedef {Report["categories"][number]} Category */

export class ContextView {
  /** @param {unknown} _props @param {import("gpui-kit").Context} cx */
  init(_props, cx) {
    this.path = props()?.path ?? null;
    /** @type {Report | null} */
    this.rep = null;
    cx.spawn(async (cx) => {
      try {
        const cwd = await cwdOf(this.path);
        this.rep = /** @type {Report} */ (
          (await contextReport(this.path, cwd)) ?? {
            error: "This agent's session was not found.",
          }
        );
        if (this.rep && !this.rep.error)
          setShared(`bakers.ctx.window.${this.path}`, this.rep.window);
      } catch (/** @type {any} */ e) {
        this.rep = /** @type {Report} */ ({ error: String(e?.message ?? e) });
      }
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    const r = this.rep;
    const close = () => closeOverlay(props()?.overlay);
    const head = h_flex()
      .h(44)
      .px(16)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .child(
        div()
          .text_size(13.5)
          .font_semibold()
          .text_color(t.foreground)
          .child(`Context · ${r && !r.error ? modelName(r.model) : "…"}`),
      );
    if (!r || r.error)
      return v_flex()
        .size_full()
        .bg(t.raised)
        .child(head)
        .child(
          div()
            .p(16)
            .text_size(13)
            .text_color(t.muted)
            .child(r?.error ?? "Asking Claude Code for this session's /context…"),
        );
    const buffer = r.categories.find((c) => /autocompact/i.test(c.name));
    const free = r.categories.find((c) => /free space/i.test(c.name));
    const used = r.categories.filter((c) => !/autocompact|free space/i.test(c.name));
    const left = free ? free.tokensText : "";
    /** @param {Category} c */
    const seg = (c) =>
      div()
        .h(8)
        .w(`${Math.max(0.6, c.pct)}%`)
        .bg(/** @type {import("gpui-kit").Color} */ (colorOf(c.name, t)));
    const bar = h_flex()
      .w_full()
      .h(8)
      .rounded(4)
      .bg(t.chrome)
      .overflow_hidden()
      .children(used.filter((c) => c.tokens > 0).map(seg))
      .child(div().flex_1())
      .when(Boolean(buffer), (el) =>
        el.child(
          div()
            .h(8)
            .w(`${/** @type {Category} */ (buffer).pct}%`)
            .bg(/** @type {import("gpui-kit").Color} */ (COLORS["Autocompact buffer"]))
            .border_l(2)
            .border_color(t.background),
        ),
      );
    /** @param {Category} c */
    const row = (c) =>
      h_flex()
        .h(26)
        .px(8)
        .gap(8)
        .items_center()
        .rounded(6)
        .hover((x) => x.bg(t.hover))
        .child(
          div()
            .size(9)
            .rounded(2)
            .flex_none()
            .when(colorOf(c.name, t) != null, (el) =>
              el.bg(/** @type {import("gpui-kit").Color} */ (colorOf(c.name, t))),
            )
            .when(colorOf(c.name, t) == null, (el) => el.border(1).border_color(t.muted)),
        )
        .child(div().flex_1().text_size(12.5).text_color(t.foreground).child(c.name))
        .child(div().text_size(12).text_color(t.muted).child(`${c.tokensText} · ${c.pct}%`));
    return v_flex()
      .size_full()
      .bg(t.raised)
      .child(head)
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .p(16)
          .gap(12)
          .child(
            h_flex()
              .items_end()
              .gap(8)
              .child(
                div()
                  .text_size(24)
                  .font_semibold()
                  .text_color(t.foreground)
                  .child(r.usedText.toUpperCase()),
              )
              .child(
                div()
                  .pb(3)
                  .text_size(12.5)
                  .text_color(t.muted)
                  .child(`of ${r.windowText.toUpperCase()} tokens · ${r.pct}%`),
              )
              .child(div().flex_1())
              .when(Boolean(left), (el) =>
                el.child(
                  div()
                    .pb(3)
                    .text_size(12)
                    .text_color(t.muted)
                    .child(`${left} left before auto-compaction`),
                ),
              ),
          )
          .child(bar)
          .child(v_flex().gap(1).children(r.categories.map(row)))
          .child(
            div()
              .text_size(11)
              .text_color(t.dim)
              .child(
                "From Claude Code's /context for this session, read on a forked copy: nothing was sent to the model or written.",
              ),
          ),
      )
      .child(
        h_flex()
          .h(44)
          .px(16)
          .items_center()
          .justify_end()
          .border_t(1)
          .border_color(t.border)
          .child(
            div()
              .id("ctx-close")
              .px(12)
              .h(28)
              .flex()
              .items_center()
              .rounded(8)
              .border(1)
              .border_color(t.border)
              .text_size(12.5)
              .text_color(t.foreground)
              .hover((x) => x.bg(t.hover))
              .on_click(close)
              .child("Close"),
          ),
      );
  }
}
