// Bakery settings (<appHome>/flockbook/config.json), the Bakery settings dialog (the route shell.settings), and the
// update line. Copied from tests-bakery/settings.test.mjs and the settings cases of tests-bakery/summary.test.mjs and
// tests-bakery/since-vectors.test.mjs (plan map M5). The sidebar and the top bar are the routes shell.side and
// shell.top.
import { test, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  fake,
  log,
  reset,
  textOf,
  byId,
  fakeCx,
  agent,
  space,
  useBakery,
} from "../../fixtures/bakery.ts";

const { props } = await import("herdr");
const {
  setting,
  loadConfig,
  setSetting,
  configBad,
  pollUpdate,
  updateShown,
  DEFAULTS,
  KEY_CONFIG,
} = await import("../../../mods/bakers/shell/store.js");
const { textScale } = await import("../../../mods/bakers/chat/state.js");
const { SettingsView, SETTINGS } = await import("../../../mods/bakers/shell/view/settings.js");
const { SideView } = await import("../../../mods/bakers/shell/view/side.js");
const { TopView } = await import("../../../mods/bakers/shell/view/top.js");
const { usageText } = await import("../../../mods/bakers/chat/view/summary-settings.js");
const { Composer } = await import("../../../mods/bakers/chat/view/composer.js");
const { ChatView } = await import("../../../mods/bakers/chat/view/chat.js");
// top.js command: the key commands go through dispatch now.
const {
  dispatch: command,
  toggleSidebar,
  peekAtEdge,
  KEY_SCREEN,
  shownScreen,
} = await import("../../../mods/bakers/shell/state.js");
const { tabItems, act } = await import("../../../mods/bakers/shell/view/menu.js");
const { forgetCommands } = await import("../../../mods/bakers/core/helper.js");
const { SUMMARY_BATCH, forgetGlance } = await import("../../../mods/bakers/chat/glance.js");
// sidecar.js split: the chat's reads and writes, and the update check, which store.js keeps to itself
// (pollUpdate asks it once the hour is out, as at the start of each case here).
const sidecar = {
  feed: (await import("../../../mods/bakers/chat/repository.js")).feed,
  installHelper: (await import("../../../mods/bakers/chat/commands.js")).installHelper,
  send: (await import("../../../mods/bakers/chat/commands.js")).send,
  updateCheck: () => pollUpdate(),
};

const { shippedDefaults } = await import("../../harness");

useBakery();

// new X(cx) of the legacy views: init(props(), cx) now.
const make = (C, cx) => {
  const v = new C();
  v.init(props(), cx);
  return v;
};
// The dialog's model field is its summaries part's now, its login field its Phone section's.
const settingsView = (cx) => {
  const v = make(SettingsView, cx);
  Object.defineProperties(v, {
    model: { get: () => v.views["chat.summary-settings"].model },
    login: { get: () => v.views["phone.section"].login },
  });
  return v;
};

const HOME = "/home/test/.config/herdr-app";
const CONFIG = `${HOME}/flockbook/config.json`;
const jl = (...lines) => ({
  code: 0,
  stdout: `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`,
  stderr: "",
});
const header = (cmd) => ({ type: "header", protocol: 1, sidecar: "0.1.0", cmd });
const end = (ok = true) => ({ type: "end", ok });
const ONE_LINE =
  "curl -fsSL https://github.com/minchenlee/flockbook/releases/latest/download/install.sh | sh";
const update = (state, latest = "0.9.0") => ({
  type: "update",
  state,
  current: "0.8.0",
  latest,
  command: ONE_LINE,
});
const t = new Proxy({}, { get: (_t, k) => `#${k}` });

// A config.json that the fake file system keeps: writes land in `file`, and a write against a stale
// snapshot is refused, as herdr does.
let file, answer;
beforeEach(() => {
  reset();
  file = null;
  answer = update("newer");
  fake.readText = (p) => (p === CONFIG ? file : null);
  fake.writeText = (p, text, expected) => {
    if (p !== CONFIG) return null;
    if (expected !== file) throw new Error("stale");
    file = text;
    return null;
  };
  fake.exec = (_c, args) => {
    if (args[0] === "update-check") {
      const i = args.indexOf("--dismiss");
      if (i >= 0) answer = update("dismissed", args[i + 1]);
      return jl(header("update-check"), answer, end());
    }
    return jl(header(args[0]), end());
  };
  fake.spaces = [space("sp1")];
  fake.agents = [agent("t1", "idle")];
});

const opt = (el, key, value) => byId(el, `set-${key}-${value}`);
const press = (el) => el._h.on_click({}, fakeCx());

