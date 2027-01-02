# Views and presenters without markup (HERDRAPP-84)

## Why

cw, 2027-01-02 (translated): "The views should have no markup, only components. Can we change that?", then "Also in the presenters."
Today 25 of 36 view files build elements themselves. The same row is built three times, and a component that knows an entity has
no place to live: `active-runs.js` imports one from `tree-rows.js`. HERDRAPP-81 and 83 add screens next; they shall be put
together from components at once.

Scope: AC1 to AC11 in the ticket's qualification. cw asked not to be waited for, so every choice below marked *(call)* is this
run's and may be changed by a comment.

**Goal:** a view reads, holds state, handles keys and clicks, and puts components together. **Not a goal:** new looks or functions,
other stores, presenters or loading. **It failed if** anything looks or behaves differently, or if markup only moved into wrappers
named after `div`.

## The layers

| Place | Holds | May import |
|---|---|---|
| `presenter/` | plain data: texts, states, order, names of tones | as today: no gpui, no `ui/` |
| `view/` | state, keyboard, clicks, which component with which data | from gpui only `InputState`, `ScrollHandle`; from `ui/` all but `theme.js`, `tokens.js` |
| `<module>/components/` | drawing of the module's things | gpui, `ui/`, its own folder. Nothing else, neither `herdr` nor `core/` |
| `ui/components/`, `ui/form/` | drawing that names no module | as today |

*(call)* A view chains **nothing** on a component's result, handlers included. `track_focus`, `on_key_down` and the like go in as
named options (`focus`, `onKey`), so the rule has no grey zone and a test can keep it.

*(call)* A module's component imports no presenter either, as `presenter/dot.js` reads live terminals. The view calls the presenter
and passes the result. JSDoc types may name any file.

**Exceptions, named:** `main.js` imports `View` from `gpui-kit`: Herdr starts a mod by that class. It draws nothing itself. The
stateful `PopupList` and `Menu` (`ui/components/menu.js`) and `Fields` (`ui/form/field.js`) stay components with state.

## The rule as a test

`tests/markup.ts` holds the detector, `tests/architecture.test.ts` runs it over the tree and over violating samples.

- **Markup in a view, a `register.js` or `main.js`:** any other name imported from gpui; `ui/theme.js` or `ui/tokens.js`; a call of an
  element method. The method names come from `types/gpui-kit.d.ts` (every `name<Self extends Element>(`), so a new Herdr version
  brings its own. Out of that list come the names our data has too, each with its reason in the test: `map` (arrays), `focus` and
  `value` (`InputState`, handles), `id` (the definitions of `front.object`). A call on `this` itself (`this.open()`, `this.top()`) is the
  view's own method and never counts; one on what it returns does.
- **A component** of a module importing anything outside the table fails, as does one imported by another module.
- **A presenter** fails on a hex or `rgb()` color, an `.svg` path, and a key `color`, `icon`, `size`, `width`, `height`, `px` or `gap`.
- No list of files still to do. Comments are left out before matching.

## The shared row (AC4)

The three looks differ, so it is one component with three named forms, `entryRow` in `ui/components/entry-row.js`:

| `form` | Used by | Look, as today |
|---|---|---|
| `indented` | tree | text begins where a project's tile ends; identifier left, dot at the right edge; title below |
| `wide` | epics | dot beside the identifier; title below; progress at the right (`after`) |
| `single` | active runs | dot first, then identifier and title in one line; notes below |

## What proves that nothing changed

1. **Element trees.** Before any edit, every route is pinned as a golden snapshot (`tests/golden-views.test.ts`) in its telling states. The
   harness records each builder call, so a lost id, tooltip, label, handler or gap shows. What `hover` draws is a function, which
   `tests/golden.ts` writes as `[fn]` and no shot shows, so these snapshots have a serialiser that runs it and records its calls. The snapshot file is written once, in the
   first commit, and never again: a difference is a fault, not a new snapshot.
2. **The existing tests**, with unchanged expectations. Two read source text and follow what moved, in path and in the text they look
   for, never in what they prove: `tests/ui/boards.test.ts` and the patches of `tests/e2e/layout.e2e.test.ts`.
3. **The shots**, light and dark, against the merge base.
4. **The window tests**, in CI in full.

What the trees cannot show: that handlers do the same. The tests that click and press do that.

## Left to the builder

File-internal helpers, the order of options, and splitting a component file that grows past about 250 lines.
