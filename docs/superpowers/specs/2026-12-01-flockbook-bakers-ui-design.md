# Flockbook bakers UI in herdr-app: design

## Intent

The bakers prototype built on a clone of Flockbook (github.com/minchenlee/flockbook, MIT, v0.15.1, branch
`bakers-proto` in `~/Projects/flockbook`, uncommitted) becomes part of herdr-app, held to herdr-app's own rules
(docs/conventions.md), so the team can install and review it like the bakers mod. Pascal decided on 2026-12-01 to
port it fully, now, in stages in one session, and to open the PR once CI is green.

What the prototype is: a Herdr layout (`flockbook`) with three mods.

- `mods/flockbook`: Flockbook's mod (chat view of agents, composer, cards, resources, settings, phone page) plus
  the bakers parts in `bk/` and the views `ticket.js`, `palette.js`, the reworked `side.js`, `top.js`,
  `overview.js`, `state.js`: projects and tickets in the sidebar, the ticket page (Ticket | Run | Ask), the cmd-K
  palette, the run as chat or terminal.
- `mods/bakers-ask`: the Asks screen (agents and tickets that wait for you).
- `mods/bakers-switcher`: the ticket switcher (Ctrl+Tab, ⌘⇧K).

## Decisions (Pascal, 2026-12-01)

| Question | Decision |
|---|---|
| Next to the bakers mod | In addition: `mods/bakers` and its layout stay unchanged; the prototype ships as more mods and its own layout `flockbook`, switched with cmd-shift-L. Installer and release ZIP bring both. |
| The Rust helper `flockbook-modfeed` | The installer downloads a pinned release (v0.15.1) of minchenlee/flockbook for the platform and checks its SHA-256 against a value committed in the repo, as `herdr-check` does for Herdr builds. An update is a commit. |
| Names | Changed 2026-12-01: the main mod and the layout are `bakery` (Pascal: "Bakery?" ... "ok"); `bakers-ask` and `bakers-switcher` stay. The helper keeps its folder `<app home>/flockbook/` (the Rust helper reads and writes there). |
| Form | A full port to herdr-app's conventions (types, Biome, Bun tests, coverage floor); no exclusions from the checks. |
| Look and behaviour | "unser Design komplett übernehmen, sollte 1:1 aussehen und funktionieren": the ported layout looks and works exactly as the prototype does in the window today. The port changes types, formatting, tests and packaging, never what a person sees or can do. |

Found while planning (2026-12-01): the prototype's tests and herdr-app's own tests cannot share one `bun test`
process. Both stub `herdr`, `gpui-kit` and `gpui-base` with `mock.module`, and the stubs leak across files (356
failures in one run; `appHome` missing from herdr-app's stub, the bakers mod calling the prototype's `exec`). So the
prototype's tests run as a second Bun run over their own folder with a preload, and the coverage check reads both
lcov reports. With `[test] root = "tests"` the first run keeps herdr-app's 730 tests green (one test, "there is one
mod", counts the mods and must learn the new ones); the second ran 361 of the prototype's tests green.

## Goals

- `bun run check` passes with the prototype in the repo: Biome lint and format, `tsc -p jsconfig.json` with the
  repo's strict options (noImplicitAny, strictNullChecks), hygiene, and `bun run test` with the coverage floor
  (92 % lines, 90 % functions repo-wide; every tracked mod file measured). `herdr-types` fails locally only while
  the installed herdr-app differs from the pin (0.1.18 vs 0.1.16 today); CI has no installed Herdr.
- `bun run install:herdr` installs both: the bakers mod as today, and the Bakery layout (`bakery`) with its three mods,
  keys, themes and the helper.
- The release ZIP carries the new mods, layout, keys and themes.
- The prototype behaves as it does today in the real window (no feature change in the port).

## Non-goals

- No new features and no redesign; behaviour changes only where a type or a test finds a real bug.
- No merge with `mods/bakers`, no change to `mods/bakers`; the only rename is the one Pascal decided (Names).
- No build of the Rust helper from source; no change to the helper itself.

## Constraints

- MIT: Flockbook's LICENSE and copyright stay with the vendored code (`mods/flockbook/LICENSE`) and the README
  names the source and version.
- The prototype's tests are `node:test` files over stub modules (`test/stub/`). They run under Bun with
  `mock.module` (checked 2026-12-01: 393 pass under `bun test --preload`); herdr-app's own tests mock the same
  specifiers per file (tests/harness.ts), so the two must not leak into each other in one `bun test` process.
- Coverage today: prototype 71.5 % lines (3742/5230), 70.4 % functions (909/1292); herdr-app 95.1 % (5749/6045),
  94 % (920/979). The repo floor needs the prototype at about 88.4 % lines and 87 % functions.
- Type check today: 1843 errors under the repo's options (1155 parameters without a type).
- 32 prototype tests fail: old Flockbook tests of what the prototype removed or changed (Needs you, the old
  sidebar and top bar). Two files import the deleted `needs.js`.

## Approach

Copy, then make each check pass in turn: tests run under Bun first (so every later stage has a safety net), then
the failing tests are fixed or removed with the feature they tested, then Biome, then types module by module, then
coverage, then installer and release, then docs. Each stage ends with its own check green.

## Left to the builder

The test isolation mechanism, the exact JSDoc shapes, which tests close the coverage gap, the installer's
structure (as long as it follows install.ts's style: dry run, quit and restart Herdr, never overwrite a binding the
developer has).
