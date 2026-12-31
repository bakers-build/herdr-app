# Design tokens from the Designbook, with a Herdr mapping (HERDRAPP-70)

## Why

herdr-app shall look like bakers web, and a change of that look shall be one edit, not one per view. Today the
colors are whichever Herdr theme is active, and sizes, paddings and radii are numbers in 35 files.

Not a goal: a new arrangement of the views, the `cozy` density, the terminal's font, changes in bakers-build.
It would have failed if a person's own theme were lost, or if text became harder to read than today.

## What was proven first

In the pinned Herdr 0.1.21 (Linux, container of `tests/shots`), with a probe mod, and in Herdr's source at `v0.1.21`:

| Question | Answer |
|---|---|
| Are TTF files in our mod's `fonts/` loaded? | Yes. Herdr reads `mods/*/fonts/` at start and on a look change; `fonts()` lists all three families on a machine without them |
| Weights? | **Not from variable fonts**: 400 to 700 were drawn alike. Static files per weight work |
| Themes? | `$HERDR_APP_HOME/themes/<name>.json`: background, foreground, selection, cursor, 16 `ansi`, `colors` by name |
| Light and dark? | `theme` takes `{ "light", "dark" }` and follows the window's appearance (`src/window.rs` applies the look again when it changes); `appearance` in `settings.json` forces one |
| Does a picked theme survive? | A pick is kept in `layouts/.state/<layout>.json` and wins over `settings.json`, also after a restart with `settings.json` rewritten. **A `theme` newly set in the layout file deletes the pick** |

Not proven: the switch of the system's mode while Herdr is open. A virtual display has no such mode; the
tests force `appearance`, a person checks the switch.

## The parts

```
design/design-tokens.yml     the unchanged copy
design/source.json           { repository, path, commit, blob }: where the copy is from
design/herdr.yml             the mapping: everything that is ours
scripts/tokens/resolve.ts    YAML and references → plain values per mode
scripts/tokens/generate.ts   writes, or with --check compares, the three files below
mods/bakers/themes/bakers-light.json, bakers-dark.json
mods/bakers/ui/tokens.js     type, space, radius, row and our own colors
mods/bakers/fonts/           six TTF files and their licenses
```

- `blob` is Git's hash of the file, so `--check` proves offline that the copy is the one of that commit.
- YAML is read with `Bun.YAML`: no new dependency. Only the paths the mapping names are resolved, so browser-only
  tokens (`calc(…)`, `var(…)`) never reach the output; naming one is an error.
- `bun run tokens` writes, `bun run tokens:check` is part of `bun run check`.
- Everything the mod needs lies under `mods/bakers`, so the release ZIP carries it without a change to its file list.

## Themes

Both modes map the same names. A value in the mapping is a token of the copy, or a hex color of our own where the
copy's does not reach 4.5:1 as text or does not exist.

| Herdr | Token | Own value |
|---|---|---|
| `background`, `surface`, `popover` | `surface` | |
| `canvas` / `chrome` | `canvas` / `app` | |
| `raised`, `hover` / `selected`, `selection` | `surface-2` / `surface-3` | |
| `border` / `input` | `border` / `control-border` | |
| `foreground`, `cursor`, terminal text | `text` | |
| `muted`, `dim`, `idle`, `unknown` | `text-light` | |
| `accent`, `ring` | `link`, `focus-ring` | |
| `solid`, `solid_foreground`, `accent_foreground` | `primary`, `on-primary` | |
| `blocked` | `state-attention-mark` | light `#7A5B00` |
| `working` | `run-running` | light `#126B30` |
| `done` | `state-lease` | light `#8A4A1C` |

The three own values are the web's hue, darker: Herdr writes these colors as text on `chrome` and on a selected row,
where the web's reach 3.65, 2.28 and 3.06 to 1. The own ones reach at least 4.69 on every surface.

Terminal colors 0 to 15, at least 5.34 (light) and 4.95 (dark) on the background:

- light `#2B2116 #A93522 #4F6B1F #7A5B00 #2F5F8F #8A3F6B #1F6B66 #63584A #6E6252 #B53A28 #56731F #7F5F00 #2A66A0 #96457A #1F706B #17120B`
- dark `#9A876C #EC7561 #BFE07A #F3CE3A #8FB8DE #F4AFC0 #8CCFC4 #E3D6C1 #A8977E #F08C7A #CFE69A #F8DE7A #A9CBEA #F8C6D2 #A6DDD4 #FBF5EA`

