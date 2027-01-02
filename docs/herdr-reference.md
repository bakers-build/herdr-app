# Herdr reference used by the bakers mods

All facts below come from [herdrdev/herdr-app](https://github.com/herdrdev/herdr-app) at tag
`v0.1.15` (commit `9950887`), read only. The mods follow what these files say; where a fact
decided a design choice, the choice is named.

| File in `v0.1.15` | Used for |
|---|---|
| `defaults/AGENTS.md` | Layout tree format (`block`, `row`, `column`, `stack`, `size.px`, `hidden`), keys (`global`, `<mod>.<command>` to `nextCommand()`), commands (`tab.new {name, mod, props}`, `tab.close`, `tab.rename`, `tab.move`, `tab.select`, `layout.toggle/show/hide/select`, `agent.focus {terminal}`), overlays (`openOverlay`, `closeOverlay`, `kind: dialog/popup`, `modal`), `notify({title, body, level, action})`, `exec`, `readTextFile`, `shared`/`setShared`, `cx.timer`, `cx.spawn`, key events (`e.key`, `e.keystroke`, `e.modifiers.platform`) |
| `defaults/herdr.d.ts` | Vendored as `types/herdr.d.ts`. `TabInfo` has no props and `run()` returns `null`, so keyed tabs (leftover ticket and list tabs) are found by their name and a new tab's id is learned when it appears in `spaces()` |
| `defaults/layouts/main.json` | The tree the installer transforms (`sidebar`, `sidebar-lists` with `spaces` and `agents`, `tabs` 42 px, `work-body` with `main` and `panel` (Herdr: px with min/max) holding the `panel-body` stack, `status` 28 px). Copied as `tests/fixtures/herdr-main.json` |
| `defaults/keys.macos.json` | `cmd-b` is already `layout.toggle:sidebar`; `cmd-shift-t`, `cmd-shift-o`, `cmd-shift-n` are free on macOS |
| `defaults/mods/tabs/main.js` | Origin of `mods/bakers/ui/layout/tabs-bar.js` (tab items, panel buttons, window buttons) |
| `defaults/mods/toast/main.js` | The toast runs `action.name` with `action.args` on click and closes; it never takes focus |
| `defaults/mods/confirm/main.js` | Dialog pattern: focus handle, Enter and Esc in `on_key_down`, `closeOverlay(props().overlay)` |
| `defaults/mods/picker/main.js`, `menu/main.js` | Popup list pattern: up, down, enter, escape; `InputState` with `change` and `submit` |
| `defaults/mods/win98/` | The pattern for one mod with many roles: `main.js` routes `props().role`, `kit.js` is the shared kernel, one file per role; the bakers mod follows it with `props().view` and splits the code into layers (docs/architecture.md) |
| `defaults/mods/workspace-status/main.js` | The status bar block the bakers status item sits beside |
| `scripts/picker.test.ts` | The test pattern: real mod source over stubbed globals, recorded element calls |
| `vendor/gpui-kit/crates/shell/src/typings.rs` | Source of the generated `gpui-kit.d.ts`: `InputState`, `TextareaState`, `Textarea`, `TextView.markdown`, `KeyEvent` (`keystroke` spells the platform key `cmd` everywhere), `ClickEvent.click_count`. Vendored from an installed Herdr as `types/gpui-kit.d.ts` (see `docs/conventions.md`) |

## Keys in overlays (Herdr 0.1.21)

Tried in a real window (`tests/e2e/layout.e2e.test.ts`).

| Fact | Used for |
|---|---|
| Herdr has four key contexts: `Herdr` around the window, `Mod` around a mod's block, `Overlay` around an overlay, `Terminal` around a terminal | Which binding hears a key |
| Esc closes an overlay through a binding in `Overlay`. An overlay with a `layout` has no `Overlay`: Esc goes to its terminal | `core/escape.js` binds Esc in `Terminal && !Input` while such an overlay is open |
| A key that is bound cannot be unbound, only bound again; the last binding wins | The last overlay that closes binds Esc to `terminal.send_key` |
| `pane.focus` does not know a terminal that stands only in an overlay (`no such pane`, and a toast says so). The overlay gives its terminal the keyboard by itself | The mod gives it none there (K17); the bar stops its own presses, so the terminal keeps it |
| The terminal of an overlay with a `layout` gets the keyboard only when that overlay opens, not when one above it closes; a second overlay with the same terminal, opened before the first closed, does not get it either | The mod closes such an overlay as soon as another one opens (K19) |
| `handle.is_focused()` also answers in another copy's call. Once the copy that made the handle closed, it throws `this focus handle has been released` | `core/keyboard.js` asks every view when an overlay opens, and forgets one that throws (K18) |

## The sidebar's foot and the window (Herdr 0.1.21)

Tried in a real window on Linux on 2027-01-02.

| Fact | Used for |
|---|---|
| `sidebar-footer` shows the mod `sheet-side` (`part: "foot"`), 32 px high; older layouts have `workspace-chrome` there. Beside a block of 76 px it is whole in a sidebar of 280 px, beside 96 px "This computer" is cut | `footer-row` in `scripts/layout.js` |
| It shows only its two buttons by the sidebar's width, not by its own: in the rail (44 px) they need all of it, and a block beside it covers them | `shell/foot.js` hides ours there |
| `window()?.active` tells each change of focus within 500 ms; it is null without a window. Not tried on macOS | `core/back.js` |
| `cmd-shift-r` is bound neither in the macOS nor in the Linux keys; bound to a mod's command it arrives from a terminal too, and `ctrl-r` still reaches the shell | the key of the refresh |

## Machines (Herdr 0.1.21, herdr-core 0.1.23)

Read in Herdr's `defaults/mods/machine-add/main.js` and `src/mod_files.rs`; `hc` tried against a local
ssh server.

| Fact | Used for |
|---|---|
| *Add a machine* lists the `Host` entries of `~/.ssh/config` and of the files it includes, read each time it opens; a click runs `hc machine add <Host>`. It has no slot for mods | The mod keeps its machines in a file the config includes |
| `run("mod.open", { name: "machine-add" })` opens it | After the line was added from cmd-K |
| `hc machine add <Host> --json` follows the entry: address, user, port, key name, `accept-new`; the entry's `name` and `target` are the `Host` | The button; `target` still tells a renamed entry |
| Adding dials first. This core, and one that is already there, are refused. Errors are `{"error":{kind,message,hint}}` on stderr, which may hold other lines before it | The reason beside the button |
| `writeTextFile` refuses a stale snapshot, keeps an existing file's permissions and writes through a link; a new file gets the umask's | The mod checks for a link itself and makes missing files as 0600 |
