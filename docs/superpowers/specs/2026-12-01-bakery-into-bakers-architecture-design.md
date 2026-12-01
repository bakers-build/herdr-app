# Bakery in the bakers mod's architecture: design (draft for review)

## Intent

PR #32 brings the Bakery layout into herdr-app as three extra mods:
- `mods/bakery`: a fork of Flockbook v0.15.1 plus the bakers parts, flat files and `bk/`;
- `mods/bakers-ask`;
- `mods/bakers-switcher`.

It sits next to the bakers mod (`mods/bakers`) and shares no code with it, apart from byte-identical copies of `core/api.js`, `core/cli.js` and `core/jsonapi.js`.

A review remark called it vibe coding that "has nothing to do with the code I prepared". Pascal decided on 2026-12-01:
- Bakery must keep looking and working exactly as it does now;
- it must fit seamlessly into the bakers mod's architecture;
- the work is done in PR #32 as further commits, through subagents, with an Astra (Codex) cross-check.

## Decisions so far (Pascal, 2026-12-01)

| Question | Decision |
|---|---|
| Look and behaviour | Unchanged: the 1:1 screenshots taken today (Tickets, ticket page, Run as chat and terminal, Asks, cmd-K palette, Needs you, settings, switcher) stay the reference. |
| Reads | Only through JSON:API with the CLI's token (`bakers auth token`; `bakers dropsh` for an older CLI), as `mods/bakers/core/api.js` does. Done already in PR #32 (commits c017af1, 517fae6, ac611bc): Bakery's reads moved from `bakers tools` to JSON:API in `bk/repository.js`. |
| Writes | Through `bakers tools` from one commands file, as `mods/bakers/ticket/commands.js` does. Done in the same commits: `bk/commands.js`, `bakers-ask/commands.js`. |
| Where | PR #32, as further commits. |
| How | Subagents per step: implementer, task review, Astra cross-check, fix loop. Then a final review, CI and a 1:1 window check. |

## The reference architecture (to verify against the code)

`mods/bakers/main.js`, `docs/architecture.md` and `tests/architecture.test.ts` describe it.
- One mod in several places. Each copy gets `props().view`, a route name such as `shell.rail` or `ticket.context`, and `core/router.js` finds the view in the registry (`core/registry.js`).
- The framework is `core/`, `form/`, `list/` and `ui/`. It never imports a module, and it never names one.
- The modules are `ticket/`, `project/` and `shell/`. Each has `model.js`, `repository.js` (the only reads, JSON:API), `commands.js` (the only writes, `bakers tools`), `store.js`, `state.js`, `presenter/` (logic, draws nothing), `view/`, `list/`, `form/`, `operations/`, and `register.js`. `register.js` is the only place with `define(`; it adds routes, actions and views.
- Modules use each other only through public parts: `model.js`, `state.js`, `store.js`, `presenter/` and `list/`.
- Only `core/router.js` opens a bakers overlay. `shell/` imports no other module.
- The bakers layout is built by `scripts/layout.js` with `{ mod: "bakers", props: { view: "<route>" } }`.

## Proposed target structure

```
mods/bakers/
├── main.js, mod.json
├── core/        unchanged
├── ui/          + Flockbook theme tokens, icons, markdown blocks, motion (from mods/bakery)
├── form/, list/ unchanged
├── shell/       + the Bakery frame: top bar, sidebar frame, screen switching, drag, menus, Bakery settings
├── project/     + the sidebar's project groups
├── ticket/      + Tickets screen (overview.js), ticket page (Ticket | Run | Ask), switcher, palette actions
├── ask/         new: Asks (mods/bakers-ask + bk/prompt-parse, bk/cliask, bk/prompt-io)
│   ├── repository.js  reads agent screens (hc read, parse) and question comments
│   ├── commands.js    answers (keys, paste) and comment writes
│   ├── presenter/, view/
├── agent/       new: the chat (chat, composer, cards, transcript, sidecar, helpercard, since, glance, estimate, ...)
│   ├── repository.js  reads transcripts through the helper flockbook-modfeed
│   ├── commands.js    sends, answers, attaches
│   ├── presenter/, view/
├── resources/   new: the Resources panel
└── phone/       new: the Phone page and the helper settings
layouts/bakery.json   stays, but every block is { mod: "bakers", props: { view: "<module>.<route>" } }
tests/                all tests in the repo's harness; the second test run (tests-bakery/) goes away
```

`mods/bakery`, `mods/bakers-ask` and `mods/bakers-switcher` are deleted at the end. Shared keys move to the bakers mod's names.

## Proposed steps (each one commit or a few, each keeping the screenshots)

