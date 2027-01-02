// ticket/view/refresh (route ticket.refresh, the block bakers-refresh beside Herdr's footer): how long ago
// everything was read, and a click reads it again.
import { classify } from "../../core/errors.js";
import { keysOf } from "../../core/herdr.js";
import { follow, poll } from "../../core/signal.js";
import { refreshButton } from "../components/refresh.js";
import { refreshLine } from "../presenter/refresh.js";
import { getStore, loadError } from "../store.js";
import { reading, refreshAll } from "./commands.js";

const look = () =>
  refreshLine({
    updated: getStore().updated,
    failure: classify(loadError()),
    reading: reading(),
    keys: keysOf("refresh"),
    now: Date.now(),
  });

export default class Refresh {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx);
    poll(cx, look); // nothing signals that time passes
  }

  render() {
    return refreshButton({ ...look(), onClick: refreshAll });
  }
}
