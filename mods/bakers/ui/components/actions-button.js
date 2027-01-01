// ui/components/actions-button: the button Actions of the open object and the menu below it, one for
// every kind of object.
import { h_flex } from "gpui-base";
import { svg } from "gpui-kit";
import { setShared, settings, shared } from "herdr";
import { isOpen } from "../../core/overlays.js";
import { icons, radius, row, space, tokens, type } from "../theme.js";
import { openMenu } from "./menu.js";

/** @typedef {import("./menu.js").MenuItem} MenuItem */

/** The menu's width, and how far below the button it opens. */
const WIDTH = 240;
const BELOW = 6;

/** @type {string | null} the menu opened last, by the button or the key, in whichever copy */
let menu = null;

/** Whether the menu is open: the button looks pressed then. */
export const actionsOpen = () => menu !== null && isOpen(menu);

const zoom = () => Number(settings().zoom ?? 1);

/** The button tells where its lower right corner is, as every pointer move reports it: the key is
 *  pressed in another copy of the mod. @param {{ x: number, y: number, width: number, height: number } | undefined} bounds */
function buttonAt(bounds) {
  if (!bounds) return;
  const at = { right: bounds.x + bounds.width, bottom: bounds.y + bounds.height, zoom: zoom() };
  if (JSON.stringify(shared("bakers.actionsAt")) !== JSON.stringify(at))
    setShared("bakers.actionsAt", at);
}

/** Opens the menu below the button, their right edges in line. Before the first pointer move, or the
 *  first at another zoom, its place is not known and Herdr chooses one.
 *  @param {MenuItem[]} items @returns {string | null} the overlay id, or null without items */
export function openActions(items) {
  if (!items.length) return null;
  const last = /** @type {{ right: number, bottom: number, zoom: number } | undefined} */ (
    shared("bakers.actionsAt")
  );
  const at = last?.zoom === zoom() ? { x: last.right - WIDTH, y: last.bottom + BELOW } : null;
  menu = openMenu(items, { at, width: WIDTH, tall: true });
  return menu;
}

/** @param {() => MenuItem[]} items read again when it opens @returns {any} null without items */
export function actionsButton(items) {
  if (!items().length) return null;
  const t = tokens();
  return h_flex()
    .id("actions")
    .flex_none()
    .h(row.item)
    .pl(space.inline_lg)
    .pr(space.inline)
    .gap(space.inline_sm)
    .items_center()
    .rounded(radius.sm)
    .border(1)
    .border_color(t.border)
    .bg(actionsOpen() ? t.selected : t.surface)
    .text_color(t.foreground)
    .map(type.label_strong)
    .cursor_pointer()
    .hover((s) => s.bg(t.selected))
    .on_window_mouse_move((e) => buttonAt(/** @type {any} */ (e.bounds)))
    .on_click(() => void openActions(items()))
    .child("Actions")
    .child(svg(icons.down).size(12));
}