test("no config.json: every setting is its default, and nothing is written", async () => {
  await loadConfig();
  assert.deepEqual(DEFAULTS, {
    check_updates: true,
    status_row: "show",
    remote_helper: "ask",
    phone_read_only: false,
    text_size: "default",
    summaries: "off",
    summary_by: "own",
    summary_model: "",
    bakers_scope: "mine",
    voice_provider: "wispr",
    voice_auto: "off",
    // Off as shipped (shippedDefaults); the test world turns both on.
    experimental_asks: true,
    experimental_chat: true,
  });
  for (const [k, v] of Object.entries(DEFAULTS)) assert.equal(setting(k), v, k);
  assert.equal(configBad(), false);
  assert.equal(log.writes.length, 0, "opening Bakery never creates the file");
});

test("a partial file, or a value that is not one of the choices, is the default for that key", async () => {
  file = JSON.stringify({ status_row: "hide", remote_helper: "always", check_updates: "no" });
  await loadConfig();
  assert.equal(setting("status_row"), "hide");
  assert.equal(setting("remote_helper"), "ask");
  assert.equal(setting("check_updates"), true);
});

test("a config.json that is not JSON: defaults, a warning, and the file is left alone", async () => {
  file = "{ check_updates: false";
  const v = settingsView(fakeCx());
  await loadConfig();
  assert.equal(configBad(), true);
  assert.equal(setting("check_updates"), true);
  const el = v.render(fakeCx());
  assert.match(textOf(byId(el, "set-bad")), /could not be read/);
  assert.equal(await setSetting("check_updates", false), false);
  assert.equal(file, "{ check_updates: false", "a file the person broke is theirs to fix");
});

test("text size: three choices under Chat (General); Large writes the file and scales the chat to 18 px", async () => {
  file = JSON.stringify({ mine: 1 });
  await loadConfig();
  assert.equal(textScale(), 1, "the default is 16 px");
  const v = settingsView(fakeCx());
  v.section = "general"; // the dialog opens on Bakers
  const el = v.render(fakeCx());
  for (const x of ["small", "default", "large"]) assert.ok(opt(el, "text_size", x), x);
  assert.equal(opt(el, "text_size", "default")._a.bg, "#selected");
  press(opt(el, "text_size", "large"));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(JSON.parse(file), { mine: 1, text_size: "large" });
  assert.equal(textScale(), 18 / 16);
  file = JSON.stringify({ text_size: "huge" });
  await loadConfig();
  assert.equal(textScale(), 1, "a value that is not a choice is the default");
});

test("text size keys: ⌥⌘- and ⌥⌘= step through Small, Default, Large without wrapping; ⌥⌘0 resets", async () => {
  file = JSON.stringify({ mine: 1 });
  await loadConfig();
  assert.equal(await command("text-larger"), true);
  assert.equal(setting("text_size"), "large");
  assert.equal(await command("text-larger"), false, "Large is the end");
  assert.equal(await command("text-default"), true);
  assert.equal(await command("text-smaller"), true);
  assert.equal(setting("text_size"), "small");
  assert.equal(await command("text-smaller"), false, "Small is the end");
  assert.deepEqual(JSON.parse(file), { mine: 1, text_size: "small" });
});

test("a change keeps the other keys and every view sees it at once", async () => {
  file = JSON.stringify({ mine: 1 });
  await loadConfig();
  const v = settingsView(fakeCx());
  v.section = "general"; // the dialog opens on Bakers
  let el = v.render(fakeCx());
  assert.equal(opt(el, "status_row", "show")._a.bg, "#selected");
  press(opt(el, "status_row", "hide"));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(JSON.parse(file), { mine: 1, status_row: "hide" });
  assert.equal(setting("status_row"), "hide");
  assert.ok(
    log.shared.some(([k]) => k === KEY_CONFIG),
    "shared, so the other copies redraw",
  );
  el = v.render(fakeCx());
  assert.equal(opt(el, "status_row", "hide")._a.bg, "#selected");
  // Someone else changed the file meanwhile: the write is not lost, it is done on the new file.
  file = JSON.stringify({ mine: 2 });
  assert.equal(await setSetting("remote_helper", "never"), true);
  assert.deepEqual(JSON.parse(file), { mine: 2, remote_helper: "never" });
});

test("the screen: three settings, each with its two choices, reachable with the keyboard", async () => {
  await loadConfig();
  const v = settingsView(fakeCx());
  const stops = [];
  for (const [sec, k, a, b] of [
    ["updates", "check_updates", "on", "off"],
    ["general", "status_row", "show", "hide"],
    ["general", "remote_helper", "ask", "never"],
  ]) {
    v.section = sec;
    const el = v.render(fakeCx());
    assert.match(textOf(el), new RegExp(SETTINGS.find((s) => s.key === k).title));
    for (const x of [a, b]) {
      const o = opt(el, k, x);
      assert.ok(o, `${k} ${x}`);
      assert.equal(typeof o._a.tab_index, "number", "a tab stop");
      assert.ok(o._h.on_key_down, "Enter or Space picks it");
      if (sec === "general") stops.push(o._a.tab_index);
    }
  }
  assert.deepEqual(
    [...stops].sort((x, y) => x - y),
    stops,
    "Tab goes top to bottom",
  );
  // Space on Off.
  v.section = "updates";
  const o = opt(v.render(fakeCx()), "check_updates", "off");
  const cx = fakeCx();
  o._h.on_key_down({ key: "space", modifiers: {} }, cx);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(JSON.parse(file).check_updates, false);
});

