# Design tokens Implementation Plan (HERDRAPP-70)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** herdr-app takes its colors, fonts, text sizes, spacing and radii from a copy of the Designbook, through one mapping.

**Architecture:** `scripts/tokens` resolves `design/design-tokens.yml` with `design/herdr.yml` into two Herdr themes and `mods/bakers/ui/tokens.js`, all committed. The installer brings the themes and names them in `settings.json` when the person named none. The views use names only, and a test keeps it so.

**Tech Stack:** Bun 1.4.4 (`Bun.YAML`), Herdr 0.1.21 themes and mod fonts. No new dependency.

**Spec:** [2026-12-31-design-tokens-design.md](../specs/2026-12-31-design-tokens-design.md)

## Global Constraints

- Source: `bakers-build/bakers-build`, `web/themes/custom/bb_theme/designbook/design-system/design-tokens.yml`, commit `272b3dcd35b77efea7a507e7887cdc0788a5b662`, blob `349faa0c2bbc81bc5f27d0186cfb90366e71f578`. The copy is never edited.
- All values (theme table, terminal colors, text styles, spacing, radii, rows, own colors) are the spec's, verbatim.
- 4.5:1 for every text on its background in both modes. No text below 11 px.
- The installer never writes `theme` into a layout and never changes a `theme` in `settings.json`.
- `ui/` names no module, also not in comments (`tests/architecture.test.ts`): `type_feature`, not `ticket_feature`.
- The terminal's font stays as it is. No text, order or place of anything in a view changes.
- `bun run check` is green at every commit. No Bun on the machine: run it in the container of `tests/shots` (WORKFLOW.md, `bb-phase-validate`).

## Review Focus

1. A person who picked a theme before this version updates: the pick stays (Task 3, Task 6).
2. `settings.json` with other keys, or not readable as JSON: keys kept, or the file left alone and named (Task 3).
3. A picked light theme while the system is dark: own colors follow the shown theme, not the system (Task 2).
4. Long titles, and Markdown headings below a 13 px default: no cut-off lines (Task 4, Task 6).
5. A theme background with alpha or not hex: no crash, dark set (Task 2).

---

### Task 1: The copy, the mapping and the generator

**Files:**
- Create: `design/design-tokens.yml`, `design/source.json`, `design/herdr.yml`, `scripts/tokens/resolve.ts`, `scripts/tokens/generate.ts`
- Create (generated): `mods/bakers/themes/bakers-light.json`, `mods/bakers/themes/bakers-dark.json`, `mods/bakers/ui/tokens.js`
- Modify: `package.json` (`tokens`, `tokens:check`, the latter in `check` after `herdr-types`), `knip.jsonc`, `.github/workflows/ci.yml` (a step beside `herdr-types`)
- Test: `tests/tokens/generate.test.ts`, `tests/tokens/contrast.test.ts`

**Interfaces:**
- `resolve.ts`: `type Mode = "light" | "dark"`; `resolver(copy: unknown, mode: Mode): (path: string) => string | number | object` (dark reads `themes.dark` first, then the base; follows `{a.b.c}`; px → number);
  `blobHash(bytes: Uint8Array): string` (SHA-1 over `blob <length>\0` and the bytes).
