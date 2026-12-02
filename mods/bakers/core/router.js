// core/router: finds the view a route names and opens a route as an overlay. Each module's
// register.js registers its routes as { view, open? }; `open` holds the route's fixed
// openOverlay fields (kind, width, height, modal, frame, key, keep).
import { openOverlay } from "herdr";
import { get } from "./registry.js";

/**
 * The view class a route names, or null when the route is not registered.
 * @param {string} route
 * @returns {any}
 */
export function viewOf(route) {
  return get("route", route)?.view ?? null;
}

/**
 * Opens a route as an overlay of this mod. `params` join the view's props; `extra` holds the
 * fields computed per call (at, a measured width) and wins over the route's `open`.
 * @param {string} route @param {Record<string, unknown>} [params] @param {Record<string, unknown>} [extra]
 * @returns {any} the overlay id, or null when the route is not registered
 */
export function openRoute(route, params = {}, extra = {}) {
  const def = get("route", route);
  if (!def) return null;
  return openOverlay({ mod: "bakers", props: { view: route, ...params }, ...def.open, ...extra });
}

/**
 * Opens a layout overlay (a floating window of blocks): every block whose `content` is
 * `{ route, params? }` becomes a block of this mod drawing that route; other blocks (a terminal)
 * stay as they are. `extra` holds the overlay's own fields (kind, key, width, height, frame).
 * @param {Record<string, any>} layout @param {Record<string, unknown>} [extra]
 * @returns {any} the overlay id
 */
export function openLayout(layout, extra = {}) {
  /** @param {Record<string, any>} node @returns {Record<string, any>} */
  const block = (node) => {
    const c = node.content;
    /** @type {Record<string, any>} */
    const out =
      typeof c?.route === "string"
        ? { ...node, content: { mod: "bakers", props: { view: c.route, ...c.params } } }
        : { ...node };
    if (Array.isArray(node.children)) out.children = node.children.map(block);
    return out;
  };
  return openOverlay({ layout: block(layout), ...extra });
}