// Experimental (Task 26): Asks and the chat view, a switch each, off as shipped.
test("Experimental: both switches with their lines, off as shipped; a click, Enter and Space flip and save them", async () => {
  Object.assign(DEFAULTS, shippedDefaults); // as shipped, not the test world
  file = JSON.stringify({ mine: 1 });
  await loadConfig();
  const v = settingsView(fakeCx());
  v.section = "experimental";
  const sw = (key) => byId(v.render(fakeCx()), `set-${key}-switch`);
  const el = v.render(fakeCx());
  assert.ok(
    nodes(el).some((n) => n.kids?.[0] === "EXPERIMENTAL"),
    "the heading",
  );
  const text = textOf(byId(el, "settings-root"));
  assert.match(text, /Asks \(experimental\)/);
  assert.ok(
    text.includes(
      "Answer the agents' questions and approvals as cards in the Bakery. To do this it reads the agent's terminal screen, which can break when the agent's screen changes.",
    ),
  );
  assert.match(text, /Chat view \(experimental\)/);
  assert.ok(
    text.includes(
      "Show a run as a chat instead of its terminal, with question cards, and the Resources window. To do this it reads the agent's transcript and screen, which can break when the agent changes them.",
    ),
  );
  for (const key of ["experimental_asks", "experimental_chat"]) {
    const o = sw(key);
    assert.equal(setting(key), false, `${key}: off by default`);
    assert.equal(o._a.role, "switch");
    assert.match(o._a.accessibility_label, /\(experimental\): off$/);
    assert.equal(typeof o._a.tab_index, "number", "a tab stop");
    assert.equal(o._a.bg, "#chrome", "off: the track is empty");
  }
  assert.ok(sw("experimental_asks")._a.tab_index < sw("experimental_chat")._a.tab_index);
  press(sw("experimental_asks"));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(JSON.parse(file), { mine: 1, experimental_asks: true });
  assert.equal(sw("experimental_asks")._a.bg, "#solid", "on: the track fills");
  assert.match(sw("experimental_asks")._a.accessibility_label, /: on$/);
  const cx = fakeCx();
  cx.stop_propagation = () => (cx.stopped = true);
  sw("experimental_chat")._h.on_key_down({ key: "enter", modifiers: {} }, cx);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(cx.stopped, true);
  assert.deepEqual(JSON.parse(file), { mine: 1, experimental_asks: true, experimental_chat: true });
  sw("experimental_chat")._h.on_key_down({ key: "space", modifiers: {} }, fakeCx());
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(JSON.parse(file).experimental_chat, false);
  sw("experimental_asks")._h.on_key_down({ key: "a", modifiers: {} }, fakeCx());
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(JSON.parse(file).experimental_asks, true, "another key does nothing");
});

test("Experimental: a config.json that is not JSON leaves the switches as they are", async () => {
  file = "{ not json";
  await loadConfig();
  const v = settingsView(fakeCx());
  v.section = "experimental";
  press(byId(v.render(fakeCx()), "set-experimental_asks-switch"));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(file, "{ not json");
});

// Laid out as Herdr's own Settings: sections in a sidebar on the left, the chosen one filled; on the right
// UPPERCASE headings, and rows with the title and one line about it on the left, the control on the right.
const NAV = [
  ["bakers", "Bakers"],
  ["voice", "Voice"],
  ["general", "General"],
  ["phone", "Phone page"],
  ["updates", "Updates"],
  ["experimental", "Experimental"],
];
const nodes = (el) => {
  const all = [];
  (function walk(n) {
    if (!n || typeof n !== "object") return;
    all.push(n);
    (n.kids ?? []).forEach(walk);
  })(el);
  return all;
};

