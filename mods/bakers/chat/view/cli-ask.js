// chat/view/cli-ask: the chat's answer card for a run in the herdr CLI (the chat shows its log): what its
// agent asks at a dialog (a question tool, an approval), read from the pane's screen, answered by
// pressing the option's number (then Enter while the same dialog stays) or by typed text. The same
// delivery as the Ask mod's agent cards: it checks first that the same dialog is still on the screen.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { shared, exec } from "herdr";
import { read, probe, keys, sendText, screenMsg } from "../../core/terminal.js";
import { parseScreen, midPath } from "../../ask/model.js";
import { cliOf } from "../../ticket/presenter/bakery.js";
import { bakery } from "../../ticket/store.js";
import { KEY_CHAT_LOG } from "../state.js";

/** @param {unknown} s */
const one = (s) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** @typedef {import("../../ask/model.js").Screen & { addr: string, msg: string }} Ask */

export class CliAsk {
  /** @param {import("gpui-kit").Context | null | undefined} cx */
  constructor(cx) {
    /** @type {Ask | null} */
    this.ask = null; // { addr, msg, question, options, context }
    /** @type {null | "sending" | { error: string }} */
    this.state = null; // null | "sending" | { error }
    this.typing = false;
    this.input = InputState.new({ placeholder: "Type a different answer, Enter to send" });
    this.input.on("submit", (_e, cx) => {
      const v = this.input.value().trim();
      if (v && this.ask) this.send(cx, null, v);
    });
    cx?.timer?.every?.(1500, (cx2) => this.tick(cx2));
  }

  // The chat's log is a live herdr CLI run whose agent waits at a dialog: its address, else null.
  target() {
    const lt = /** @type {import("../model.js").LogTarget | null | undefined} */ (
      shared(KEY_CHAT_LOG)
    );
    if (!lt?.live) return null;
    const r = bakery.findRow(/** @type {string} */ (lt.identifier));
    const a = r ? cliOf(r) : null;
    return a?.status === "blocked" ? `cli:${a.pane}` : null;
  }

  /** @param {import("gpui-kit").Context} cx */
  tick(cx) {
    const addr = this.target();
    if (!addr) {
      if (this.ask && this.state !== "sending") {
        this.ask = null;
        this.state = null;
        cx.notify();
      }
      return;
    }
    if (this.reading || this.state === "sending") return;
    this.reading = true;
    cx.spawn(async (cx2) => {
      try {
        const text = await read(addr);
        const msg = screenMsg(text);
        if (!this.ask || this.ask.msg !== msg || this.ask.addr !== addr) {
          this.ask = { addr, msg, ...parseScreen(text) };
          this.state = null;
          this.typing = false;
        }
      } catch {
        /* the next tick reads again */
      } finally {
        this.reading = false;
        cx2.notify();
      }
    });
  }

  /**
   * @param {import("gpui-kit").Context} cx
   * @param {import("../../ask/model.js").Option | null} option
   * @param {string | null} [text]
   */
  send(cx, option, text) {
    const ask = this.ask;
    if (!ask) return;
    this.state = "sending";
    cx.spawn(async (cx2) => {
      const sleep = (/** @type {number} */ ms) =>
        /** @type {Promise<void>} */ (new Promise((res) => cx2.timer.after(ms, () => res())));
      const same = (/** @type {{ state: string | null, msg: string } | null} */ g) =>
        g && g.state === "blocked" && g.msg === ask.msg;
      try {
        if (!same(await probe(ask.addr)))
          throw new Error("The dialog changed. Look at the terminal.");
        let r = option
          ? await keys(ask.addr, String(option.n))
          : await sendText(ask.addr, /** @type {string} */ (text));
        if (r.code !== 0) throw new Error(one(r.stderr) || "Could not send the answer");
        if (option) {
          await sleep(1200);
          if (same(await probe(ask.addr))) {
            r = await keys(ask.addr, "enter");
            if (r.code !== 0) throw new Error(one(r.stderr) || "Could not press Enter");
          }
        }
        this.ask = null;
        this.state = null;
        this.typing = false;
        this.input.set_value("");
      } catch (/** @type {any} */ e) {
        this.state = { error: String(e?.message ?? e) };
      }
      cx2.notify();
    });
  }

