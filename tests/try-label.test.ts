import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env, load, mount, reset, texts } from "./harness";

const { bakersLayout } = await import("../scripts/layout.js");
const { addLabel, withLabel } = await import("../scripts/try/label");

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const label = { branch: "feat/x", commit: "a1b2c3d" };
const bar = (commit = label.commit) => ({
  id: "bakers-try",
  type: "block",
  size: { px: 24 },
  resizable: false,
  content: { mod: "bakers-try", props: { branch: "feat/x", commit } },
});
const child = (node: any, id: string) => node.children.find((c: any) => c.id === id);

let tmp = "";
beforeEach(reset);
afterEach(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = "";
});

test.each(["herdr-main.json", "herdr-main-0.1.21.json"])(
  "the bar is the foot of the work column, all else stays (%s)",
  (name) => {
    const layout = bakersLayout(fixture(name));
    const before = structuredClone(layout);
    const labelled = withLabel(layout, label);
    expect(layout).toEqual(before);
    expect(child(labelled, "work").children.at(-1)).toEqual(bar());
    child(labelled, "work").children.pop();
    expect(labelled).toEqual(before);
  },
);

test("a second label replaces the first", () => {
  const once = withLabel(bakersLayout(fixture("herdr-main.json")), label);
  const twice = withLabel(once, { ...label, commit: "9999999" });
  const work = child(twice, "work").children;
  expect(work.filter((c: any) => c.id === "bakers-try")).toEqual([bar("9999999")]);
});

test("a layout without a work column gets the bar below it, and keeps its window", () => {
  const window = {
    titlebar: "none",
    traffic_lights: [12, 16],
    background: "chrome",
    terminal_padding: [6, 18],
    options: { gaps: { kind: "choice" } },
  };
  const layout = { id: "root", type: "row", ...window, children: [{ id: "main", type: "block" }] };
  const wrapped = {
    id: "bakers-try-root",
    type: "column",
    resizable: false,
    ...window,
    children: [{ id: "root", type: "row", children: layout.children }, bar()],
  };
  expect(withLabel(layout, label)).toEqual(wrapped);
  expect(withLabel(wrapped, { ...label, commit: "9999999" }).children).toEqual([
    wrapped.children[0],
    bar("9999999"),
  ]);
});

test("addLabel installs the mod and labels the bakers layout", async () => {
  tmp = mkdtempSync(join(tmpdir(), "try-label-"));
  mkdirSync(join(tmp, "layouts"));
  const file = join(tmp, "layouts", "bakers.json");
  writeFileSync(file, JSON.stringify(bakersLayout(fixture("herdr-main.json"))));
  await addLabel(tmp, label);
  expect(child(JSON.parse(readFileSync(file, "utf8")), "work").children.at(-1)).toEqual(bar());
  const mod = join(tmp, "mods", "bakers-try");
  expect(JSON.parse(readFileSync(join(mod, "mod.json"), "utf8")).place).toBe("none");
  expect(readFileSync(join(mod, "main.js"), "utf8")).toContain("export default");
});

test("the bar names branch and commit, and the window's title is set once", async () => {
  const View = await load("../scripts/try/label/main.js");
  const view = mount(View, label);
  expect(texts(view.render())).toEqual([
    "TEST WINDOW",
    "feat/x",
    "a1b2c3d",
    "real tickets: changes are real",
  ]);
  view.render();
  const titles = env.calls.filter((c) => c.fn === "setWindowTitle").map((c) => c.args);
  expect(titles).toEqual([["Herdr try: feat/x @ a1b2c3d"]]);
});

test("Herdr also starts a mod outside a layout, without props: no error and no title", async () => {
  const View = await load("../scripts/try/label/main.js");
  env.props = undefined;
  const view = new View();
  view.init(undefined);
  expect(texts(view.render())).toContain("TEST WINDOW");
  expect(env.calls).toEqual([]);
});

test("the props come from Herdr's props(), not from init", async () => {
  const View = await load("../scripts/try/label/main.js");
  env.props = label;
  const view = new View();
  view.init(undefined);
  expect(texts(view.render())).toContain("feat/x");
});