test("settings layout: a sidebar with Bakers, Voice, General, Phone page, Updates and Experimental; Bakers is chosen first", async () => {
  await loadConfig();
  const el = settingsView(fakeCx()).render(fakeCx());
  const side = byId(el, "set-nav");
  assert.ok(side, "a sidebar");
  assert.match(textOf(side), /^Bakery Bakers/);
  const stops = [];
  for (const [id, label] of NAV) {
    const r = byId(side, `set-nav-${id}`);
    assert.ok(r, id);
    assert.match(textOf(r), new RegExp(label));
    assert.ok(
      nodes(r).some((n) => n.tag === "svg"),
      `${id} has an icon`,
    );
    assert.equal(
      r._a.bg,
      id === "bakers" ? "#selected" : undefined,
      `${id}: only the chosen row is filled`,
    );
    assert.equal(typeof r._a.tab_index, "number");
    stops.push(r._a.tab_index);
  }
  assert.deepEqual(stops, [1, 2, 3, 4, 5, 6], "the sidebar comes first with Tab");
  const pane = byId(el, "settings-root");
  assert.ok(byId(pane, "set-bakers_scope"), "the Bakers section shows what Tickets lists");
  assert.ok(
    nodes(pane).some((n) => n.kids?.[0] === "TICKETS"),
    "heading TICKETS",
  );
  for (const k of ["status_row", "remote_helper", "phone", "check_updates", "voice_provider"])
    assert.equal(byId(pane, `set-${k}`), null, `${k} is in another section`);
  // General holds the chat, summary and other-machines settings.
  const gen = settingsView(fakeCx());
  gen.section = "general";
  const general = byId(gen.render(fakeCx()), "settings-root");
  assert.ok(byId(general, "set-status_row") && byId(general, "set-remote_helper"));
  for (const h of ["CHAT", "OTHER MACHINES"])
    assert.ok(
      nodes(general).some((n) => n.kids?.[0] === h),
      `heading ${h}`,
    );
});

test("settings layout: a click, Enter or Space on a section shows it; every setting is in one section", async () => {
  await loadConfig();
  const v = settingsView(fakeCx());
  const where = {};
  for (const [id] of NAV) {
    const cx = fakeCx();
    if (id === "updates")
      byId(v.render(cx), `set-nav-${id}`)._h.on_key_down({ key: "enter", modifiers: {} }, cx);
    else byId(v.render(cx), `set-nav-${id}`)._h.on_click({}, cx);
    assert.equal(v.section, id);
    const el = v.render(fakeCx());
    assert.equal(byId(el, `set-nav-${id}`)._a.bg, "#selected");
    for (const key of [...SETTINGS.map((s) => s.key), "summary_model", "phone"])
      if (byId(byId(el, "settings-root"), `set-${key}`)) {
        where[key] ??= [];
        where[key].push(id);
      }
  }
  assert.deepEqual(where, {
    bakers_scope: ["bakers"],
    voice_provider: ["voice"],
    voice_auto: ["voice"],
    text_size: ["general"],
    status_row: ["general"],
    summaries: ["general"],
    remote_helper: ["general"],
    phone: ["phone"],
    check_updates: ["updates"],
    experimental_asks: ["experimental"],
    experimental_chat: ["experimental"],
  });
});

test("settings layout: a row is the title and its line on the left, the control on the right", async () => {
  await loadConfig();
  const v = settingsView(fakeCx());
  v.section = "updates";
  const row = byId(v.render(fakeCx()), "set-check_updates");
  assert.equal(row.tag, "h");
  const [text, control] = row.kids;
  assert.match(textOf(text), /^Check for updates .*api\.github\.com/);
  assert.ok(byId(control, "set-check_updates-on") && byId(control, "set-check_updates-off"));
  assert.ok(
    nodes(byId(v.render(fakeCx()), "settings-root")).some((n) => n.kids?.[0] === "UPDATES"),
  );
});

// The Bakery settings: a dialog over the window, as Herdr's own Settings (dimmed behind it; Esc or a
// click beside it closes it). Not a screen of the stack.
const settingsDialogs = () => log.overlays.filter((o) => o.props?.view === "shell.settings");
function assertDialog(o) {
  assert.equal(o.mod, "bakers");
  assert.equal(o.kind, "dialog", "centered, dims the window, Esc and a click beside it close it");
  assert.equal(o.frame, undefined, "Herdr's frame: rounded corners, shadow, background");
  assert.ok(!o.modal, "a click beside it closes it");
}

test("the sidebar has a Bakery settings row above Settings; it and the key command open the settings dialog", () => {
  const el = make(SideView, fakeCx()).render(fakeCx());
  const ids = el.kids.map((k) => k?._a?.id);
  const at = ids.indexOf("side-bakery");
  assert.ok(at > 0 && at < ids.indexOf("side-settings"), ids.join(","));
  press(byId(el, "side-bakery"));
  assert.equal(settingsDialogs().length, 1);
  assertDialog(settingsDialogs()[0]);
  assert.ok(
    !log.run.some(([n, a]) => n === "layout.select" && a?.child === "settings"),
    "the screen behind stays",
  );
  // Open: the key command replaces it, so there is never a second one.
  command("settings");
  assert.equal(settingsDialogs().length, 2);
  assert.deepEqual(log.closed, ["o1"]);
});

test("the settings dialog: a close button; once closed (Esc, a click beside it, the button) it opens again", () => {
  press(byId(make(SideView, fakeCx()).render(fakeCx()), "side-bakery"));
  fake.props = { view: "settings", overlay: "o1" };
  const v = settingsView(fakeCx());
  const el = v.render(fakeCx());
  assert.equal(byId(el, "over-bar"), null, "no top bar in the dialog");
  press(byId(el, "settings-close"));
  assert.deepEqual(log.closed, ["o1"]);
  v.close(fakeCx());
  command("settings");
  assert.equal(settingsDialogs().length, 2);
  assert.deepEqual(log.closed, ["o1"], "nothing open to replace");
  // Esc or a click beside it: Herdr closes it and the view's close runs; the next opens fresh.
  settingsView(fakeCx()).close(fakeCx());
  press(byId(make(SideView, fakeCx()).render(fakeCx()), "side-bakery"));
  assert.equal(settingsDialogs().length, 3);
  assert.deepEqual(log.closed, ["o1"]);
});

