// The Resources window (resources.panel) does what resources.js's ResourcesView did on the scene `resources`
// (recorded while it existed): a wider window reopens it in place (refit), a row's "Show in chat" jumps to the
// chat, Esc closes it. Last, the poll task top.js started (resources.poll).
import { afterEach, expect, test } from "bun:test";
import { cx, env, flush } from "../harness";
import { effects } from "../bakery/normalise";
import { base, cleanup, findId, mountRoute, scene } from "../bakery/scenes";

const state: any = await import("../../mods/bakers/resources/state.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

afterEach(cleanup);

/** The window opened by its own module (its run id), mounted on the scene, then `act` on the view inside. */
async function play(act: (v: any) => void | Promise<void>) {
  const { view } = await mountRoute(scene("resources"), () => {
    env.shared["bakery.window.width"] = 1000;
    env.shared["bakery.window.height"] = 800;
    state.toggleResources();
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
    const got = await play(act);
    expect(got.length).toBeGreaterThan(0);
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
