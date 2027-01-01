// The page that shows the shots of a ticket, as a pure function of shots.json, and the names
// scripts/shots/take.js and scripts/shots/serve.js share. Plain Node: the runner has no Bun.
import { join } from "node:path";

/**
 * @typedef {{ name: string, title: string, board?: string | null,
 *   cut?: { x: number, y: number, width: number, height: number } | null,
 *   before: string | null, after: string | null, changed: boolean }} ShotScene
 *   board: the picture of the board the view follows; cut: the part of the window that board shows, null
 *   for the whole. before and after are file names; null when the view does not exist on that side. changed: the
 *   two sides do not look the same
 * @typedef {{ ticket: string, before: string, after: string, taken: string, width: number,
 *   height: number, scenes: ShotScene[] }} Manifest
 */

/** What decides how the app looks; shots are outdated once one of these changed after them. */
export const UI_PATHS = [
  "mods",
  "scripts/install.ts",
  "scripts/layout.js",
  "types/herdr-version.json",
];

/** The ticket of a run's branch: feat/herdrapp-63-real-screensh → HERDRAPP-63. */
export function ticketOf(/** @type {string} */ branch) {
  const m = /(?:^|\/)([a-z][a-z0-9]*-\d+)(?:-|$)/i.exec(branch);
  if (!m) throw new Error(`no ticket in branch ${branch}`);
  return m[1].toUpperCase();
}

/** Where a ticket's shots, website and server file are; ignored by Git. */
export function shotsDir(/** @type {string} */ root, /** @type {string} */ ticket) {
  return join(root, "assets-ai", ticket, "shots");
}

/** @type {Record<string, string>} */
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (/** @type {string} */ s) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]);

const STYLE = `
:root { color-scheme: light dark; --bg: #fff; --fg: #1b1b1f; --dim: #62626b; --line: #d9d9e0; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #16161a; --fg: #ececf1; --dim: #a0a0ab; --line: #35353d; }
}
body { margin: 0 auto; max-width: 2000px; padding: 24px; background: var(--bg); color: var(--fg);
  font: 15px/1.5 system-ui, sans-serif; }
h1 { font-size: 22px; margin: 0 0 8px; }
h2 { font-size: 17px; margin: 40px 0 12px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 16px; margin: 0; }
dt, figcaption { color: var(--dim); }
dd { margin: 0; overflow-wrap: anywhere; }
.pair { display: grid; gap: 16px; }
.pair + .pair { margin-top: 16px; }
@media (min-width: 900px) { .pair { grid-template-columns: 1fr 1fr; } }
figure { margin: 0; }
img, .cut { display: block; width: 100%; height: auto; box-sizing: border-box; border: 1px solid var(--line); }
.part img, .part .cut { width: auto; max-width: 100%; }
.mark { margin-left: 6px; padding: 2px 8px; border-radius: 10px; background: #1f5fd0; color: #fff;
  font-size: 12px; vertical-align: 2px; }
details { margin-top: 48px; border-top: 1px solid var(--line); padding-top: 16px; }
summary { cursor: pointer; color: var(--dim); }
.none { border: 1px dashed var(--line); padding: 48px 16px; text-align: center; color: var(--dim); }
`;

/** @param {ShotScene} scene @param {"before" | "after"} side @param {Manifest} m */
function figure(scene, side, m) {
  const file = scene[side];
  const shot = file
    ? `<a href="${esc(file)}"><img src="${esc(file)}" width="${m.width}" height="${m.height}" alt="${esc(scene.title)}, ${side} the change"></a>`
    : `<p class="none">This view does not exist ${side} the change.</p>`;
  return `<figure><figcaption>${side === "before" ? "Before" : "After"}</figcaption>${shot}</figure>`;
}

/** The board beside the same part of the window after the change. @param {ShotScene} s @param {Manifest} m */
function comparison(s, m) {
  if (!s.board) return "";
  const { width, height } = s.cut ?? m;
  const board = `<figure><figcaption>Board</figcaption><a href="${esc(s.board)}"><img src="${esc(s.board)}" width="${width}" height="${height}" alt="${esc(s.title)}, the board"></a></figure>`;
  if (!s.after) return `<div class="pair">${board}</div>`;
  const file = esc(s.after);
  const shot = s.cut
    ? `<svg class="cut" viewBox="${s.cut.x} ${s.cut.y} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(s.title)}, the window"><image href="${file}" width="${m.width}" height="${m.height}"/></svg>`
    : `<img src="${file}" width="${width}" height="${height}" alt="${esc(s.title)}, the window">`;
  const window = `<figure><figcaption>Window</figcaption><a href="${file}">${shot}</a></figure>`;
  return `<div class="pair${s.cut ? " part" : ""}">${board}${window}</div>`;
}

/** What the reviewer has to look at: the word beside a changed view's title. */
function mark(/** @type {ShotScene} */ s) {
  if (!s.changed) return "";
  const word = !s.before ? "New" : !s.after ? "Removed" : "Changed";
  return ` <span class="mark">${word}</span>`;
}

/** The changed views first; the others, which only show that nothing else moved, folded below. */
function views(/** @type {Manifest} */ m) {
  const section = (/** @type {ShotScene} */ s) =>
    `<section><h2>${esc(s.title)}${mark(s)}</h2>${comparison(s, m)}<div class="pair">${figure(s, "before", m)}${figure(s, "after", m)}</div></section>`;
  const changed = m.scenes.filter((s) => s.changed);
  const rest = m.scenes.filter((s) => !s.changed);
  const parts = changed.length > 0 ? changed.map(section) : ["<h2>No view changed.</h2>"];
  if (rest.length > 0) {
    const names = rest.map((s) => esc(s.title)).join(", ");
    parts.push(
      `<details><summary>Unchanged: ${names}</summary>`,
      ...rest.map(section),
      "</details>",
    );
  }
  return parts.join("\n");
}

/** The whole page. No script and nothing from outside: it is served on a public address. */
export function renderSite(/** @type {Manifest} */ m) {
  const taken = m.taken.replace("T", " ").replace(/(\.\d+)?Z$/, " UTC");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(m.ticket)}: screenshots</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${esc(m.ticket)}: before and after</h1>
<dl>
<dt>Before</dt><dd><code>${esc(m.before)}</code></dd>
<dt>After</dt><dd><code>${esc(m.after)}</code></dd>
<dt>Taken</dt><dd>${esc(taken)}</dd>
<dt>Window</dt><dd>${m.width} x ${m.height}, seeded test data. Click a picture for its full size.</dd>
</dl>
${views(m)}
</body>
</html>
`;
}