test("a screen saved as the old settings screen shows the chat", () => {
  fake.shared[KEY_SCREEN] = "settings";
  assert.equal(shownScreen(), "chat");
});

test("update line: a newer release shows one line in the sidebar, Copy puts the one-line install on the clipboard", async () => {
  await loadConfig();
  await pollUpdate();
  assert.equal(updateShown()?.latest, "0.9.0");
  const el = make(SideView, fakeCx()).render(fakeCx());
  const line = byId(el, "update-line");
  assert.match(textOf(line), /Flockbook 0\.9\.0 is out/);
  assert.match(textOf(byId(line, "update-copy")), /^Copy install command$/);
  assert.match(textOf(byId(line, "update-dismiss")), /^Not now$/);
  let copied = null;
  const cx = {
    ...fakeCx(),
    write_to_clipboard: (s) => {
      copied = s;
    },
  };
  byId(line, "update-copy")._h.on_click({}, cx);
  assert.equal(copied, ONE_LINE);
  // The settings dialog shows the command itself too.
  const sv = settingsView(fakeCx());
  sv.section = "updates";
  assert.match(textOf(sv.render(fakeCx())), /install\.sh \| sh/);
});

test("update line: Not now hides it for that version (the helper remembers)", async () => {
  await loadConfig();
  await pollUpdate();
  const el = make(SideView, fakeCx()).render(fakeCx());
  byId(el, "update-dismiss")._h.on_click({}, fakeCx());
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(
    log.exec.some(
      ([, a]) => a[0] === "update-check" && a.includes("--dismiss") && a.includes("0.9.0"),
    ),
  );
  assert.equal(updateShown(), null);
  assert.equal(byId(make(SideView, fakeCx()).render(fakeCx()), "update-line"), null);
});

test("update line: nothing for current, offline or an old helper; off asks nothing at all", async () => {
  for (const a of [update("current", "0.8.0"), update("error", null), update("unknown", null)]) {
    reset();
    fake.readText = () => null;
    fake.exec = () => jl(header("update-check"), a, end());
    await loadConfig();
    await pollUpdate();
    assert.equal(updateShown(), null, a.state);
    assert.equal(byId(make(SideView, fakeCx()).render(fakeCx()), "update-line"), null, a.state);
  }
  // A helper that has no update-check (usage error): nothing either.
  reset();
  fake.readText = () => null;
  fake.exec = () =>
    jl(header("x"), { type: "error", code: "usage", message: "commands: …" }, end(false));
  await loadConfig();
  await pollUpdate();
  assert.equal(updateShown(), null);
  // Off: no call to the helper.
  reset();
  fake.readText = () => JSON.stringify({ check_updates: false });
  fake.exec = () => jl(header("update-check"), update("newer"), end());
  await loadConfig();
  await pollUpdate();
  // (A view drawn above may start its own bakers loads: only the helper's update-check counts.)
  assert.equal(log.exec.filter(([, a]) => a[0] === "update-check").length, 0);
  assert.equal(updateShown(), null);
});

test("update line: turning updates off hides the line at once", async () => {
  await loadConfig();
  await pollUpdate();
  assert.ok(updateShown());
  await setSetting("check_updates", false);
  assert.equal(updateShown(), null);
  assert.equal(byId(make(SideView, fakeCx()).render(fakeCx()), "update-line"), null);
});

test("update-check is asked at most once an hour by the mod (the helper keeps it to once a day)", async () => {
  await loadConfig();
  await pollUpdate(1_000_000);
  await pollUpdate(1_000_000 + 60_000);
  assert.equal(log.exec.filter(([, a]) => a[0] === "update-check").length, 1);
  await pollUpdate(1_000_000 + 3_600_000);
  assert.equal(log.exec.filter(([, a]) => a[0] === "update-check").length, 2);
});

test("status row: Show by default, Hide leaves out the context strip above the reply box", async () => {
  const status = { type: "status", tags: [{ kind: "model", text: "Opus 5.5" }] };
  const c = new Composer(fakeCx());
  c.status.set("t1", status);
  await loadConfig();
  assert.ok(byId(c.render(fake.agents[0], t), "ctx-strip"));
  await setSetting("status_row", "hide");
  assert.equal(byId(c.render(fake.agents[0], t), "ctx-strip"), null);
  assert.ok(byId(c.render(fake.agents[0], t), "box"), "the reply box stays");
});

