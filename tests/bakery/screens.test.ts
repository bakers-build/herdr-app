// Every Bakery screen as today's legacy mods draw it, rows included: the golden each bakers route must match
// (compared once the route is registered).
import { afterEach, expect, test } from "bun:test";
import { El } from "../harness";
import { SCENES, cleanup, modernReady, renderLegacy, renderRoute, scene } from "./scenes";
import { snapshot } from "./normalise";

afterEach(cleanup);

for (const s of SCENES)
  test(s.name, async () => {
    const legacy = snapshot(await renderLegacy(s));
    expect(legacy).toMatchSnapshot();
    if (modernReady(s)) expect(snapshot(await renderRoute(s))).toEqual(legacy);
  });

test("the chat snapshot holds its fixture rows", async () => {
  const text = JSON.stringify(snapshot(await renderLegacy(scene("chat"))));
  for (const t of [
    "Run the tests",
    "All 12 pass.",
    "bun run test",
    "Suite",
    "Tests",
    "harness",
    "12",
  ])
    expect(text).toContain(t);
});

test("a changed virtual-list row fails the comparison", () => {
  const list = (text: string) => {
    const root: any = new El("div");
    root.nodes.push(
      new El("v_virtual_list", {
        id: "l",
        n: 1,
        sizes: [20],
        key: () => "r0",
        render: () => [Object.assign(new El("div"), { nodes: [text] })],
      }),
    );
    return root;
  };
  expect(snapshot(list("ORIGINAL ROW"))).not.toEqual(snapshot(list("BROKEN ROW")));
});
