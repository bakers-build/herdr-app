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
  for (const t of ["Run the tests", "All 12 pass.", "bun run test"]) expect(text).toContain(t);
  // The table's four cells, each a cell of its own (not a part of another text).
  for (const cell of ["Suite", "Tests", "harness", "12"])
    expect(text).toContain(`"text":"${cell}"`);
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

test("a changed hover, active or focus style fails the comparison", () => {
  const styled = (call: string, bg: string) => {
    const e: any = new El("div");
    e.proxy = e;
    return e[call]((s: any) => s.bg(bg));
  };
  for (const call of ["hover", "active", "focus"]) {
    expect(snapshot(styled(call, "#ffffff"))).toEqual(snapshot(styled(call, "#ffffff")));
    expect(snapshot(styled(call, "#ffffff"))).not.toEqual(snapshot(styled(call, "#ff0000")));
  }
});