test("every sidecar call names this app's home, so the helper reads the same config.json", async () => {
  await sidecar.feed("t1");
  await sidecar.installHelper("box", "00");
  await sidecar.send("t1", "--home");
  await sidecar.updateCheck();
  for (const [, a] of log.exec) {
    const i = a.lastIndexOf("--home");
    assert.ok(i > 0 && a[i + 1] === HOME, a.join(" "));
  }
  const inst = log.exec[1][1];
  assert.deepEqual(inst.slice(0, 2), ["helper", "install"], "the helper's subcommand stays first");
  const send = log.exec[2][1];
  assert.equal(
    send.lastIndexOf("--home"),
    send.length - 2,
    "last: the helper reads the last --home, not a text that says it",
  );
});

test("helper on other machines, Never: the chat says it is off in one plain line, no install card", async () => {
  fake.spaces = [space("sp1", { machine: "box" })];
  fake.agents = [agent("box/t7", "idle")];
  const OFF =
    "Bakery does not run its helper on other machines. To change it: Bakery settings, Helper on other machines: Ask.";
  fake.exec = (_c, args) =>
    jl(header(args[0]), { type: "error", code: "remote-off", message: OFF }, end(false));
  const cx = fakeCx();
  const v = make(ChatView, cx);
  await cx.settle();
  v.width = 900;
  const text = textOf(v.render(cx));
  assert.match(text, /Bakery does not run its helper on other machines/);
  assert.match(text, /Bakery settings/);
  assert.doesNotMatch(text, /Install/);
  assert.ok(!log.exec.some(([, a]) => a[0] === "helper"));
});

test("helper on other machines, Never: the tab menu has no Remove helper", async () => {
  fake.spaces = [space("sp1", { machine: "box", tabs: [{ id: "a", active: true }] })];
  fake.agents = [agent("box/t7", "idle", { tab: "a" })];
  const tab = fake.spaces[0].tabs[0];
  await loadConfig();
  assert.ok(
    tabItems(tab, { agent: fake.agents[0], list: [tab] }).some(
      (i) => i?.act === "shell.remove-helper",
    ),
  );
  await setSetting("remote_helper", "never");
  const items = tabItems(tab, { agent: fake.agents[0], list: [tab] });
  assert.ok(!items.some((i) => i?.act === "shell.remove-helper"));
  // It says how to remove it instead, and takes you there.
  const hint = items.find((i) => i?.act === "shell.settings");
  assert.match(hint.label, /choose Ask in Bakery settings first/);
  act(hint);
  assert.equal(log.overlays.at(-1)?.props?.view, "shell.settings", "the settings dialog");
  assertDialog(log.overlays.at(-1));
});

test("sidebar hidden: a small dot on the top bar's sidebar button, until the sidebar opens or Not now", async () => {
  const dot = () => byId(byId(make(TopView, fakeCx()).render(fakeCx()), "sidebar"), "update-dot");
  await loadConfig();
  fake.shared["bakery.sidebar"] = false;
  assert.equal(dot(), null, "nothing out yet");
  await pollUpdate();
  assert.ok(dot(), "a newer release, sidebar hidden");
  toggleSidebar();
  toggleSidebar(); // opened, then hidden again: seen
  assert.equal(dot(), null);
  // A newer one again: the dot is back; the floating sidebar counts as opening it too.
  fake.shared["bakery.update"] = update("newer", "0.10.0");
  assert.ok(dot());
  peekAtEdge({ position: { x: 1, y: 300 } });
  assert.equal(dot(), null);
  // Not now hides it as well.
  fake.shared["bakery.update"] = update("newer", "0.11.0");
  fake.shared["bakery.sidebar.peek"] = null;
  assert.ok(dot());
  const el = make(SideView, fakeCx()).render(fakeCx());
  byId(el, "update-dismiss")._h.on_click({}, fakeCx());
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(dot(), null);
});

test("the words: Status row names cost; Never says how to remove a helper", () => {
  const about = Object.fromEntries(SETTINGS.map((s) => [s.key, s.about]));
  assert.match(about.status_row, /model, context, cost, folder and branch/);
  assert.match(about.remote_helper, /To remove a helper that is already there, choose Ask first\./);
});

test("a release that comes out while the sidebar is open gets no dot when it is hidden later", async () => {
  await loadConfig();
  fake.shared["bakery.sidebar"] = true;
  await pollUpdate();
  make(SideView, fakeCx()).render(fakeCx());
  fake.shared["bakery.sidebar"] = false;
  assert.equal(byId(byId(make(TopView, fakeCx()).render(fakeCx()), "sidebar"), "update-dot"), null);
});

