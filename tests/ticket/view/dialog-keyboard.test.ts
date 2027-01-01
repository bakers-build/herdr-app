// The keyboard of a dialog: Esc and Enter close it without a write, also while it loads; its first field
// has the keyboard once it is drawn. And the fields a caller gives its overlay.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../../fixtures/shop";
import { cx, env, find, flush, key, load, mount, reset } from "../../harness";

const { define } = await import("../../../mods/bakers/core/registry.js");
const { openForm } = await import("../../../mods/bakers/ui/form/dialog.js");

let sent = 0;
const form = {
  kind: "dialog",
  title: "Text",
  fields: [{ name: "body", type: "textarea", value: "x" }],
  keep: "Cancel",
  submit: "Save",
  steps: [{ run: async () => void sent++ }],
};

beforeEach(async () => {
  reset();
  resetMod();
  activeSpace();
  backend();
  await load("bakers/main.js");
  sent = 0;
  define("form", "test-text", { build: () => form });
  // Only a build that answers later, with nothing known to draw from, has a loading frame.
  define("form", "test-later", { build: async () => form });
});

const open = async (name: string) =>
  mount(await load("bakers/main.js"), { overlay: "overlay-7", view: "dialog", form: name });
const closed = () => env.calls.some((c) => c.fn === "closeOverlay" && c.args[0] === "overlay-7");

for (const [keystroke, closes] of [
  ["escape", true],
  ["enter", true],
  ["cmd-enter", false],
] as const)
  test(`${keystroke} ${closes ? "closes" : "leaves"} a dialog and writes nothing`, async () => {
    const copy = await open("test-text");
    key(copy.render(), keystroke);
    await flush();
    expect(sent).toBe(0);
    expect(closed()).toBe(closes);
  });

test("Esc closes a dialog that still loads", async () => {
  const copy = await open("test-later");
  key(copy.render(), "escape");
  expect(closed()).toBe(true);
});

test("openForm passes per-call overlay fields, such as the width", () => {
  openForm("freeze", { ticket: "SHOP-41" }, { width: 640 });
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  expect(spec).toMatchObject({
    props: { view: "dialog", form: "freeze", ticket: "SHOP-41" },
    kind: "dialog",
    modal: true,
    width: 640,
  });
});

// HERDRAPP-21: the loading frame takes the keyboard on its first layout, the ready frame gives it
// to the first field on its own first layout.
test("a dialog takes the keyboard on its loading layout, then its field on the ready layout", async () => {
  const copy = await open("test-later");
  copy.inner.handle.focused = false;
  find(copy.render(), "confirm").calls.on_size_change[0]({ width: 460, height: 80 }, cx());
  expect(copy.inner.handle.focused).toBe(true);
  await flush();
  const body = copy.inner.inputs.input("body");
  body.focused = false;
  const size = find(copy.render(), "confirm").calls.on_size_change[0];
  size({ width: 460, height: 240 }, cx());
  expect(body.focused).toBe(true);
  body.focused = false;
  size({ width: 460, height: 260 }, cx());
  expect(body.focused).toBe(false);
});
