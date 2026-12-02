// The Resources window (resources.panel) does what resources.js's ResourcesView did on the scene `resources`: a
// wider window reopens it in place (refit), a row's "Show in chat" jumps to the chat, Esc closes it. Last, the poll
// task top.js started (resources.poll).
import { afterEach, expect, test } from "bun:test";
import { cx, env, flush } from "../harness";
import { effects } from "../bakery/normalise";
import { base, cleanup, findId, mountLegacy, mountRoute, scene } from "../bakery/scenes";

const legacy: any = await import("../../mods/bakery/resources.js");
const state: any = await import("../../mods/bakers/resources/state.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

afterEach(cleanup);

type Side = { mount: typeof mountLegacy; m: any };
const LEGACY: Side = { mount: mountLegacy, m: legacy };
const NEW: Side = { mount: mountRoute, m: state };

/** The window opened by its own module (its run id), mounted on the scene, then `act` on the view inside. */
async function play(side: Side, act: (v: any) => void | Promise<void>) {
  const { view } = await side.mount(scene("resources"), () => {
    env.shared["bakery.window.width"] = 1000;
    env.shared["bakery.window.height"] = 800;
    side.m.toggleResources();
  });
  await flush();
  const from = env.calls.length;
  await act(view.inner ?? view.view);
  await flush();
  return effects(env.calls.slice(from));
}

const CASES: [string, (v: any) => void | Promise<void>][] = [
  [
    "a wider window reopens it in place, with its dots and groups",
    (v) => {
      env.shared["bakery.window.width"] = 1400;
      v.tick(cx());
    },
  ],
  [
    "a row's Show in chat jumps to the chat",
    (v) => {
      findId(v.render(cx()), "res-r1")._h.on_hover(true, cx());
      findId(v.render(cx()), "res-jump-r1")._h.on_click({}, cx());
    },
  ],
  [
    "Esc closes it",
    (v) => {
      findId(v.render(cx()), "res-root")._h.on_key_down({ key: "escape" }, cx());
    },
  ],
];

for (const [name, act] of CASES)
  test(`${name}, as resources.js`, async () => {
    const old = await play(LEGACY, act);
    cleanup();
    const got = await play(NEW, act);
    expect(old.length).toBeGreaterThan(0);
    expect(got).toEqual(old);
    expect(got).toMatchSnapshot();
  });

// top.js's start: pollResources at once, then every SYNC_MS * 10 (300 * 10).
test("resources.poll reads the shown agent's list now and every 3 s, as top.js's start did", async () => {
  base();
  const task = registry.get("bakery.task", "resources.poll");
  expect([task.every, task.now]).toEqual([3000, true]);
  task.run(cx());
  await flush();
  expect(state.dataFor("t7").items.map((i: any) => i.id)).toEqual(["r1", "r2"]);
});
