// A dialog sends once however often it is clicked. The status block takes a dialog's write at its
// next tick, so a second click made during the first write can be taken after that one ended.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, read, resetMod } from "../../fixtures/shop";
import {
  asCopy,
  click,
  cx,
  env,
  find,
  findText,
  flush,
  hostCall,
  key,
  load,
  mount,
  reset,
  texts,
  tools,
} from "../../harness";

const { define } = await import("../../../mods/bakers/core/registry.js");
const signals: any = await import("../../../mods/bakers/core/signal.js");

const writes = () => tools().filter(([t]) => !/_(read|list|search)$/.test(t));
const closes = () => env.calls.filter((c) => c.fn === "closeOverlay").length;

beforeEach(() => {
  reset();
  resetMod();
});

/** A dialog in an overlay's copy, with a status block that takes work. */
async function open(props: any, extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ bakers_ticket_update: {}, ...extra });
  const Bakers = await load("bakers/main.js");
  define("form", "test-throws", { build: () => throwsOnce() });
  const copy = asCopy("overlay", () =>
    mount(Bakers, { overlay: "overlay-7", view: "dialog", ticket: "SHOP-41", ...props }),
  );
  await flush();
  await tick();
  env.calls.length = 0;
  return copy;
}

let ran = 0;
/** A form whose validation throws at the first send. */
function throwsOnce() {
  let sends = 0;
  return {
    kind: "dialog",
    title: "Throws",
    fields: [],
    keep: "Cancel",
    submit: "Save",
    validate: () => {
      sends += 1;
      if (sends === 1) throw new Error("broken");
      return null;
    },
    steps: [{ run: async () => void ran++ }],
  };
}

/** The status block's next look. */
async function tick() {
  signals.takeWork(cx());
  await flush();
}

const press = (copy: any) => hostCall("overlay", () => void click(find(copy.render(), "primary")));
const cmdEnter = (copy: any) => hostCall("overlay", () => void key(copy.render(), "cmd-enter"));

/** Holds the answers of `fn` until the returned function is called. */
function hold(fn: "exec" | "fetch") {
  let go = () => {};
  const gate = new Promise<void>((ok) => {
    go = ok;
  });
  const real: any = env[fn];
  (env as any)[fn] = async (...a: any[]) => {
    const r = await real(...a);
    await gate;
    return r;
  };
  return go;
}

test("a second click taken after the first write ended writes once and closes once", async () => {
  const copy = await open({ form: "freeze" });
  const answer = hold("exec");
  await press(copy);
  await tick();
  expect(writes()).toHaveLength(1);
  await press(copy);
  answer();
  await flush();
  await tick();
  expect(writes()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", frozen: true }]]);
  expect(closes()).toBe(1);
});

test("two clicks before the next look and one after closing write once", async () => {
  const copy = await open({ form: "freeze" });
  await press(copy);
  await press(copy);
  await tick();
  await press(copy);
  await tick();
  expect(writes()).toHaveLength(1);
  expect(closes()).toBe(1);
});

test("a second send during the conflict check overwrites nothing; one after the warning does", async () => {
  const before = read.u41.description;
  try {
    const copy = await open({ form: "section", section: "description" });
    read.u41.description = "Someone else rewrote this.";
    copy.inner.inputs.input("body").type("Mine.");
    const answer = hold("fetch");
    await cmdEnter(copy);
    await tick();
    await cmdEnter(copy);
    answer();
    await flush();
    await tick();
    expect(writes()).toEqual([]);
    expect(closes()).toBe(0);
    expect(
      findText(
        copy.render(),
        "A newer description of SHOP-41 arrived since you opened this. cmd-Enter again saves over it.",
      ),
    ).toBeDefined();
    await cmdEnter(copy);
    await tick();
    expect(writes()).toEqual([
      ["bakers_ticket_update", { ticket: "SHOP-41", description: "Mine." }],
    ]);
    expect(closes()).toBe(1);
  } finally {
    read.u41.description = before;
  }
});

test("after a refused write a new click writes again", async () => {
  const copy = await open(
    { form: "freeze" },
    { bakers_ticket_update: new Error("Server said no") },
  );
  await press(copy);
  await tick();
  expect(writes()).toHaveLength(1);
  expect(closes()).toBe(0);
  expect(texts(find(copy.render(), "form-message"))[0]).toContain("Server said no");
  await press(copy);
  await tick();
  expect(writes()).toHaveLength(2);
});

test("after a send that threw a new click sends", async () => {
  ran = 0;
  const copy = await open({ form: "test-throws" });
  await press(copy);
  await tick();
  expect(ran).toBe(0);
  await press(copy);
  await tick();
  expect(ran).toBe(1);
  expect(closes()).toBe(1);
});
