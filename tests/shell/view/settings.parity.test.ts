// The Bakery settings dialog (shell.settings) does what settings.js's SettingsView did: its close button, its
// update line (Copy, Not now), a Phone page copy that the update line's Copy replaces. Last, its parts' text
// fields are the dialog copy's own.
import { afterEach, expect, test } from "bun:test";
import {
  InputStub,
  cx,
  env,
  flush,
  hooks,
  hostCall,
  load,
  mount,
  ownerOf,
  texts,
} from "../../harness";
import { effects, snapshot } from "../../bakery/normalise";
import { cleanup, findId, mountLegacy, mountRoute, scene } from "../../bakery/scenes";

afterEach(cleanup);

type Mount = typeof mountLegacy;
const NEWER = {
  type: "update",
  state: "newer",
  current: "0.8.0",
  latest: "0.9.0",
  command: "curl -fsSL https://example.test/install.sh | sh",
};
// The helper's phone line: Tailscale signed in, the page running and Serve set, so the address has a Copy.
const SERVED = {
  type: "phone",
  tailscale: { login: "me@example.com", dns: "box.tail1.ts.net" },
  user: "me@example.com",
  serve: { set: true, url: "https://box.tail1.ts.net/", command: "tailscale serve --bg 8787" },
  qr: null,
  service: { kind: "launchd", state: "running" },
};

/** The dialog on `name` (opened as showSettings records it), then each click by id; the effects and the screen. */
async function play(m: Mount, name: string, clicks: string[]) {
  const { view } = await m(scene(name), () => {
    env.shared["bakery.settings"] = "o1";
    env.shared["bakery.update"] = NEWER;
    env.shared["bakery.update.at"] = Date.now();
    env.shared["bakery.phone"] = { line: SERVED, error: null, at: Date.now() };
  });
  const v = view.inner ?? view.view ?? view;
  const from = env.calls.length;
  // The words on screen after each click.
  const looks: string[][] = [];
  for (const id of clicks) {
    const el = findId(v.render(cx()), id);
    if (!el) throw new Error(`no ${id}`);
    el._h.on_click({}, cx());
    await flush();
    looks.push(texts(v.render(cx())));
  }
  return { effects: effects(env.calls.slice(from)), screen: snapshot(v.render(cx())), looks };
}

type Result = Awaited<ReturnType<typeof play>>;
const CASES: [string, string, string[], (r: Result) => void][] = [
  [
    "the close button closes the dialog and forgets it",
    "settings-bakers",
    ["settings-close"],
    (r) => expect(r.effects.length).toBeGreaterThan(0),
  ],
  [
    "the update line's Copy, then Not now",
    "settings-updates",
    ["update-copy", "update-dismiss"],
    (r) => expect(r.effects.length).toBeGreaterThan(0),
  ],
  [
    "a copied phone address shows Copy again once the update line's Copy ran",
    "settings-phone",
    ["phone-url-copy", "set-nav-updates", "update-copy", "set-nav-phone"],
    (r) => {
      expect(r.looks[0]).toContain("Copied");
      expect(r.looks.at(-1)).not.toContain("Copied");
    },
  ],
];

for (const [name, sc, clicks, check] of CASES)
  test(`${name}, as settings.js`, async () => {
    const old = await play(mountLegacy, sc, clicks);
    check(old);
    cleanup();
    const got = await play(mountRoute, sc, clicks);
    expect(got).toEqual(old);
    expect({ effects: got.effects, last: got.looks.at(-1) }).toMatchSnapshot();
  });

test("the login and model fields belong to the settings dialog's copy", async () => {
  const Bakers = await load("bakers/main.js");
  let d: any;
  await hostCall("dialog", () => {
    d = mount(Bakers, { view: "shell.settings", overlay: "o1" });
  });
  await flush();
  const { views } = d.inner;
  expect(ownerOf(views["phone.section"].login)).toBe("dialog");
  expect(ownerOf(views["chat.summary-settings"].model)).toBe("dialog");
});

// What the dialog does once it has read config.json: the login field, the model field, the redraw, then the
// helper's loads. Recorded in env.calls so that one list holds the order.
async function afterConfig(m: Mount) {
  const set = InputStub.prototype.set_value;
  InputStub.prototype.set_value = function (v: string) {
    env.calls.push({ fn: "set_value", args: [v] });
    set.call(this, v);
  };
  hooks.notify = () => env.calls.push({ fn: "notify", args: [] });
  try {
    await m(scene("settings-bakers"), () => {
      env.readText = async () =>
        JSON.stringify({ summaries: "on", summary_model: "the-model", phone_user: "the-login" });
      env.shared["bakery.settings"] = "o1";
    });
  } finally {
    InputStub.prototype.set_value = set;
    delete hooks.notify;
  }
  return env.calls
    .filter((c) => ["set_value", "notify", "exec", "hc"].includes(c.fn))
    .map((c) => [c.fn, ...c.args]);
}

test("the dialog fills its fields, redraws, then loads, in settings.js's order", async () => {
  const old = await afterConfig(mountLegacy);
  // The three steps are in the list, in this order (the phone poll's exec may come before them).
  const at = (name: string, v?: string) =>
    old.findIndex((c) => c[0] === name && (v === undefined || c[1] === v));
  expect(at("set_value", "the-login")).toBeLessThan(at("set_value", "the-model"));
  expect(at("set_value", "the-model")).toBeLessThan(at("notify", undefined));
  cleanup();
  expect(await afterConfig(mountRoute)).toEqual(old);
});