| # | Step | After |
|---|---|---|
| 1 | Foundation: the bakers mod can serve the Bakery layout's views. Routes and keys for `layout:bakery`; Bakery's shared keys; the test stubs of `tests-bakery/` move into the harness | - |
| 2 | Data: Bakery uses `ticket/repository` and `ticket/commands`; `bk/data.js` becomes `ticket/store` (polling, "mine"/"all", attention, runs) | 1 |
| 3 | Shell: top bar, sidebar frame, screen switching, drag, menus | 1 |
| 4 | Project groups of the sidebar | 2, 3 |
| 5 | Tickets screen | 2, 3 |
| 6 | Ticket page (Ticket, Run, Ask) | 2, 3 |
| 7 | cmd-K palette, actions through `ticket/operations` and the action registry | 5 |
| 8 | Switcher (ctrl-Tab), a route of the bakers mod | 5 |
| 9 | Asks: engine and screen parser (`ask/` repository, model, store) | 1 |
| 10 | Asks: screen and question cards | 9 |
| 11 | Agent: transcript and helper (`agent/` repository, commands) | 1 |
| 12 | Agent: presenters (blocks, since, glance, estimate) | 11 |
| 13 | Agent: chat view and composer | 12 |
| 14 | Agent: question cards in the chat, answers, context dialog | 10, 13 |
| 15 | Resources | 3 |
| 16 | Bakery settings and Phone | 3, 11 |
| 17 | Cleanup: delete the three mods and the second test run, simplify installer and release, update docs | all |

## Open questions for the review

1. **One mod or three.** Can Asks and the switcher become routes of the bakers mod? Today they are their own mods, opened with `mod.open:<mod>` and with their own key sections such as `mod:bakers-switcher`. Herdr may bind keys or overlays per mod.
2. **Merging or parallel paths.** Where does a Bakery screen duplicate an existing bakers view? Examples: the ticket page and `ticket/view/TicketDocument`; the Tickets screen and `ticket/view/TicketList`; the palette and `ticket/view/Actions`. Should the step reuse the presenter, the view, or both, without changing the look?
3. **The helper.** `flockbook-modfeed` reads transcripts and serves the Phone page. Is it an adapter inside `agent/`, or framework, given that the framework may not name a module?
4. **Tests.** About 18,000 lines of `node:test` files over their own stubs. Should they move file by file with each step, or once in step 1? The harness in `tests/harness.ts` mocks per file.
5. **The step list itself.** Are steps missing, mis-ordered or mis-sized? Can each step keep the app shippable and the screenshots identical?

## Astra (Codex) review, 2026-12-01: what changes in this draft

The draft's step list is not shippable as written. The corrections, all checked against the code by Astra (file:line in the
review, saved in the plan workspace):

- **One mod works, through routes.** The switcher keeps its own focused view and its key behaviour (Ctrl-release lands,
  Esc cancels, cmd-shift-K stays open). It opens through a Bakery-specific command and `openRoute()`; host key dispatch is
  verified with several live copies before its mod goes. `focusable` must not move to the whole bakers mod.
- **Bakery keeps its own views and presenters** (Tickets screen, ticket page, palette). They differ in data, layout and
  behaviour from `TicketList`, `TicketDocument` and `Actions`. They share only lower contracts (transport, model fields,
  writes where identical), under distinct route and command ids.
- **The helper:** generic transport (JSON lines, protocol check, capability cache) is framework; the transcript, reply, Phone
  and Resources adapters live in their modules. "JSON:API only" applies to bakers entity reads; terminals, transcripts and
  local config keep their own channels.
- **Tests:** extend `tests/harness.ts` first (missing UI/host APIs, per-copy command delivery, lifecycle mounting); then each
  step moves its own tests; the second test run goes only with its last test, coverage updated in the same commit.
- **Wrong assumptions in the draft:**
  - Bakery views are built `new Impl(cx)`, bakers views `new C(p)` then `init(p, cx)`, so every route needs a lifecycle
    conversion.
  - Registration starts nothing: Bakery needs one scoped runtime owner for commands and background work.
  - `bk/data.js` is not the reference store: Mine is across projects, All is the newest 100, attention, project, branch and
    run numbers. So it needs Bakery's own query and store contracts.
  - Shared keys persist and other mods read them, so renaming them is a migration with a temporary compatibility
    publication.
  - New module names `ask` and `agent` collide with the architecture scanner (`core/api.js` names "asks", `core/format.js`
    names "agent"), and the module lists in the test need the new modules.
  - `since.js` draws and `glance.js` does I/O, so they are split before they become presenters. Markdown measurement must
    not make `ui/` depend on a module.
  - The native terminal blocks stay native; the floating terminal is a mixed overlay that needs a documented exception.
- **Cutover and cleanup** need an upgrade step: installed layouts and keys that the person customised keep old mod
  references, packaging and installer lists change together with the deletion.

### Corrected steps (Astra)

1. Capture contracts and visual baselines.
2. Extend the common test harness.
3. Architecture and registration contracts (module lists, name collisions, inactive Bakery routes).
4. Shared visual primitives and assets (tokens, icons, motion, Markdown parse and measure).
5. Generic helper and configuration plumbing.
6. Bakery ticket query, model and write contracts.
7. Scoped Bakery ticket store, with the old shared schema published for now.
8. Agent and session I/O and commands.
9. Asks logic and answer operations.
10. Navigation and one scoped runtime owner.
11. Agent calculations and feed state (pure presenters split from drawing and I/O).
12. Asks screen and question presentation.
13. Chat dependencies (composer, cards, CLI asks, context, helper UI).
14. The complete chat view.
15. Resources.
16. Settings and Phone views.
17. Bakery ticket views and project groups.
18. Palette and switcher routes.
19. The Bakery shell composition.
20. Cut over the layout and installed entry points (with migration of customised layouts and keys).
21. Finish the persisted-state migration, remove the compatibility publication.
22. Delete the legacy mods and the second test run, finish installer, release, coverage and docs.

Existing entry points stay active during the preparation steps; each step moves its tests; a screen switches over only when
everything it depends on has moved.
