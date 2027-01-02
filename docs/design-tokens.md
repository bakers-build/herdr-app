# Design tokens

herdr-app looks like bakers on the web because both read the same file, the Designbook's token file. We
keep an unchanged copy of it and one file that says what Herdr takes from it.

| File | What it is | Edit it? |
|---|---|---|
| `design/design-tokens.yml` | the copy, byte for byte the file at the commit in `source.json` | never; replace it whole |
| `design/source.json` | where the copy is from: repository, path, commit, Git blob | with the copy |
| `design/herdr.yml` | the mapping: which token goes where, and every value that is ours | yes |
| `mods/bakers/themes/bakers-light.json`, `bakers-dark.json` | Herdr's two themes | never; generated |
| `mods/bakers/ui/tokens.js` | text styles, spacing, radii, heights and our own colors for the components | never; generated |

`bun run tokens` writes the generated files, and they are committed. `bun run check` fails when they are out
of date or the copy's bytes do not match `source.json`; no checkout of bakers-build is needed for either.

## Change a value in Herdr

1. Edit `design/herdr.yml`. A value is a token's path in the copy, a value of our own (`"#7A5B00"`, a number of
   px), or `{ light, dark }` with one of either per mode.

   | To change | Section |
   |---|---|
   | a color of Herdr's own interface (background, text, borders, state colors) | `themes` |
   | the terminal's 16 colors | `ansi` |
   | a text style's size or line height; its family comes from the token, and its weight, unless `weight` gives our own | `type` |
   | paddings, margins, gaps | `space` |
   | corners | `radius` |
   | heights of rows, bars and controls inside a view (not of Herdr's layout blocks, see below) | `row` |
   | a color Herdr has no name for (state pills, ticket types) | `own` |

2. Write the generated files and read what changed:

   ```sh
   bun run tokens
   git diff mods/bakers/themes mods/bakers/ui/tokens.js
   ```

3. Tests hold the agreed values, so that none changes unnoticed. Bring them along:

   - a text style's size, or anything in `space`, `radius` or `row`: the expected value in `tests/tokens/generate.test.ts`;
   - what every route draws: `bun test tests/golden.test.ts tests/golden-views.test.ts --update-snapshots`, then read the
     diff of both snapshots. It may hold the changed value only;
   - single values a view or a style is tested for, where one of these fails: `tests/ui/theme.test.ts`,
     `tests/shell/status.test.ts`, `tests/shell/tabs.test.ts`.
4. Run `bun run check`, commit, then take the [shots](screenshots.md): `npm run shots`.

The blocks Herdr's layout gives a fixed height are plain numbers beside their layout: the tab bar (40), the side tabs (36)
and the run's header (32) in `scripts/layout.js`, the run's header again in `mods/bakers/ticket/terminal.js`, the terminal
overlay's bar (40) in `mods/bakers/core/router.js`. When you change `row.bar` or `row.bar_sm`, change these too.

A name that is new in the mapping is there for the components at once: `space.<name>`, `radius.<name>`, `row.<name>`,
`type.<name>` and `own().<name>` from `ui/theme.js`.

## Update the copy

When the Designbook changed and Herdr should follow:

1. Fetch the file at one commit of bakers-build (`gh` signed in with access to it) and replace the copy:

   ```sh
   COMMIT=<full commit>
   FILE=web/themes/custom/bb_theme/designbook/design-system/design-tokens.yml
   gh api -H "Accept: application/vnd.github.raw" \
     "repos/bakers-build/bakers-build/contents/$FILE?ref=$COMMIT" > design/design-tokens.yml
   git hash-object --no-filters design/design-tokens.yml
   ```

2. Put the commit and the printed hash into `design/source.json` as `commit` and `blob`.
3. Write the files, read the diff, and check:

   ```sh
   bun run tokens
   git diff mods/bakers/themes mods/bakers/ui/tokens.js
   bun run check
   ```

   A token that is gone or renamed stops the first command and is named; point the mapping at its successor.
4. Commit, then take the [shots](screenshots.md) and open every picture.

Never correct a value in the copy: Herdr's deviation belongs into the mapping, or into the Designbook itself.

## When the contrast test fails

`tests/tokens/contrast.test.ts` names each pair of text and background below 4.5:1 with its ratio, for
example `blocked on selected: 3.65`. Herdr writes its text colors on every surface, also where the web does not,
so a value that is right on the web can fail here. Give that name a value of ours in `herdr.yml`: the same hue, darker in
light mode or lighter in dark mode, then `bun run tokens`. Do not lower the bound or remove the pair.

## Names in the components

A component takes everything from `ui/theme.js` and writes no color, text size, weight, line height, padding, gap or
radius itself; `tests/ui/fixed-values.test.ts` lists what does. Widths, icon sizes and 1 px lines stay numbers.
A view draws nothing, so it never imports the theme ([architecture.md](architecture.md), *Adding a component*).

```js
div().map(type.meta).text_color(tokens().muted) // a text style; a color of the shown theme
h_flex().h(row.bar).px(space.stack).gap(space.inline)
div().map(type.body).map(strong) // what is selected or in front
```

- Choose a text style by its role, not its size: `page_title` for the open ticket or project, `section_title` for dialogs,
  `item_title` for a card, `body` to read, `label` on controls and fields, `data` for identifiers, `meta` for
  what stands beside, `badge` in pills, `eyebrow` for upper-case headings.
- `tokens()` has the colors of the theme that is shown, whichever that is. `own()` has ours, for the mode that theme
  has; a tint always goes with its ink. One of them drawn as text on the theme's surface goes through
  `legible(color, background, fallback)`, since a person may have picked any theme.

## Replace a font

The fonts are in `mods/bakers/fonts/`; Herdr loads every `.ttf` there, so nobody installs one. Take **static** files, one per
weight: Herdr 0.1.21 draws every weight of a variable font alike. The names inside the file must be the family the
token names, and the weights those the text styles use (400, 500, 600, 700).

1. Replace the files and the license beside them, unmodified.
2. Update `mods/bakers/fonts/README.md`: source, commit and each file's SHA-256 (`sha256sum mods/bakers/fonts/*.ttf`). A test
   compares them.
3. `bun run check`, commit, shots.

The terminal keeps the font of the person's Herdr settings; the mod never sets it.

## Which theme wins

1. A theme picked in Herdr (or with `herdr-app do app.theme --name moss`). Herdr keeps it with the layout, also after an update of
   the mod. It takes the half it fits: a dark theme shows in dark mode, and the other mode keeps its own.
2. The `theme` in the person's `settings.json`. The installer leaves any theme named there alone.
   It also leaves a file alone that it cannot read or write, and says so; name the pair there yourself:
   `"theme": { "light": "bakers-light", "dark": "bakers-dark" }`.
3. The bakers themes: the installer copies them to `themes/` each time and names them in `settings.json` only
   when no theme is named there.

Light or dark is the system's mode, unless `settings.json` sets `appearance` to `light` or `dark`. The views stay readable with every
theme, as their colors are the shown theme's.