- `generate.ts`: `build(copy: string, mapping: string): Record<string, string>` (path → text, formatted by `biome format --stdin-file-path`); `stale(root: string): string[]` (what differs, the copy's hash included).
- `ui/tokens.js` exports `fonts`, `type` (raw: `{ family, size, weight, line }`), `space`, `radius`, `row`, `ownColors` (`{ light, dark }`). Keys in snake_case. First line: generated, and by which command.
- `tests/tokens/ratio.ts`: `ratio(a: string, b: string): number` (WCAG 2).

- [ ] **Step 1: Write the failing tests**

```ts
test("a reference is followed, and dark falls back to the base", () => {
  const copy = { a: { x: { $value: "#112233" } }, b: { $value: "{a.x}" }, c: { $value: "4px" }, themes: { dark: { a: { x: { $value: "#445566" } } } } };
  expect(resolver(copy, "light")("b")).toBe("#112233");
  expect(resolver(copy, "dark")("b")).toBe("#445566");
  expect(resolver(copy, "dark")("c")).toBe(4);
});
test("an unknown path, a circle and a browser-only value name the path", () => {
  // resolver(...)("nope") throws /nope/; {a: "{b}", b: "{a}"} throws /circle/; "calc(100dvh - 1px)" and "var(--x)" throw /browser/
});
test("the committed output is what the copy and the mapping give", () => expect(stale(ROOT)).toEqual([]));
test("one changed byte in the copy, a theme or the module is stale", () => {
  // in a temp copy of design/ and the three outputs, change one byte of each in turn: stale() names that file
});
test("the copy is the recorded commit's file", () =>
  expect(blobHash(readFileSync("design/design-tokens.yml"))).toBe(source.blob));
test("no text style is below 11 px, and the sizes are the ticket's", () => {
  const sizes = Object.fromEntries(Object.entries(type).map(([k, v]) => [k, v.size]));
  expect(sizes).toEqual({ page_title: 18, section_title: 15, item_title: 13, body: 13, body_strong: 13, label: 12, data: 12, meta: 11, badge: 11, eyebrow: 11 });
});
```

  `contrast.test.ts`, per mode, each expectation with the pair's names in its message: `foreground muted dim accent blocked working done idle unknown` on `background surface canvas chrome popover raised hover selected`;
  `solid_foreground` on `solid`; `accent_foreground` on `accent`; `foreground` on `selection`; `foreground` (terminal) and `ansi[0..15]` on `background`; every `<name>_ink` on `<name>_tint`; `state_ink` on `state_review` and `state_done`. All `>= 4.5`.
- [ ] **Step 2:** `bun test tests/tokens`: fails, no module.
- [ ] **Step 3:** Fetch the copy at the commit above; `git hash-object` gives the blob. Write `source.json` and `herdr.yml` (sections `themes`, `ansi`, `type`, `space`, `radius`, `row`, `own`; a color is a token path, a hex, or `{ light, dark }` of either).
- [ ] **Step 4:** `resolve.ts`, `generate.ts`, the scripts and the CI step. `bun run tokens`, then the tests pass and `bun run tokens:check` ends with 0; with a byte changed it ends with 1 and names the file and `bun run tokens`.
- [ ] **Step 5:** `bun run check`, commit `feat(design): themes and tokens from the Designbook`.

### Task 2: Fonts and the names the views use

**Files:**
- Create: `mods/bakers/fonts/{SplineSans-Regular,SplineSans-Medium,SplineSans-SemiBold,SplineSans-Bold,SplineSansMono-Medium,BricolageGrotesque-Bold}.ttf`, `mods/bakers/fonts/{SplineSans,SplineSansMono,BricolageGrotesque}-OFL.txt`, `mods/bakers/fonts/README.md` (project, commit, SHA-256 of each)
- Modify: `mods/bakers/ui/theme.js`, `tests/harness.ts` (`map(fn)` calls `fn` with the element), `scripts/check/hygiene.ts` if it refuses them
- Test: `tests/ui/theme.test.ts`

**Interfaces:**
- `ui/theme.js` keeps `icons` and `tokens()`, re-exports `space`, `radius`, `row`, and adds
  `type: Record<StyleName, (el) => el>` (family, size, weight, line height as a multiple), `strong(el)` (weight 600),
  `own(): Record<OwnName, Color>`, `legible(color, background, fallback): Color`. `UI_FONT` and `MONO_FONT` go in Task 4.

SHA-256: Regular `7313ca24…`, Medium `964b04e3…`, SemiBold `10b3c62d…`, Bold `3b47e125…`, Mono Medium `b886cfdc…`, Bricolage Bold `f83cb3f1…`. Paths in the projects: `fonts/ttf/<file>`, `OFL.txt`; commits in the spec.

- [ ] **Step 1: Write the failing tests**

```ts
test("a text style is applied whole", () => {
  const el = div().map(type.meta);
  expect([el.calls.font_family, el.calls.text_size, el.calls.font_weight]).toEqual([["Spline Sans"], [11], [400]]);
  expect(el.calls.line_height[0]).toBeCloseTo(14 / 11, 3);
});
test("own colors follow the shown theme's background, whatever the system's mode", () => {
  // theme() stubbed: background "#ffffff" gives ownColors.light, "#17191d" and "#17191dff" .dark, "nonsense" .dark without throwing
});
test("legible gives way to the fallback below 4.5:1", () => {
  expect(legible("#718F39", "#FFFDF8", "#2B2116")).toBe("#2B2116");
  expect(legible("#2B2116", "#FFFDF8", "#000000")).toBe("#2B2116");
});
test("over Herdr's presets the own colors stay readable", () => {
  // graphite #17191d, ink #111720, moss #151c19, paper #ffffff, atom-one-dark #21252b: each tint with its ink, and each ticket type through legible(), >= 4.5
});
test("every font file has its license beside it and the README's checksum", ...);
```

- [ ] **Step 2:** `bun test tests/ui/theme.test.ts`: fails. **Step 3:** implement. **Step 4:** it passes, and `bun run herdr-check` loads the mod.
- [ ] **Step 5:** `bun run check`, commit `feat(ui): fonts and named styles`.

### Task 3: Installer and package

**Files:**
- Modify: `scripts/install.ts`, `README.md` (what the installer writes; how to go back)
- Test: `tests/install.test.ts`, `tests/release-package.test.ts`

**Interfaces:**
- `withTheme(text: string | null): { text: string | null; why: "added" | "kept" | "unreadable" }` in `scripts/install.ts`: the new `settings.json`, or null to leave it.

- [ ] **Step 1: Write the failing tests**

```ts
const PAIR = { light: "bakers-light", dark: "bakers-dark" };
test("settings.json names the bakers themes only where no theme is named", () => {
  expect(JSON.parse(withTheme(null).text!)).toEqual({ theme: PAIR });
  expect(JSON.parse(withTheme('{"zoom":1.2}').text!)).toEqual({ zoom: 1.2, theme: PAIR });
  expect(withTheme('{"theme":"moss"}')).toEqual({ text: null, why: "kept" });
  expect(withTheme("{ not json")).toEqual({ text: null, why: "unreadable" });
});
test("install brings both themes and the fonts; a second install changes nothing", ...);   // byte for byte, settings.json included
test("a theme picked in Herdr survives the update", ...);   // layouts/.state/bakers.json with { theme: { light: "paper", dark: "moss" } }: unchanged, and layouts/bakers.json has no "theme"
test("a changed theme file of ours is replaced, another file in themes/ is kept", ...);
test("--dry-run names the themes and settings.json and writes nothing", ...);
```

  In `release-package.test.ts` add both themes, the six fonts and the three licenses to the listed entries.
- [ ] **Step 2:** `bun test tests/install.test.ts tests/release-package.test.ts`: the new ones fail.
- [ ] **Step 3:** In `installFiles`, in this order: mod (with fonts), `themes/`, `settings.json` (through `update`), layout. An unreadable file is logged as `kept settings.json: not readable, the bakers theme is not set`.
- [ ] **Step 4:** Tests pass. `bun run check`, commit `feat(install): bring the bakers themes`.

### Task 4: The views use names

**Files:**
- Create: `tests/ui/fixed-values.test.ts`
- Modify: every file of `mods/bakers` with a fixed value: `ui/components/*`, `ui/form/*`, `shell/view/*`, `project/view/*`, `thread/view/main.js`, `runner/view/project.js`, `ticket/view/*`, and the form definitions with `size` or `gap` (`ticket/form/*`, `thread/form/*`, `machine/form/include.js`)
- Modify: `tests/ticket/view/{panel,context,dialog-state,dialog-freeze}.test.ts`, `tests/shell/{status,tabs}.test.ts`, `tests/ui/line-height.test.ts` (goes, `fixed-values` covers it), the golden snapshot

**Interfaces:**
- `button`, `pill`, `chip`, `mono`, `statusLine`: the option `size` becomes `style` (a `StyleName`; button default `label`, pill and chip `badge`, mono `data`); `h` takes a `row.*`, `px` a `space.*`. `heading` uses `eyebrow`.
- A form definition's and a field's `size` becomes `style`: 15 and 16 → `section_title`, 22 → `page_title`, 12 and 13 → `body`.

- [ ] **Step 1:** Write `fixed-values.test.ts` with the spec's rule as `fixedValues(source: string): string[]`, comments removed first, and its own cases:
  found: `.text_size(11)`, `.px(o.primary ? 12 : 8)`, `.pr(BAR_W)`, `.rounded(size === 8 ? 3 : 4)`, `.line_height("23px")`, `.bg("#fff")`, `.font_family("Inter")`, `{ size: 11 }`, `{ px: 6 }`;
  not found: `.px(space.inline)`, `.min_w(0)`, `.p(0)`, `.rounded(radius.sm)`, `.w(480)`, `.border(1)`, `.h(row.item)`, a hex in a comment.
  `size: { px: 368 }` of a layout node (`core/`, `ticket/terminal.js`) is allowed: the option rule covers `view/`, `form/` and `ui/` only.
- [ ] **Step 2:** Run it: it lists the views' values, about 270.
- [ ] **Step 3:** Convert by the spec's tables, one commit each, the listed rest getting shorter: (a) `ui/`, (b) `shell/`, `project/`, `runner/`, `thread/`, (c) `ticket/` and the forms. By role, not by number: 12 px is `body` for reading, `label` on buttons, tabs and field labels.
  A view's root gets `.map(type.body)`; its texts override that. Titles of the open ticket and project: `page_title`.
- [ ] **Step 4:** State pill (`ticket/view/document.js`, `ticket/view/actions.js`): option `tone: "review" | "done" | "working"`, own fill and ink. Runner online: tone `working` in `runner/presenter/detail.js` and `ticket/view/inspector.js`. Tests: `review` gives `bg` `state_review` and `text_color` `state_ink`; `plan` stays outlined.
- [ ] **Step 5:** Update the pinned values, then the snapshot. **Read its diff**: only style calls may differ, no text, order, id or handler.
- [ ] **Step 6:** `bun run check`, `bun run herdr-check`. Commit `feat(ui): views use tokens`.

### Task 5: Docs

**Files:** Create `docs/design-tokens.md`; modify `docs/architecture.md` (theme.js, tokens.js, fonts, themes, *Outside the mod*), `docs/conventions.md` (row *Design tokens*), `README.md` (link).

- [ ] `design-tokens.md` says, each with the exact commands: **update the copy** (fetch at a commit, replace, `git hash-object`, `source.json`, `bun run tokens`, read the diff, shots); **change a Herdr value** (`design/herdr.yml`, which section for what, `bun run tokens`); what to do when the contrast test fails; replacing a font (static files only, and why); which theme wins. Commit `docs: design tokens`.

### Task 6: The real window

**Files:**
- Create: `tests/e2e/look.e2e.test.ts`, `tests/fixtures/look/{main.js,mod.json}` (a probe mod: shares `fonts()`, `theme().background`, `settings().theme` and `settings().dark`), entry in `knip.jsonc`
- Modify: `tests/shots/run.ts`, `tests/shots/scenes.ts`, `docs/screenshots.md`, `tests/shots-scenes.test.ts`; any window test that counts pixels (`filter.e2e.test.ts` has rows of 31 px)

- [ ] **Step 1:** `look.e2e.test.ts`, one test each: the three families are in `fonts()`; `appearance` `light` shows `#fffdf8`, `dark` `#221a11`, without a restart; after `app.theme moss` it is `moss`, and still after `install()` ran again. It ends with `appearance` and the pick as they were.
- [ ] **Step 2:** Shots in both modes: after a side's scenes, set `appearance` to `dark` and take them again as `<scene>-dark`; the first pass sets `light`. Add a scene with a ticket in `review`.
- [ ] **Step 3:** Run the window tests that fit, by name: `look`, `filter`, `layout`, `popup-scroll`, `thread-modal`. Fix places that moved, never the assertion's meaning.
- [ ] **Step 4:** `npm run shots`, open **every** picture in both modes: cut-off lines, overlaps, text that no longer fits, weights. Correct, commit, repeat. Then `npm run shots:serve`.
- [ ] **Step 5:** Commit `test(e2e): the look in the real window`. `bun run check`; the CI job `e2e` is green on the pushed commit.