  // The card, as the chat's "The agent asks", or null when nothing is asked.
  /** @param {import("../../ui/theme.js").Theme} t */
  view(t) {
    const ask = this.ask;
    if (!ask || !this.target()) return null;
    const busy = this.state === "sending";
    const st = /** @type {{ error?: string } | null} */ (this.state);
    const err = st?.error ?? null;
    const btn = (
      /** @type {string} */ id,
      /** @type {string} */ label,
      /** @type {(cx: import("gpui-kit").Context) => unknown} */ fn,
      primary = false,
    ) =>
      div()
        .id(id)
        .h(28)
        .px(10)
        .flex()
        .items_center()
        .rounded(8)
        .flex_none()
        .text_size(12.5)
        .border(1)
        .border_color(primary ? t.accent : t.border)
        .bg(primary ? t.accent : t.chrome)
        .text_color(primary ? t.background : t.muted)
        .cursor_pointer()
        .hover((s) => s.text_color(primary ? t.background : t.foreground))
        .on_click((_e, cx) => fn(cx))
        .child(label);
    const option = (/** @type {import("../../ask/model.js").Option} */ o) =>
      h_flex()
        .id(`cli-opt-${o.n}`)
        .w_full()
        .min_h(34)
        .px(10)
        .py(7)
        .gap(10)
        .items_start()
        .rounded(8)
        .border(1)
        .border_color(ask.cursor === o.n ? t.accent : t.border)
        .bg(t.background)
        .when(!busy, (el) =>
          el
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.send(cx, o)),
        )
        .child(
          div()
            .size(20)
            .flex_none()
            .rounded(5)
            .flex()
            .items_center()
            .justify_center()
            .text_size(11)
            .font_semibold()
            .bg(t.raised)
            .text_color(t.muted)
            .child(String(o.n)),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(2)
            .pt(1)
            .child(div().w_full().text_size(13).text_color(t.foreground).child(midPath(o.label)))
            .when(Boolean(o.detail), (el) =>
              el.child(div().w_full().text_size(11.5).text_color(t.dim).child(o.detail)),
            ),
        );
    // As the Asks cards: an approval leads with what the agent wants to do, not "Do you want to proceed?".
    const generic = /^do you want to proceed\??$/i.test(one(ask.question));
    const headline =
      generic && ask.context
        ? ask.context
        : ask.question || (ask.options.length ? "Pick an answer" : "It waits in the terminal");
    return v_flex()
      .id("cli-ask")
      .w_full()
      .max_w(800)
      .p(14)
      .gap(10)
      .rounded(16)
      .bg(t.raised)
      .border(1)
      .border_color(err ? t.blocked : t.border)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            div()
              .flex_1()
              .text_size(12)
              .font_semibold()
              .text_color(t.muted)
              .child(busy ? "Sending…" : "The agent asks"),
          )
          .child(div().text_size(11.5).text_color(t.dim).child("herdr CLI")),
      )
      .when(Boolean(ask.context) && headline !== ask.context, (el) =>
        el.child(div().w_full().truncate().text_size(12).text_color(t.muted).child(ask.context)),
      )
      .child(div().w_full().text_size(14).text_color(t.foreground).child(midPath(headline)))
      .when(ask.options.length > 0, (el) =>
        el.child(v_flex().w_full().gap(6).children(ask.options.map(option))),
      )
      .when(this.typing, (el) =>
        el.child(
          Input.new(this.input)
            .w_full()
            .h(34)
            .px(10)
            .rounded(8)
            .border(1)
            .border_color(t.accent)
            .bg(t.background)
            .text_size(13)
            .text_color(t.foreground),
        ),
      )
      .when(Boolean(err), (el) =>
        el.child(
          div()
            .text_size(12)
            .text_color(t.blocked)
            .child(/** @type {string} */ (err)),
        ),
      )
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .when(!busy, (el) =>
            el.child(
              btn("cli-type", this.typing ? "Cancel" : "Other answer", (cx) => {
                this.typing = !this.typing;
                if (this.typing) this.input.focus();
                cx.notify();
              }),
            ),
          )
          .child(div().flex_1())
          .child(
            btn("cli-show", "Show in herdr", () =>
              exec("herdr", ["agent", "focus", ask.addr.slice(4)]).catch(() => null),
            ),
          ),
      );
  }
}
