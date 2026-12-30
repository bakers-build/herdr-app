// The open objects, a tab each: lasting ones and one preview.
import { beforeEach, expect, test } from "bun:test";
import { env, reset, runs } from "../harness";

const opened: any = await import("../../mods/bakers/core/opened.js");
const front: any = await import("../../mods/bakers/core/front.js");
const { define, _resetForTests: emptyRegistry }: any = await import(
  "../../mods/bakers/core/registry.js"
);

const selected: Record<string, string | null> = {};
/** Opens as a module does: notes, selects and shows. */
const open = (kind: string, id: string, as?: string) => {
  opened.noteOpen(kind, id, as);
  selected[kind] = id;
  front.showDetail(kind);
  env.layout.children[0].active = `detail-${kind}`;
};
const kind = (name: string) =>
  define("front.object", name, {
    id: () => selected[name] ?? null,
    label: (id: string) => `<${id}>`,
    open: (id: string, o: any) => open(name, id, o?.as),
    select: (id: string | null) => {
      selected[name] = id;
    },
  });
/** The tabs in short: "A-1", "(A-2)" for the preview, "A-3*" for the one in front. */
const short = () =>
  opened
    .openTabs()
    .map((t: any) => `${t.preview ? `(${t.id})` : t.id}${t.front ? "*" : ""}`)
    .join(" ");
const shown = () =>
  runs()
    .filter(([c, a]: any) => c === "layout.select" && a.stack === "center")
    .map(([, a]: any) => a.child);

beforeEach(() => {
  reset();
  emptyRegistry();
  front._resetForTests();
  selected.a = null;
  selected.b = null;
  kind("a");
  kind("b");
  env.layout = { id: "root", children: [{ id: "center", active: "main", children: [] }] };
});

test("each opened object has a tab until it is closed; one opened again keeps its own", () => {
  expect(opened.openTabs()).toEqual([]);
  open("a", "A-1");
  open("b", "B-1");
  open("a", "A-2");
  expect(short()).toBe("A-1 B-1 A-2*");
  open("a", "A-1");
  expect(short()).toBe("A-1* B-1 A-2");
  expect(opened.openTabs()[0]).toEqual({
    kind: "a",
    id: "A-1",
    label: "<A-1>",
    preview: false,
    front: true,
  });
});

test("the preview is one tab, replaced where it stands", () => {
  open("a", "A-1", "preview");
  open("a", "A-2");
  open("b", "B-1", "preview");
  expect(short()).toBe("(B-1)* A-2");
  open("a", "A-3", "preview");
  expect(short()).toBe("(A-3)* A-2");
});

test("a preview over an object with a tab goes to that tab and leaves both as they are", () => {
  open("a", "A-1");
  open("a", "A-2", "preview");
  open("a", "A-1", "preview");
  expect(short()).toBe("A-1* (A-2)");
});

test("the previewed object opened for good keeps its place; going to its tab changes nothing", () => {
  open("a", "A-1", "preview");
  open("a", "A-2");
  opened.showObject("a", "A-1");
  expect(short()).toBe("(A-1)* A-2");
  open("a", "A-1");
  expect(short()).toBe("A-1* A-2");
  open("a", "A-3", "preview");
  expect(short()).toBe("A-1 A-2 (A-3)*");
});

test("closing the tab in front shows the next one, else the one before, else the terminals", () => {
  open("a", "A-1");
  open("b", "B-1");
  open("a", "A-2");
  opened.showObject("b", "B-1");
  opened.closeObject("b", "B-1");
  expect(short()).toBe("A-1 A-2*");
  expect(selected.b).toBe(null);
  opened.closeObject("a", "A-2");
  expect(short()).toBe("A-1*");
  expect(selected.a).toBe("A-1");
  opened.closeObject("a", "A-1");
  expect(short()).toBe("");
  expect(shown().at(-1)).toBe("main");
  expect(selected.a).toBe(null);
});

test("the neighbour shown keeps being a preview", () => {
  open("a", "A-1");
  open("a", "A-2", "preview");
  opened.showObject("a", "A-1");
  opened.closeObject("a", "A-1");
  expect(short()).toBe("(A-2)*");
});

test("closing a tab behind changes nothing in front, and nothing leads back to its object", () => {
  open("a", "A-1");
  open("a", "A-2");
  open("b", "B-1");
  env.calls.length = 0;
  opened.closeObject("a", "A-2");
  expect(shown()).toEqual([]);
  expect(short()).toBe("A-1 B-1*");
  expect(selected.a).toBe("A-1"); // the last one of its kind that is still open
  opened.closeObject("a", "gone");
  expect(short()).toBe("A-1 B-1*");
});

test("with the terminals in front a closed tab leaves them there", () => {
  open("a", "A-1");
  front.showTerminals();
  env.layout.children[0].active = "main";
  env.calls.length = 0;
  opened.closeObject("a", "A-1");
  expect(shown()).toEqual([]);
  expect(opened.openTabs()).toEqual([]);
  expect(selected.a).toBe(null);
});

test("what an older version had open has its tab; a stored value of another shape has none", () => {
  selected.a = "A-9";
  selected.b = "B-9";
  expect(short()).toBe("A-9 B-9");
  open("a", "A-1", "preview");
  expect(short()).toBe("A-9 B-9 (A-1)*");
  env.shared["bakers.openTabs"] = "x";
  expect(opened.openTabs()).toEqual([]);
  env.shared["bakers.openTabs"] = [{ kind: "gone", id: "1" }, null, { kind: "b", id: "B-1" }];
  expect(short()).toBe("B-1");
});
