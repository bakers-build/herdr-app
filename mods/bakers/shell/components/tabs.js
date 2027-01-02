// shell/components/tabs: the parts of the tab bar, copied from Herdr's `tabs` mod (view/tabs.js says from
// where and what differs): a tab of an open object, a tab of Herdr's, the buttons, and the bar around them.
// The window button icons are Herdr's own, mods/tabs/win-*.svg, shipped with every install.
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { radius, row, space, strong, tokens, type } from "../../ui/theme.js";

/** @typedef {import("gpui-kit").Context} Context */
/** @typedef {(size: any, cx: Context) => void} OnResize */
/** @typedef {(e: any, cx: Context) => void} Press */

/** The press is this part's alone: one that reached the bar would drag the window.
 *  @param {unknown} _e @param {Context} cx */
const stop = (_e, cx) => cx.stop_propagation();

/** What both kinds of tab look like. @param {string} id @param {{ active: boolean, onResize?: OnResize | null }} o */
function frame(id, { active, onResize }) {
  const t = tokens();
  return h_flex()
    .id(id)
    .h(row.item)
    .gap(space.inline_xs)
    .flex_none()
    .items_center()
    .rounded(radius.sm)
    .map(type.label)
    .when(Boolean(onResize), (el) => el.on_size_change(/** @type {OnResize} */ (onResize)))
    .border(1)
    .border_color(active ? t.foreground : t.border)
    .bg(t.surface)
    .text_color(active ? t.foreground : t.muted)
    .when(active, (el) => el.map(strong))
    .hover((s) => s.bg(t.hover));
}

/**
 * The tab of an open object, with its ×.
 * @param {{ kind: string, id: string, label: string, front: boolean, preview: boolean,
 *   onResize?: OnResize | null, onOpen: () => void, onClose: (cx: Context) => void }} o
 */
export function objectTab(o) {
  const t = tokens();
  return frame(`object-${o.kind}-${o.id}`, { active: o.front, onResize: o.onResize })
    .pl(space.inline)
    .pr(space.inline_xs)
    .when(o.preview, (el) => el.italic().border_dashed()) // not every font has an italic
    .on_mouse_down("left", stop)
    .on_click(() => o.onOpen())
    .tooltip(o.label) // a long one is cut
    .child(div().max_w(200).truncate().child(o.label))
    .child(
      div()
        .id(`object-${o.kind}-${o.id}-close`)
        .size(18)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(radius.xs)
        .text_color(t.muted)
        .hover((s) => s.bg(t.selected).text_color(t.foreground))
        .tooltip("Close this tab; what runs goes on")
        .accessibility_label(`Close the tab ${o.label}`)
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          cx.stop_propagation(); // the tab's own click would show it
          o.onClose(cx);
        })
        .child("×"),
    );
}

/** The mark of what runs in a tab, or the dot a module gave it in its place.
 *  @param {string} id @param {string | null | undefined} status @param {string | null | undefined} dot */
function marks(id, status, dot) {
  const t = tokens();
  const round = () => div().size(6).rounded_full();
  const spinner = () =>
    svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
  return [
    ...(status === "working" ? [spinner()] : []),
    ...(dot ? [round().id(`dot-${id}`).flex_none().bg(t[dot])] : []),
    ...(!dot && (status === "blocked" || status === "done") ? [round().bg(t[status])] : []),
  ];
}

/**
 * A tab of Herdr's.
 * @param {{ id: string, label: string, active: boolean, status?: string | null, dot?: string | null,
 *   program?: { icon?: string | null, tint?: boolean } | null, onResize?: OnResize | null,
 *   onPress: (e: any) => void, onRelease: () => void, onMenu: () => void }} o
 *   dot: a theme color's name
 */
export function terminalTab(o) {
  const icon = o.program?.icon;
  return frame(`tab-${o.id}`, o)
    .px(space.inline)
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      o.onPress(e);
    })
    .on_mouse_up("left", () => o.onRelease())
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      o.onMenu();
    })
    .children(
      icon
        ? [o.program?.tint ? svg(icon).size(14).text_color(tokens().muted) : image(icon).size(14)]
        : [],
    )
    .child(div().max_w(220).truncate().child(o.label))
    .children(marks(o.id, o.status, o.dot));
}

/** The button of a panel; bordered as a tab is, or only filled while its panel shows.
 *  @param {{ id: string, label: string, on: boolean, bordered: boolean, onClick: () => void }} o */
export function panelButton({ id, label, on, bordered, onClick }) {
  const t = tokens();
  return h_flex()
    .id(`panel-${id}`)
    .h(row.item)
    .px(space.inline)
    .flex_none()
    .items_center()
    .rounded(radius.sm)
    .map(type.label)
    .when(bordered, (el) =>
      el
        .border(1)
        .border_color(on ? t.foreground : t.border)
        .bg(t.surface),
    )
    .when(!bordered && on, (el) => el.bg(t.selected))
    .text_color(on ? t.foreground : t.muted)
    .when(on, (el) => el.map(strong))
    .hover((s) => s.bg(t.hover))
    .on_mouse_down("left", stop)
    .on_click(() => onClick())
    .child(label);
}

/** A square button with a sign or a picture. @param {string} id @param {any} label @param {Press} onClick */
export function barButton(id, label, onClick) {
  const t = tokens();
  return div()
    .id(id)
    .size(row.item)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(radius.sm)
    .map(type.body)
    .text_color(t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .on_mouse_down("left", stop)
    .on_click(onClick)
    .child(label);
}

/** The window's own buttons, where its platform draws none. @param {{ platform: string, maximized?: boolean,
 *  run: (command: "window.minimize" | "window.maximize" | "window.close") => void }} o */
export function windowButtons({ platform, maximized, run }) {
  const windows = platform === "windows";
  const picture = (/** @type {string} */ name) => svg(`mods/tabs/${name}.svg`).size(16);
  return [
    barButton("minimize", windows ? picture("win-min") : "−", () => run("window.minimize")),
    barButton("maximize", windows ? picture(maximized ? "win-restore" : "win-max") : "□", () =>
      run("window.maximize"),
    ),
    barButton(
      "close-window",
      windows ? picture("win-close") : svg("mods/pane/close.svg").size(13),
      () => run("window.close"),
    ),
  ];
}

/**
 * The bar: the tabs, which scroll, and the buttons at its right end.
 * @param {{ lights: number | null, scroll: import("gpui-base").ScrollHandle, tabs: any[], buttons: any[],
 *   onResize: OnResize, onRelease: () => void, onWheel: (e: any) => void }} o
 *   lights: how far macOS' window lights reach into it; null without them
 */
export function tabBar({ lights, scroll, tabs, buttons, onResize, onRelease, onWheel }) {
  const t = tokens();
  return h_flex()
    .size_full()
    .h(row.bar)
    .min_w(0)
    .px(space.inline)
    .pl(Math.max(space.inline, lights ?? 0))
    .gap(space.inline)
    .items_center()
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .on_mouse_up("left", () => onRelease())
    .on_scroll_wheel((e) => onWheel(e))
    .child(
      h_flex()
        .id("tab-scroll")
        .flex_1()
        .min_w(0)
        .h_full()
        .items_center()
        .gap(space.inline)
        .overflow_x_scrollbar()
        .track_scroll(scroll)
        .on_size_change(onResize)
        .children(tabs),
    )
    .children(buttons);
}