**Where the theme is set.** The installer copies both files to `themes/` and adds
`"theme": { "light": "bakers-light", "dark": "bakers-dark" }` to `settings.json` only when that file names no
theme. It never sets a theme in the layout. So a theme named in `settings.json` and one picked in Herdr both win, for good,
and Herdr's other layouts without a look of their own show the bakers theme too. A `settings.json` that cannot be read as JSON is left alone and named.

**Our own colors.** `ui/tokens.js` holds, per mode, what Herdr has no name for: the five state tints with their inks,
`state-review`, `state-done`, `state-ink` and the three ticket types. `own()` in `ui/theme.js` gives those of the mode the *shown* theme
has, by its background, so they also fit a picked theme. A tint comes with its ink. A color drawn as text on the theme's own
surface goes through `legible(color, background, fallback)`, which returns the theme's `foreground` below 4.5:1.

They are used where a view says the thing already: the state pill (`review`, `done`, `working` get their fill and
ink; every other state stays outlined). Runner "online" becomes the tone `working`, which is the web's green for it. Nothing else changes color role;
the other tints and the ticket types are there for the views that will need them.

## Text

| Style | px | Line | Font, weight | For |
|---|---|---|---|---|
| `page_title` | 18 | 24 | Bricolage Grotesque 700 | title of the open ticket and project |
| `section_title` | 15 | 20 | Spline Sans 700 | dialog titles |
| `item_title` | 13 | 18 | 600 | title of a thread, of a card |
| `body` | 13 | 18 | 400 | a view's default text |
| `body_strong` | 13 | 18 | 500 | emphasis in it |
| `label` | 12 | 16 | 400 | buttons, tabs, field labels |
| `data` | 12 | 16 | Spline Sans Mono 500 | identifiers |
| `meta` | 11 | 14 | 400 | ages, counts, hints, errors at a field |
| `badge`, `eyebrow` | 11 | 14 | 600 | pills and chips, upper-case headings |

- A style is applied whole: `div().map(type.meta)` sets family, size, weight and line height. The line height is a **multiple** in the module
  (18/13), since a view's default is inherited by Markdown, whose headings are larger.
- What is selected or in front stays semibold: `strong(el)`, weight 600.
- gpui has no letter spacing; the web's tracking is left out.

## Spacing, radii, rows

- `space`: `inline_xs` 4, `inline` 8, `stack` 12, `group` 16, `block` 20, `gutter` 24, `section` 32 from the copy; `hair` 2 is ours.
- Values between the steps move to a step: 3 → 2, 5 → 4, 6 → 8 across and 4 down (gap between an icon and its text: 4), 9 and 10 → 8, 14 → 12, 18 → 16, 26 → 24.
- `radius`: `xs` 5, `sm` 7, `md` 10. 3 and 4 → `xs`, 6 → `sm`; dots and pills use `rounded_full()`.
- `row` (mapping, except `control` 28 = the copy's `control-h`): `tag` 20, `control_sm` 24, `item` 26, `bar_sm` 32, `bar` 40, `header` 48.
- Widths of columns, icon sizes and 1 px lines are measures of one view, not of the scale, and stay numbers.

## What keeps it so

- `tests/ui/fixed-values.test.ts` fails on a hex or `rgb` color, a font name, or a digit in the argument of a text size, line height, weight, padding,
  margin, gap or radius anywhere in `mods/bakers` but `ui/tokens.js`; also on a named number (`BAR_W`) and on the options `size`, `px`, `py`, `gap`. `0` is allowed.
- `tests/tokens/contrast.test.ts` computes 4.5:1 for every pair text and background of both generated themes, and for `own()` over Herdr's presets.

## Fonts

Unmodified static files from the fonts' own projects, all under OFL 1.1 without a reserved name: Spline Sans Regular, Medium, SemiBold, Bold
(`SorkinType/SplineSans` `5196436`), Spline Sans Mono Medium (`SorkinType/SplineSansMono` `b167db0`), Bricolage Grotesque Bold
(`ateliertriay/bricolage` `84745e5`), about 500 KB. The web's files are variable WOFF2 and cannot be used.

## Risky changes this names

The installer (writes `themes/` and `settings.json`), the release package (gains fonts and themes), bundled binary font files, `bun run check` (one more step).
