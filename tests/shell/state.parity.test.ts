// shell/state's frame functions do what mods/bakery/state.js does: the same calls and the same answers. peekAtEdge
// and showSettings open routes that come later (shell.side: Task 19, shell.settings: Task 16).
import { afterEach, expect, test } from "bun:test";
import { env, flush } from "../harness";
import { effects } from "../bakery/normalise";
import { base, cleanup } from "../bakery/scenes";

const legacy: any = await import("../../mods/bakery/state.js");
const now: any = await import("../../mods/bakers/shell/state.js");

afterEach(cleanup);

const CASES: [string, (m: any) => unknown][] = [
  ["noteWindowHeight", (m) => [m.noteWindowHeight({ height: 700 }, 56), m.noteWindowHeight(null)]],
  [
    "peekClosed and endPeek",
    (m) => {
      env.shared["bakery.sidebar.peek"] = "o4";
      m.peekClosed("o9");
      m.endPeek();
      m.endPeek();
      m.peekClosed("o4");
    },
  ],
  [
    "peekAtEdge away from the edge or with the sidebar shown",
    (m) => {
      m.peekAtEdge({ position: { x: 40 } });
      env.shared["bakery.sidebar"] = true;
      m.peekAtEdge({ position: { x: 1 } });
    },
  ],
  ["toggleSidebar twice", (m) => [m.toggleSidebar(), m.toggleSidebar()]],
  [
    "loadSidebar from the saved layout state",
    async (m) => {
      env.files[`${env.appHome}/layouts/.state/bakery.json`] =
        '{"nodes":{"sidebar":{"hidden":false}}}';
      await m.loadSidebar();
      return m.sidebarShown();
    },
  ],
  [
    "showTab, openTab, showSpace, showAgent",
    (m) => {
      m.showTab(env.spaces[0].tabs[2]);
      m.openTab("sp1", env.spaces[0].tabs[1]);
      m.showSpace("sp1");
      m.showAgent("t9");
    },
  ],
  ["closeTab and closeAgent", (m) => [m.closeTab("tb2"), m.closeAgent({ tab: "tb3" })]],
  [
    "settingsClosed",
    (m) => {
      env.shared["bakery.settings"] = "o3";
      m.settingsClosed("o9");
      m.settingsClosed(null);
      m.settingsClosed("o3");
    },
  ],
  [
    "the tabs, agents and labels",
    (m) => [
      m.activeSpace()?.id,
      m.spaceTabs().map((t: any) => t.id),
      m.activeTab()?.id,
      m.spaceAgents().map((a: any) => a.address),
      m.tabAgents("tb2").map((a: any) => a.address),
      m.currentAgent()?.address,
      m.currentTerminal()?.address,
      env.spaces[0].tabs.map((t: any) => m.tabLabel(t)),
      m.agentName(null),
      m.needing().map((a: any) => a.address),
      m.shownScreen(),
    ],
  ],
];

for (const [name, run] of CASES)
  test(`${name} as state.js`, async () => {
    const side = async (m: any) => {
      base();
      const from = env.calls.length;
      const out = await run(m);
      await flush();
      return { out, effects: effects(env.calls.slice(from)) };
    };
    const old = await side(legacy);
    cleanup();
    const got = await side(now);
    expect(got).toEqual(old);
    expect(got).toMatchSnapshot();
  });

test("watchEdge adds the edge watch; peekAtEdge at the edge opens shell.side as a peek window", async () => {
  base();
  let move: any = null;
  const el = {
    on_mouse_move(f: any) {
      move = f;
      return el;
    },
  };
  expect(now.watchEdge(el)).toBe(el);
  env.shared["bakery.window.height"] = 600;
  const { define } = await import("../../mods/bakers/core/registry.js");
  define("route", "shell.side", { view: class {} });
  move({ position: { x: 2 } });
  expect(env.log.overlays).toEqual([
    {
      mod: "bakers",
      props: { view: "shell.side", peek: true },
      kind: "window",
      frame: "none",
      at: { x: 8, y: 8 },
      width: 260,
      height: 584,
    },
  ]);
  expect(env.shared["bakery.sidebar.peek"]).toBe("o1");
});

test("showSettings reads the file again and replaces an open dialog with shell.settings", async () => {
  base();
  const { define } = await import("../../mods/bakers/core/registry.js");
  define("route", "shell.settings", {
    view: class {},
    open: { kind: "dialog", width: 760, height: 0.8 },
  });
  env.shared["bakery.settings"] = "o2";
  now.showSettings();
  await flush();
  expect(env.log.closed).toEqual(["o2"]);
  expect(env.log.overlays).toEqual([
    { mod: "bakers", props: { view: "shell.settings" }, kind: "dialog", width: 760, height: 0.8 },
  ]);
  expect(env.shared["bakery.settings"]).toBe("o1");
});
