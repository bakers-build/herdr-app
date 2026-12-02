// project.groups against the legacy sidebar's Projects heading and list (side.js), which the side scenes compare
// only once shell.side draws it (Task 19). Each comparison also records the new side.
import { afterEach, expect, test } from "bun:test";
import { cx, env, flush, mount } from "../../harness";
import { effects, snapshot } from "../../bakery/normalise";
import { cleanup, findId, mountLegacy, scene } from "../../bakery/scenes";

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
    const sc = scene(name);
    const legacy = await play(name, async () => {
      const { view } = await mountLegacy(sc);
      return () => {
        const kids = view.render(cx()).nodes;
        const i = kids.findIndex((k: any) => k.calls?.id?.[0] === "projects");
        return [kids[i - 1], kids[i]];
      };
    });
    cleanup();
    const now = await play(name, async () => {
      sc.setup();
      const view = mount(GroupsView, { view: "project.groups" });
      return () => view.render(cx());
    });
    expect(now).toEqual(legacy);
    expect(now).toMatchSnapshot();
  });
