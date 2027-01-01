// shell/view/left: the tabs above an open object's own content (blocks project-tabs and ticket-tabs,
// props.kind; core/left.js). Where a kind tells its keys (front.object, keys) the row takes the keyboard
// for it: what stands below may be a terminal, or hidden.
import { get } from "../../core/registry.js";
import { front } from "../../core/front.js";
import { chooseLeft, chosenLeft, leftTabs } from "../../core/left.js";
import { follow } from "../../core/signal.js";
import { tabStrip } from "../../ui/components/tab-strip.js";
import { keyboardHolder, keyboardTaker } from "../../ui/keyboard.js";
import { props } from "herdr";

export default class LeftTabs {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  takeKeyboard = keyboardTaker("detail");

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    const kind = props()?.kind;
    const takeBack = keyboardHolder(`${kind}-tabs`, this.handle, () => front() === kind);
    follow(cx, () => {
      this.take();
      takeBack();
    });
    this.take();
  }

  take() {
    const kind = props()?.kind;
    if (front() === kind && get("front.object", kind)?.keys) this.takeKeyboard(this.handle);
  }

  render() {
    const kind = props()?.kind;
    const def = get("front.object", kind);
    const id = def?.id() ?? null;
    const chosen = id === null ? null : chosenLeft(kind, id)?.id;
    const tabs = (id === null ? [] : leftTabs(kind, id)).map((tab) => ({
      id: tab.id,
      label: tab.label(id),
      on: tab.id === chosen,
      choose: () => chooseLeft(kind, tab.id),
    }));
    return tabStrip(`${kind}-tabs`, "left-tab", tabs)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (id === null || !def.keys?.(id, e.keystroke, cx)) return;
        cx.stop_propagation();
      });
  }
}
