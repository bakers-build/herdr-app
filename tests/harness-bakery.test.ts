// The common harness runs the Bakery code too: tests/fixtures/bakery.ts gives the legacy tests their old
// vocabulary (fake, log, byId, textOf, world) over it.
import { afterEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as harness from "./harness";
import {
  chatLogOf,
  docOf,
  fake,
  feedOf,
  log,
  reset,
  seedChatLog,
  seedDoc,
  seedFeed,
  unworld,
  useBakery,
  world,
} from "./fixtures/bakery";
import * as bakery from "./fixtures/bakery";

const herdr: any = await import("herdr");
const kit: any = await import("gpui-kit");
const base: any = await import("gpui-base");
const coreApi = await import("../mods/bakers/core/api.js");
const bkApi = await import("../mods/bakery/bk/api.js");
const askApi = await import("../mods/bakers-ask/api.js");

useBakery();
afterEach(unworld);

test("fake is the harness env and log records what legacy tests read", () => {
  expect(fake).toBe(harness.env);
  expect(log).toBe(harness.env.log);
  herdr.run("tab.select", { id: "x" });
  expect(log.run).toEqual([["tab.select", { id: "x" }]]);
  expect(harness.env.calls).toContainEqual({ fn: "run", args: ["tab.select", { id: "x" }] });
});

test("reset clears every field a test added to fake", () => {
  (fake as any).sendResult = 1;
  reset();
  expect("sendResult" in fake).toBe(false);
});

test("an element shows the legacy stub's view", () => {
  const f = () => {};
  const d = kit.div().id("x").w(10).on_click(f).child("a");
  expect(d.tag).toBe("div");
  expect(d.kids).toEqual(["a"]);
  expect(d._a.id).toBe("x");
  expect(d._a.w).toBe(10);
  expect(d._h.on_click).toBe(f);
  expect(kit.svg("p.svg")._a.path).toBe("p.svg");
  const md = base.TextView.markdown("m", "t");
  expect(md.tag).toBe("md");
  expect(md._a.text).toBe("t");
  expect(base.h_flex().on_mouse_down("right", f)._h.on_mouse_down_right).toBe(f);
  // The last call wins, whatever button came between, as in the legacy stub.
  const [f1, f2, f3] = [() => 1, () => 2, () => 3];
  expect(
    kit.div().on_mouse_up("left", f1).on_mouse_up("right", f2).on_mouse_up("left", f3)._h
      .on_mouse_up,
  ).toBe(f3);
  expect(
    kit.div().on_mouse_down("left", f1).on_mouse_down("middle", f2).on_mouse_down("left", f3)._h
      .on_mouse_down,
  ).toBe(f3);
  const list = base.v_virtual_list(
    "l",
    3,
    [],
    () => "k",
    () => null,
  );
  expect(list).toBe(bakery.lastList);
  expect(list.tag).toBe("vl");
  expect(list._args.n).toBe(3);
});

test("a keyed window opens where that key's window was", () => {
  herdr.openOverlay({ key: "k", at: { x: 1, y: 2 }, width: 10, height: 20 });
  herdr.openOverlay({ key: "k", at: { x: 9, y: 9 }, width: 10, height: 20 });
  expect(log.shown[1].at).toEqual({ x: 1, y: 2 });
  expect(log.overlays.length).toBe(2);
});

test("an overlay is o1 after the Bakery reset, as in the legacy stub, and overlay-N in the harness", () => {
  expect(herdr.openOverlay({})).toBe("o1");
  expect(herdr.openOverlay({})).toBe("o1");
  harness.reset();
  expect(herdr.openOverlay({})).toBe("overlay-1");
  expect(herdr.openOverlay({})).toBe("overlay-2");
});

test("a fake that throws makes exec, hc and writeTextFile reject, as the legacy async stubs did", async () => {
  fake.exec = () => {
    throw new Error("exec boom");
  };
  fake.writeText = () => {
    throw new Error("write boom");
  };
  const calls = [herdr.exec("x", []), herdr.hc(["y"]), herdr.writeTextFile("/p", "t", null)];
  await expect(calls[0]).rejects.toThrow("exec boom");
  await expect(calls[1]).rejects.toThrow("exec boom");
  await expect(calls[2]).rejects.toThrow("write boom");
});

test("no exec at all (fake.exec = null) answers 127 on exec and hc, as the legacy stub did", async () => {
  fake.exec = null;
  const none = { code: 127, stdout: "", stderr: "no exec in tests" };
  expect(await herdr.exec("x", [])).toEqual(none);
  expect(await herdr.hc(["y"])).toEqual(none);
});

test("a fake's promise comes back as it is, with no extra tick", () => {
  const p = Promise.resolve({ code: 0, stdout: "", stderr: "" });
  fake.exec = () => p;
  fake.writeText = () => p;
  expect(herdr.exec("x", [])).toBe(p);
  expect(herdr.hc(["y"])).toBe(p);
  expect(herdr.writeTextFile("/p", "t", null)).toBe(p);
});

test("deliver hands one key command to every waiting copy", async () => {
  fake.commands = ["queued"];
  expect(await herdr.nextCommand()).toBe("queued");
  const a = herdr.nextCommand();
  const b = herdr.nextCommand();
  harness.deliver("x");
  expect(await a).toBe("x");
  expect(await b).toBe("x");
});

test("the theme answers token names, with the legacy # prefix after the Bakery reset", () => {
  harness.reset();
  expect(herdr.theme().primary).toBe("primary");
  reset();
  expect(herdr.theme().primary).toBe("#primary");
});

const route = () => ({ data: { id: "u1", type: "node--ticket", attributes: {} } });
const auths = () => log.exec.filter((e: any) => e[0] === "bakers" && e[1][0] === "auth").length;
const readAll = () =>
  Promise.all([
    coreApi.read("node", "ticket", "u1"),
    bkApi.read("node", "ticket", "u1"),
    askApi.read("node", "ticket", "u1"),
  ]);

test("world resets all three api caches: a token cached in one test", async () => {
  world(route);
  await readAll();
  expect(auths()).toBe(3);
});

test("world resets all three api caches: is gone in the next", async () => {
  world(route);
  await readAll();
  expect(auths()).toBe(3);
});

test("world resets all three api caches within one test", async () => {
  world(route);
  await readAll();
  world(route);
  await readAll();
  expect(auths()).toBe(6);
});

test("unworld drops the core token world() cached", async () => {
  world(route);
  await coreApi.read("node", "ticket", "u1");
  unworld();
  fake.fetch = async () => ({ ok: true, status: 200, json: async () => route() });
  await coreApi.read("node", "ticket", "u1");
  expect(auths()).toBe(2);
});

test("unworld restores the harness's fetch", async () => {
  world(route);
  unworld();
  await globalThis.fetch("https://x.test/").catch(() => null);
  expect(harness.env.calls).toContainEqual({ fn: "fetch", args: ["https://x.test/", "GET"] });
});

test("seedFeed, seedChatLog and seedDoc write the shared keys the legacy code reads", () => {
  seedFeed("mine", { rows: [1] });
  seedFeed("all", { rows: [2] });
  seedChatLog({ id: "c" });
  seedDoc({ id: "d" });
  expect(fake.shared["bakers.tickets"]).toEqual({ rows: [1] });
  expect(fake.shared["bakers.tickets.all"]).toEqual({ rows: [2] });
  expect(fake.shared["bakers.chat.log"]).toEqual({ id: "c" });
  expect(fake.shared["bakers.ticket.doc"]).toEqual({ id: "d" });
  expect(feedOf("mine")).toEqual({ rows: [1] });
  expect(feedOf("all")).toEqual({ rows: [2] });
  expect(chatLogOf()).toEqual({ id: "c" });
  expect(docOf()).toEqual({ id: "d" });
  seedFeed("mine", undefined);
  expect("bakers.tickets" in fake.shared).toBe(false);
});

// The harness serves gpui-kit and gpui-base from fakes, so a name imported from the wrong module passes
// here and fails in the app ("Could not find export 'Input' in module 'gpui-kit'").
test("every name a mods/bakers file imports from gpui-kit or gpui-base is one that module exports", () => {
  const dts = readFileSync(new URL("../types/gpui-kit.d.ts", import.meta.url), "utf8");
  const exportsOf = (mod: string) => {
    const block = dts.split(`declare module "${mod}" {`)[1].split("\ndeclare module ")[0];
    return new Set(
      [
        ...block.matchAll(
          /^ {2}export (?:abstract )?(?:const|function|class|let|namespace) (\w+)/gm,
        ),
      ].map((m) => m[1]),
    );
  };
  const exported: Record<string, Set<string>> = {
    "gpui-kit": exportsOf("gpui-kit"),
    "gpui-base": exportsOf("gpui-base"),
  };
  expect(exported["gpui-kit"].has("div") && !exported["gpui-kit"].has("Input")).toBe(true);
  const dir = new URL("../mods/bakers/", import.meta.url).pathname;
  let seen = 0;
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!f.endsWith(".js")) continue;
    const src = readFileSync(join(dir, f), "utf8");
    for (const [, names, mod] of src.matchAll(
      /import\s*{([^}]*)}\s*from\s*"(gpui-kit|gpui-base)"/g,
    )) {
      for (const n of names
        .split(",")
        .map((s) => s.trim().split(/\s+as\s+/)[0])
        .filter(Boolean)) {
        expect(exported[mod].has(n), `${f}: "${n}" is not exported by ${mod}`).toBe(true);
        seen++;
      }
    }
  }
  expect(seen).toBeGreaterThan(10);
});

test("a test file that uses the Bakery reset calls useBakery(), so its legacy defaults stay in the file", () => {
  const dir = new URL("./", import.meta.url).pathname;
  const bad: string[] = [];
  let users = 0;
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!/\.test\.(ts|mjs|js)$/.test(f)) continue;
    const src = readFileSync(join(dir, f), "utf8");
    const uses = [
      ...src.matchAll(/import\s*{([^}]*)}\s*from\s*"[^"]*fixtures\/bakery(?:\.ts)?"/g),
    ].some(([, names]) => /\b(reset|useBakery)\b/.test(names));
    if (!uses) continue;
    users++;
    if (!/^useBakery\(\);$/m.test(src)) bad.push(f);
  }
  expect(bad).toEqual([]);
  expect(users).toBeGreaterThan(0);
});
