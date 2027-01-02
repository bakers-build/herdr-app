// ui/theme: how a view looks: the shown theme's colors, the text styles, spacing, radii, row
// heights and icons. Components write these names and never a number or a color of their own
// (docs/design-tokens.md); the values are in tokens.js, which design/ gives.
//   tokens()  Herdr's colors by name: surface, foreground, muted, blocked, ...
//   own()     colors Herdr has no name for: state_review with state_ink, a tint with its ink
//   type      a text style, applied whole: div().map(type.meta)
import { theme } from "herdr";
import { ownColors, radius, row, space, type as styles } from "./tokens.js";

export { radius, row, space };

/** @typedef {import("gpui-kit").Color} Color */
/** @typedef {keyof typeof styles} StyleName */
/** @typedef {keyof typeof ownColors.light} OwnName */

export const icons = {
  down: "mods/bakers/ui/icons/chevron-down.svg",
  right: "mods/bakers/ui/icons/chevron-right.svg",
  close: "mods/bakers/ui/icons/close.svg",
  arrow: "mods/bakers/ui/icons/arrow-right.svg",
  external: "mods/bakers/ui/icons/external.svg",
  folders: "mods/bakers/ui/icons/folders.svg",
  pin: "mods/bakers/ui/icons/pin.svg",
  pinned: "mods/bakers/ui/icons/pin-filled.svg",
  plus: "mods/bakers/ui/icons/plus.svg",
  refresh: "mods/bakers/ui/icons/refresh.svg",
  stub: "mods/bakers/ui/icons/stub.svg",
  bakers: "mods/bakers/ui/icons/bakers.svg", // in its own colors: image(), not svg(); as large as it is drawn
};

/** Herdr's theme colors. herdr.d.ts types them as plain strings, gpui-kit's style methods
 *  take its `#rrggbb` Color; Herdr's theme always holds hex colors, so the cast bridges the two.
 *  @returns {Record<string, Color>} */
export function tokens() {
  return /** @type {Record<string, Color>} */ (theme());
}

/** Family, size, weight and line height of a style. The line height is a multiple of the text
 *  size: Markdown inherits it, and its headings are larger. @param {typeof styles[StyleName]} s */
const applied = (s) => (/** @type {any} */ el) =>
  el
    .font_family(s.family)
    .text_size(s.size)
    .font_weight(s.weight)
    .line_height(s.line / s.size);

/** The text styles, for an element's `map`. */
export const type = /** @type {Record<StyleName, <T>(el: T) => T>} */ (
  Object.fromEntries(Object.entries(styles).map(([name, s]) => [name, applied(s)]))
);

/** What is selected or in front, in its own style but semibold. @template T @param {T} el @returns {T} */
export const strong = (el) => /** @type {any} */ (el).font_weight(styles.item_title.weight);

/** Red, green and blue from 0 to 1, or null for what is no hex color. @param {string} color */
function channels(color) {
  const hex = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(color)?.[1];
  return hex ? [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) : null;
}

/** `color` at half strength over `behind`. Herdr gives each part of an element its opacity, so a pale
 *  button's ground would shine through its text. @param {Color} color @param {Color} behind */
export function half(color, behind) {
  const [a, b] = [channels(color), channels(behind)];
  if (!a || !b) return color;
  const part = (color.length > 7 ? Number.parseInt(color.slice(7), 16) / 255 : 1) / 2;
  const mixed = a.map((c, i) => Math.round((c * part + b[i] * (1 - part)) * 255));
  const hex = mixed.map((c) => c.toString(16).padStart(2, "0")).join("");
  return /** @type {Color} */ (`#${hex}`);
}

/** The weighted sum both measures of brightness use. @param {number[]} rgb */
const sum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Our own colors for the shown theme: light or dark by its background, as Herdr decides it, and
 *  not by the system, so they also fit a theme the person picked.
 *  @returns {Record<OwnName, Color>} */
export function own() {
  const rgb = channels(theme().background);
  const mode = rgb && sum(rgb) > 0.5 ? "light" : "dark";
  return /** @type {Record<OwnName, Color>} */ (ownColors[mode]);
}

/** WCAG's luminance. @param {string} color */
function luminance(color) {
  const rgb = channels(color);
  return rgb && sum(rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)));
}

/** `color` as text on `background`, or `fallback` where it would be hard to read (below 4.5:1).
 *  For our own colors drawn on the theme's surface, which may be a picked theme's.
 *  @param {Color} color @param {Color} background @param {Color} fallback */
export function legible(color, background, fallback) {
  const [a, b] = [luminance(color), luminance(background)];
  if (a === null || b === null) return fallback;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5 ? color : fallback;
}
