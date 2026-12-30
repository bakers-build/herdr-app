import { expect, test } from "bun:test";
import { env, reset } from "../harness";

const herdr: any = await import("../../mods/bakers/core/herdr.js");

const tree = () => ({
  id: "root",
  children: [
    { id: "body", children: [{ id: "main" }, { id: "side", size: { px: 300 } }] },
    { id: "status" },
  ],
});

test("withNode replaces a node in place and keeps the rest", () => {
  const out = herdr.withNode(tree(), { id: "side", hidden: true }, "body", "main");
  expect(out).toEqual({
    id: "root",
    children: [
      { id: "body", children: [{ id: "main" }, { id: "side", hidden: true }] },
      { id: "status" },
    ],
  });
});

test("withNode inserts after a sibling", () => {
  const out = herdr.withNode(tree(), { id: "run" }, "body", "main");
  expect(out.children[0].children.map((c: any) => c.id)).toEqual(["main", "run", "side"]);
  expect(out.children[1]).toEqual({ id: "status" });
});

test("withNode without a sibling puts the node last", () => {
  const out = herdr.withNode(tree(), { id: "run" }, "body", null);
  expect(out.children[0].children.map((c: any) => c.id)).toEqual(["main", "side", "run"]);
  expect(herdr.withNode(tree(), { id: "run" }, "nope", null)).toBe(null);
});

test("withNode gives null without the parent or the sibling", () => {
  expect(herdr.withNode(tree(), { id: "run" }, "nope", "main")).toBe(null);
  expect(herdr.withNode(tree(), { id: "run" }, "body", "nope")).toBe(null);
  expect(herdr.withNode({ id: "root" }, { id: "run" }, "root", "main")).toBe(null);
});

test("withNode leaves its input unchanged", () => {
  const input = tree();
  const node = { id: "run", children: [{ id: "x" }] };
  const out = herdr.withNode(input, node, "body", "main");
  expect(input).toEqual(tree());
  out.children[0].children[1].children.push({ id: "y" });
  expect(node).toEqual({ id: "run", children: [{ id: "x" }] });
});

test("withNode runs without structuredClone, as in Herdr's mod runtime", () => {
  const keep = globalThis.structuredClone;
  // @ts-expect-error Herdr's runtime has none
  globalThis.structuredClone = undefined;
  try {
    const out = herdr.withNode(tree(), { id: "run" }, "body", "main");
    expect(out.children[0].children.map((c: any) => c.id)).toEqual(["main", "run", "side"]);
  } finally {
    globalThis.structuredClone = keep;
  }
});

test("withoutNode removes a node anywhere and leaves its input unchanged", () => {
  const input = tree();
  const out = herdr.withoutNode(input, "side");
  expect(out.children[0].children).toEqual([{ id: "main" }]);
  expect(input).toEqual(tree());
});

test("withoutNode gives an equal copy when the node is absent", () => {
  const input = tree();
  const out = herdr.withoutNode(input, "nope");
  expect(out).toEqual(tree());
  expect(out).not.toBe(input);
});

// setLayout: the layout tree through `herdr-app do layout.set`, whose argument is one string and so
// has no nesting limit.

const said = (code: number, stdout = "", stderr = "") => ({ code, stdout, stderr });
const called = () => env.calls.filter((c) => c.fn === "exec").map((c) => c.args[0]);
const cannotStart = (cmd: string) =>
  new Error(`cannot run ${cmd}: No such file or directory (os error 2)`);

test("setLayout sends the whole tree as one string and gives null when Herdr took it", async () => {
  reset();
  let opts: any;
  env.herdrApp = async (_cmd, _args, o) => {
    opts = o;
    return said(0, '{\n  "ok": true\n}\n');
  };
  let deep: any = { id: "leaf" };
  for (let i = 0; i < 20; i++) deep = { id: `n${i}`, children: [deep] };
  expect(await herdr.setLayout(deep)).toBe(null);
  expect(env.calls).toEqual([
    {
      fn: "exec",
      args: ["herdr-app", ["do", "layout.set", JSON.stringify({ layout: deep })]],
    },
  ]);
  expect(opts).toEqual({ timeout: 3000 });
});

test("setLayout gives Herdr's own reason: the answer's error, else stderr, else the exit code", async () => {
  reset();
  env.herdrApp = async () => said(1, '{"error":"layout: missing field `type`"}');
  expect(await herdr.setLayout({})).toBe("layout: missing field `type`");
  env.herdrApp = async () => said(2, "", "herdr-app: no Herdr window at /x/herdr-app.sock\n");
  expect(await herdr.setLayout({})).toBe("herdr-app: no Herdr window at /x/herdr-app.sock");
  env.herdrApp = async () => said(3, "not json");
  expect(await herdr.setLayout({})).toBe("herdr-app exited with 3");
  expect(called()).toEqual(["herdr-app", "herdr-app", "herdr-app"]);
});

test("setLayout gives the timeout and does not start the command again", async () => {
  reset();
  env.herdrApp = async () => {
    throw new Error("herdr-app took longer than 3 s and was stopped");
  };
  expect(await herdr.setLayout({})).toBe("herdr-app took longer than 3 s and was stopped");
  expect(called()).toEqual(["herdr-app"]);
});

test("without herdr-app on the PATH setLayout uses the one in ~/.local/bin", async () => {
  reset();
  env.herdrApp = async (cmd) => {
    if (cmd === "herdr-app") throw cannotStart(cmd);
    return said(0, '{"ok":true}');
  };
  expect(await herdr.setLayout({})).toBe(null);
  expect(called()).toEqual(["herdr-app", "/home/dev/.local/bin/herdr-app"]);
});

test("without herdr-app anywhere setLayout says it could not be run", async () => {
  reset();
  env.herdrApp = async (cmd) => {
    throw cannotStart(cmd);
  };
  expect(await herdr.setLayout({})).toBe(
    "cannot run herdr-app: No such file or directory (os error 2)",
  );
  expect(called()).toEqual(["herdr-app", "/home/dev/.local/bin/herdr-app"]);
});

test("showPanel remembers the child asked for", () => {
  reset();
  expect(herdr.lastShown()).toBe(null);
  const before = Date.now();
  herdr.showPanel("files");
  expect(herdr.lastShown().child).toBe("files");
  expect(herdr.lastShown().at).toBeGreaterThanOrEqual(before);
  herdr.showPanel("changes");
  expect(herdr.lastShown().child).toBe("changes");
});

test("panelShows is false while the panel is hidden or on another child", () => {
  reset();
  const body = { id: "panel-body", type: "stack", active: "files", children: [] };
  const panel: any = { id: "panel", children: [body] };
  env.layout = { id: "root", children: [panel] };
  expect(herdr.panelShows("files")).toBe(true);
  expect(herdr.panelShows("changes")).toBe(false);
  panel.hidden = true;
  expect(herdr.panelShows("files")).toBe(false);
  env.layout = { id: "root", children: [] };
  expect(herdr.panelShows("files")).toBe(false);
});
