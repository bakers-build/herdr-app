// thread/view/bar (route thread.bar): the bar above a thread's terminal in the modal: which thread
// it is, that Esc goes to the agent, and Close, the way out. Close ends only the overlay; the
// thread goes on. Ending it is on its row, so nobody ends one meaning to close it.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { button } from "../../ui/components/button.js";
import { tokens, UI_FONT } from "../../ui/theme.js";
import { runnerName } from "../presenter/list.js";
import { threadOf } from "../store.js";

export default class ThreadBar {
  render() {
    const t = tokens();
    const thread = threadOf(props().thread);
    const where = thread
      ? [runnerName(thread), thread.run?.runtime].filter(Boolean).join(" · ")
      : null;
    const muted = (/** @type {string} */ text) =>
      div().text_size(11).text_color(t.muted).child(text);
    return h_flex()
      .id("thread-bar")
      .size_full()
      .min_w(0)
      .px(12)
      .gap(10)
      .items_center()
      .font_family(UI_FONT)
      .text_size(12)
      .text_color(t.foreground)
      .bg(t.chrome)
      .border_b(1)
      .border_color(t.border)
      .child(
        div()
          .min_w(0)
          .truncate()
          .font_semibold()
          .child(thread?.title ?? "Thread"),
      )
      .when(Boolean(where), (el) =>
        el.child(
          muted(where ?? "")
            .min_w(0)
            .truncate(),
        ),
      )
      .child(div().flex_1())
      .child(muted("Esc goes to the agent").flex_none())
      .child(button("thread-close", "Close", () => closeOverlay(props().overlay), { h: 24 }));
  }
}
