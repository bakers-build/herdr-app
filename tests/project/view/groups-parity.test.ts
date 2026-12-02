// project.groups as the legacy sidebar's Projects heading and list (side.js) drew and did them (recorded while it
// existed); the side scenes draw it inside shell.side.
import { afterEach, expect, test } from "bun:test";
import { cx, env, flush, mount } from "../../harness";
import { effects, snapshot } from "../../bakery/normalise";
import { cleanup, findId, scene } from "../../bakery/scenes";

const { GroupsView } = await import("../../../mods/bakers/project/view/groups.js");

afterEach(cleanup);

/** The effects of a click on `id` in what `draw()` gives, from the click on. */
async function click(draw: () => any, id: string) {
  const from = env.calls.length;
  findId(draw(), id)._h.on_click({ click_count: 1, modifiers: {} }, cx());
  await flush();
  return effects(env.calls.slice(from));
}

/** What a side scene shows and does with its Projects part: the heading and the list, then a fold and a Run. */
async function play(name: string, draw: () => Promise<() => any>) {
  const part = await draw();
  const look = part().map(snapshot);
  const all = () => ({ nodes: part() });
  // A loading or failed list has no rows to click.
  const run = findId(all(), "rnb-HERDRAPP-43") ? await click(all, "rnb-HERDRAPP-43") : null;
  const fold = findId(all(), "proj-p-app") ? await click(all, "proj-p-app") : null;
  return { name, look, run, fold, open: env.shared["bakers.side.open"] };
}

for (const name of ["side", "side-peek", "side-loading", "side-error"])
  test(`project.groups draws and does what the ${name} scene's Projects part did`, async () => {
    const now = await play(name, async () => {
      scene(name).setup();
      await flush(); // a cold scene's first refresh answers (side-error: it fails)
      const view = mount(GroupsView, { view: "project.groups" });
      return () => view.render(cx());
    });
    expect(now).toMatchSnapshot();
  });
