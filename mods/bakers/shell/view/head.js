// shell/view/head: the header over the middle and the panel (block detail-head): what the open object is,
// as its kind tells it (front.object, head and actions; core/side.js), with its Actions menu.
import { perform } from "../../core/actions.js";
import { isDetail } from "../../core/front.js";
import { headOf, menuOf } from "../../core/side.js";
import { follow, poll } from "../../core/signal.js";
import { actionsButton, actionsOpen } from "../../ui/components/actions-button.js";
import { canOpen, openUrl } from "../../ui/open-url.js";
import { headBar } from "../components/head.js";

/** What the header shows; null with Herdr's terminals in front. */
const shown = () => (isDetail() ? headOf() : null);

/** @param {any[]} action */
const does = (action) => (/** @type {unknown} */ _e, /** @type {any} */ cx) =>
  void perform(action, cx);

export default class Head {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx);
    // a run's terminal comes and goes, and so does the menu
    poll(cx, () => [shown(), isDetail() ? menuOf().length : 0, actionsOpen()]);
  }

  render() {
    const head = shown();
    return headBar(head, {
      actions: head && actionsButton(menuOf),
      onParent: does(head?.parent?.action ?? []),
      onState: head?.stateAction ? does(head.stateAction) : null,
      links: (head?.links ?? [])
        .filter((l) => canOpen(l.url))
        .map(({ label, url }) => ({ label, open: () => openUrl(url) })),
    });
  }
}
