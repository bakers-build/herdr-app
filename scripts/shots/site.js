// The page that shows the shots of a ticket, as a pure function of shots.json, and the names
// scripts/shots/take.js and scripts/shots/serve.js share. Plain Node: the runner has no Bun.
import { join } from "node:path";

/**
 * @typedef {{ name: string, title: string, before: string | null, after: string | null }} ShotScene
 *   before and after are file names; null when the view does not exist on that side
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
@media (min-width: 900px) { .pair { grid-template-columns: 1fr 1fr; } }
figure { margin: 0; }
img { display: block; width: 100%; height: auto; box-sizing: border-box; border: 1px solid var(--line); }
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

/** The whole page. No script and nothing from outside: it is served on a public address. */
export function renderSite(/** @type {Manifest} */ m) {
  const taken = m.taken.replace("T", " ").replace(/(\.\d+)?Z$/, " UTC");
  const scenes = m.scenes.map(
    (s) =>
      `<section><h2>${esc(s.title)}</h2><div class="pair">${figure(s, "before", m)}${figure(s, "after", m)}</div></section>`,
  );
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
${scenes.join("\n")}
</body>
</html>
`;
}