describe("summary.test.mjs: the settings cases", () => {
  const on = (yes = true) => {
    fake.shared[KEY_CONFIG] = { file: yes ? { summaries: "on" } : {}, bad: false, text: "{}" };
  };
  // A helper with `glance` and `summary`. `answers`: terminal → the helper's line or error for it.
  const helper =
    (lines, answers, commands = ["version", "glance", "summary"]) =>
    (_cmd, argv) => {
      const which = argv[0];
      const body =
        which === "version"
          ? [{ type: "version", commands }]
          : which === "glance"
            ? lines
            : which === "summary"
              ? [answers[argv[2]] ?? { type: "error", code: "summary-failed", message: "no" }]
              : which === "summary-usage"
                ? (answers.usage ?? [])
                : which === "summary-models"
                  ? [
                      answers.models?.[argv[2]] ?? {
                        type: "error",
                        code: "models-failed",
                        message: "no",
                      },
                    ]
                  : [];
      return {
        code: 0,
        stdout: [
          { type: "header", protocol: 1, sidecar: "0.1.0", cmd: which },
          ...body,
          { type: "end", ok: true, ms: 1 },
        ]
          .map((o) => JSON.stringify(o))
          .join("\n"),
      };
    };

  beforeEach(() => {
    reset();
    forgetGlance();
    forgetCommands();
    fake.spaces = [
      space("sp1", {
        name: "shop",
        tabs: [
          { id: "a", status: "done", name: "importer" },
          { id: "b", status: "done", name: "docs" },
        ],
      }),
    ];
    fake.agents = [
      agent("t1", "done", { tab: "a", tab_name: "importer" }),
      agent("t2", "done", { tab: "b", tab_name: "docs" }),
    ];
  });

  test("summaries: off by default; the setting says what is sent and where", () => {
    assert.equal(setting("summaries"), "off");
    const s = SETTINGS.find((x) => x.key === "summaries");
    assert.deepEqual(
      s.choices.map((c) => c[0]),
      ["off", "on"],
    );
    assert.match(
      s.about,
      /A model writes two lines about an agent's last turn, for the chat's Since you left card\. Off: nothing is sent to a model\./,
    );
    const by = SETTINGS.find((x) => x.key === "summary_by");
    assert.equal(setting("summary_by"), "own");
    assert.match(by.notes.own, /A turn goes only where that conversation already goes/);
    assert.match(by.notes.codex, /The turns of other agents go to Codex's provider too/);
    const v = settingsView(fakeCx());
    v.section = "general"; // the dialog opens on Bakers
    const el = v.render(fakeCx());
    assert.match(textOf(byId(el, "set-summaries")), /Summaries/);
    assert.equal(byId(el, "set-summaries-off")._a.bg, "#selected");
    // Off: the rows for the program and the model are not there.
    assert.equal(byId(el, "set-summary_by"), null);
    assert.equal(byId(el, "set-summary_model"), null);
    on();
    const shown = v.render(fakeCx());
    assert.match(
      textOf(byId(shown, "set-summaries")),
      /the end of its last turn and your message that started it go to the model\. A model can be wrong; the line from the log stays on the card\./,
    );
    assert.match(
      textOf(byId(shown, "set-summary_by")),
      /Written by .*Each agent's own Claude Code Codex pi .*Other agents get no summary\./,
    );
    assert.equal(
      byId(shown, "set-summary_model"),
      null,
      "each agent's own program runs its default model",
    );
  });

  test("settings: the chosen program's models are listed under the field; a click or a typed name sets the model", async () => {
    const models = {
      type: "models",
      by: "pi",
      source: "program",
      models: Array.from({ length: 11 }, (_, i) => ({ id: `go/m${i}`, note: "1M context" })).concat(
        [{ id: "go/glm-flash", note: "262K context" }],
      ),
    };
    fake.exec = helper([], { models: { pi: models } }, [
      "version",
      "glance",
      "summary",
      "summary-models",
    ]);
    let file = JSON.stringify({ summaries: "on", summary_by: "pi" });
    fake.readText = (p) => (p.endsWith("/flockbook/config.json") ? file : null);
    fake.writeText = (p, text) => {
      if (p.endsWith("/flockbook/config.json")) file = text;
      return null;
    };
    const cx = fakeCx();
    const v = settingsView(cx);
    v.section = "general"; // the dialog opens on Bakers
    await cx.settle();
    let el = v.render(fakeCx());
    assert.equal(byId(el, "set-summary_by-pi")._a.bg, "#selected");
    assert.match(textOf(byId(el, "set-summary_by")), /pi writes for every agent/);
    const row = () => textOf(byId(el, "set-summary_model"));
    assert.match(row(), /Default the model pi uses by default go\/m0 1M context/);
    assert.match(row(), /4 more\. Type a part of a name to see fewer\. From pi --list-models\./);
    assert.equal(byId(el, "set-model-default")._a.bg, "#selected");
    // Typing narrows the list.
    v.model.set_value("glm");
    el = v.render(fakeCx());
    assert.match(row(), /go\/glm-flash 262K context/);
    assert.doesNotMatch(row(), /go\/m0/);
    // A click sets it.
    const c2 = fakeCx();
    byId(el, "set-model-0")._h.on_click({}, c2);
    await c2.settle();
    assert.equal(setting("summary_model"), "go/glm-flash");
    assert.equal(v.model.value(), "go/glm-flash");
    el = v.render(fakeCx());
    assert.equal(byId(el, "set-model-default")._a.bg, undefined);
    assert.match(row(), /go\/m0/, "the saved name in the field: the whole list again");
    // Another program: the model of the one before is dropped, and that program's list is asked.
    const c3 = fakeCx();
    byId(el, "set-summary_by-codex")._h.on_click({}, c3);
    await c3.settle();
    assert.deepEqual(
      [setting("summary_by"), setting("summary_model"), v.model.value()],
      ["codex", "", ""],
    );
    el = v.render(fakeCx());
    assert.match(
      row(),
      /Empty: the model Codex uses by default\. The list of models could not be read\./,
    );
    // Each agent's own: no model row.
    const c4 = fakeCx();
    byId(el, "set-summary_by-own")._h.on_click({}, c4);
    await c4.settle();
    assert.equal(byId(v.render(fakeCx()), "set-summary_model"), null);
  });

  test("settings: with Summaries on, a line says how often a model ran and how much text went", async () => {
    const use = (since, runs, failed, sent, got) => ({
      type: "summary-usage",
      since,
      runs,
      failed,
      sent,
      got,
      ms: 1000 * runs,
    });
    assert.equal(usageText(null), "");
    assert.equal(
      usageText({ today: use(2, 0, 0, 0, 0), week: use(1, 0, 0, 0, 0) }),
      "No model ran for a summary in the last 7 days.",
    );
    fake.exec = helper([], { usage: [use(2, 42, 1, 96321, 5149), use(1, 210, 0, 512000, 1)] }, [
      "version",
      "glance",
      "summary",
      "summary-usage",
    ]);
    const file = JSON.stringify({ summaries: "on" });
    fake.readText = (p) => (p.endsWith("/flockbook/config.json") ? file : null);
    const cx = fakeCx();
    const v = settingsView(cx);
    v.section = "general"; // the dialog opens on Bakers
    await cx.settle();
    assert.match(
      textOf(byId(v.render(fakeCx()), "set-summaries")),
      /stays on the card\. Today: 42 runs of a model \(1 failed\), about 96,000 characters sent and 5,100 back\. Last 7 days: 210 runs of a model, about 512,000 characters sent and 1 back\./,
    );
    const asked = log.exec.find((e) => e[1][0] === "summary-usage")[1];
    assert.deepEqual(
      [asked[1], asked[3], asked[5], Number(asked[4]) - Number(asked[6])],
      ["--cache", "--since", "--since", 6 * 86400000],
      "from this morning, and from 6 days before it",
    );
    // An older helper: no line, and the command is not run.
    reset();
    forgetCommands();
    fake.exec = helper([], {}, ["version", "glance", "summary"]);
    fake.readText = (p) => (p.endsWith("/flockbook/config.json") ? file : null);
    const c2 = fakeCx();
    const v2 = settingsView(c2);
    v2.section = "general"; // the dialog opens on Bakers
    await c2.settle();
    assert.match(textOf(byId(v2.render(fakeCx()), "set-summaries")), /stays on the card\. Off On$/);
    assert.equal(
      log.exec.some((e) => e[1][0] === "summary-usage"),
      false,
    );
  });
});

describe("since-vectors.test.mjs: the settings case", () => {
  const v = JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL(
          "../../fixtures/flockbook-swift-tests/HerdrKitTests/Fixtures/since-vectors.json",
          import.meta.url,
        ),
      ),
      "utf8",
    ),
  );

  test("since vectors: the Summaries settings say the same", () => {
    const s = (k) => SETTINGS.find((x) => x.key === k);
    assert.equal(s("summaries").about, v.texts.summaries_about);
    assert.equal(s("summary_by").about, v.texts.by_about);
    assert.deepEqual(s("summary_by").notes, v.texts.by_notes);
    assert.equal(SUMMARY_BATCH, v.summary_batch);
    for (const [u, want] of v.usage_text) assert.equal(usageText(u), want);
    const src = readFileSync(
      fileURLToPath(new URL("../../../mods/bakers/chat/view/summary-settings.js", import.meta.url)),
      "utf8",
    );
    for (const text of [
      v.texts.summaries_sent,
      v.texts.model_about,
      ...Object.values(v.texts.model_empty),
      ...Object.values(v.texts.model_source),
    ]) {
      assert.ok(src.includes(JSON.stringify(text)), text);
    }
    const card = readFileSync(
      fileURLToPath(new URL("../../../mods/bakers/chat/view/since.js", import.meta.url)),
      "utf8",
    );
    for (const k of ["card_title", "summary_mark", "from_log", "from_log_with_summary", "jump"])
      assert.ok(card.includes(`"${v.texts[k]}"`), k);
    assert.ok(card.includes("`Needs you: ${"), "needs_prefix");
    assert.equal(v.texts.needs_prefix, "Needs you: ");
  });
});
