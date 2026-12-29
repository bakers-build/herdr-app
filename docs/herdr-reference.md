# Herdr reference used by the bakers mods

All facts below come from [herdrdev/herdr-app](https://github.com/herdrdev/herdr-app) at tag
`v0.1.15` (commit `9950887`), read only. The mods follow what these files say; where a fact
decided a design choice, the choice is named.

| File in `v0.1.15` | Used for |
|---|---|
| `defaults/AGENTS.md` | Layout tree format (`block`, `row`, `column`, `stack`, `size.px`, `hidden`), keys (`global`, `<mod>.<command>` to `nextCommand()`), commands (`tab.new {name, mod, props}`, `tab.close`, `tab.rename`, `tab.move`, `tab.select`, `layout.toggle/show/hide/select`, `agent.focus {terminal}`), overlays (`openOverlay`, `closeOverlay`, `kind: dialog/popup`, `modal`), `notify({title, body, level, action})`, `exec`, `readTextFile`, `shared`/`setShared`, `cx.timer`, `cx.spawn`, key events (`e.key`, `e.keystroke`, `e.modifiers.platform`) |
| `defaults/herdr.d.ts` | Vendored as `types/herdr.d.ts`. `TabInfo` has no props and `run()` returns `null`, so keyed tabs (the Tickets tab, leftover ticket tabs) are found by their name and a new tab's id is learned when it appears in `spaces()` |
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

## Machines (herdr-core 0.1.23, Herdr 0.1.21)

Read in herdr-core's `machines.rs`, `api.rs` and `remote.rs` and in Herdr's `AGENTS.md`.

| Fact | Used for |
|---|---|
| `hc machine add <target>` runs ssh in batch mode and takes no ssh option; `--name <n> --via '<command>'` runs any command through `sh` | The mod's entries are `--via`: only so is the host key of a first connection accepted |
| `hc machine ls --json` gives `name, target, via, id, state` and, while down, `why`; a `--via` command is the `target` | The mark in the command tells the mod's entries from the user's |
| Adding dials first. A core that is already there is refused with `already_added` ("… already added as worker"), a used name with `name_taken` (its own name, too, which `ls` does not list), this core with "… is this core"; errors are `{"error":{kind,message,hint}}` on stderr | A hand-added entry is recognised by its core; two windows make no double |
| The core dials a lost machine again by itself, at most 30 s apart | The mod never redials an entry it has |
| `hc machine login <name>` works only in a terminal, and skips the login for a `--via` entry (`machines.rs`) | *Connect again* opens a tab for a hand-added entry; the mod's own are added anew |
| Herdr stops an `hc()` call of a mod after 30 s: "… took longer than 30 s and was stopped" (Herdr v0.1.21, `app/src/mods.rs`, `EXEC_LIMIT`; read, not timed) | Each sync ends, so a plain flag keeps a second one from starting |
| `hc machine rm` leaves the terminals there running | Removing and adding an entry anew ends no run |
| A plain target is dialled with `BatchMode=yes`, `ConnectTimeout=10`, `ServerAliveInterval=15`, `ServerAliveCountMax=4` | The mod's command has the same |
| Tried on 2026-12-29 with a local sshd: with `accept-new` the add succeeds and the key is stored under the `HostKeyAlias`; with another key later, `ls` and `add` say "Host key verification failed."; after `ssh-keygen -R <alias>` the core connects again by itself | The reason for a changed key names that command |
