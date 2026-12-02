// resources/register: what the resources module contributes to the registry: the Resources window, its key
// command (⌘⇧R) and the poll that keeps the list and its badge current.
import { shared } from "herdr";
import { define } from "../core/registry.js";
import { chatOn } from "../shell/store.js";
import { KEY_ON, pollResources, toggleResources } from "./state.js";
import { ResourcesView } from "./view/panel.js";

export function register() {
  // toggleResources passes at, width and height and replaces the window itself.
  define("route", "resources.panel", {
    view: ResourcesView,
    open: { kind: "window", frame: "none" },
  });
  // Only with the chat view on and a helper that has the command (otherwise the key does nothing).
  define("bakery.command", "resources", {
    run: () => (chatOn() && shared(KEY_ON) === true ? toggleResources() : null),
  });
  // The Resources badge: asked at most every few seconds over all copies (state.js RES_MS).
  define("bakery.task", "resources.poll", {
    every: 3000,
    now: true,
    run: (/** @type {import("gpui-kit").Context} */ cx) =>
      cx.spawn((/** @type {import("gpui-kit").AsyncContext} */ cx) => pollResources(cx)),
  });
}
