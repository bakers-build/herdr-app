// The parts of the tab bar: what each shows, and that a press on a part inside a tab is not the tab's.
import { beforeEach, expect, test } from "bun:test";
import { click, cx, find, reset, texts, walk } from "../harness";

const { barButton, objectTab, panelButton, terminalTab, windowButtons }: any = await import(
  "../../mods/bakers/shell/components/tabs.js"
);

beforeEach(() => reset());

/** The pictures in a tree, in order. */
function pictures(root: any): unknown[] {
  const out: unknown[] = [];
  walk(root, (n) => {
    if (n.kind === "svg" || n.kind === "image") out.push(n.arg);
  });
  return out;
}
const none = () => {};
const terminal = (o: any = {}) =>
  terminalTab({ id: "t1", label: "zsh", onPress: none, onRelease: none, onMenu: none, ...o });

test("the window's middle button restores a maximized window and maximizes another", () => {
  const middle = (o: any) => windowButtons({ platform: "windows", run: none, ...o })[1];
  expect(pictures(middle({ maximized: true }))).toEqual(["mods/tabs/win-restore.svg"]);
  expect(pictures(middle({ maximized: false }))).toEqual(["mods/tabs/win-max.svg"]);
});

test("on Linux the window's buttons are signs, but for Close", () => {
  const [min, max, close] = windowButtons({ platform: "linux", run: none });
  expect([texts(min), texts(max)]).toEqual([["−"], ["□"]]);
  expect(pictures(close)).toEqual(["mods/pane/close.svg"]);
});

test("each of the window's buttons runs its own command", () => {
  const did: string[] = [];
  for (const b of windowButtons({ platform: "linux", run: (c: string) => did.push(c) })) click(b);
  expect(did).toEqual(["window.minimize", "window.maximize", "window.close"]);
});

test("a dot a module gives a tab stands in place of the one of its status", () => {
  const dots = (root: any) => {
    const out: unknown[] = [];
    walk(root, (n) => {
      if (n.calls.rounded_full) out.push([n.calls.id?.[0], n.calls.bg[0]]);
    });
    return out;
  };
  expect(dots(terminal({ status: "blocked" }))).toEqual([[undefined, "blocked"]]);
  expect(dots(terminal({ status: "done" }))).toEqual([[undefined, "done"]]);
  expect(dots(terminal({ status: "blocked", dot: "accent" }))).toEqual([["dot-t1", "accent"]]);
  expect(dots(terminal({ status: "idle" }))).toEqual([]);
});

test("the spinner turns only while the tab works", () => {
  const spinner = "mods/workspace-chrome/spinner.svg";
  expect(pictures(terminal({ status: "working" }))).toEqual([spinner]);
  for (const status of ["blocked", "done", "idle", null])
    expect(pictures(terminal({ status }))).toEqual([]);
});

test("a program's icon is tinted or shown in its own colors; without one there is none", () => {
  const icon = (program: any) => {
    const [n] = terminal({ program }).nodes;
    return [n.kind, n.arg, n.calls.text_color?.[0]];
  };
  expect(icon({ icon: "a.svg", tint: true })).toEqual(["svg", "a.svg", "muted"]);
  expect(icon({ icon: "a.png" })).toEqual(["image", "a.png", undefined]);
  expect(pictures(terminal({ program: null }))).toEqual([]);
  expect(pictures(terminal({ program: {} }))).toEqual([]);
});

test("a press on a tab's × closes it, and the tab does not hear of it", () => {
  const did: string[] = [];
  const tab = objectTab({
    kind: "thing",
    id: "T1",
    label: "T1",
    onOpen: () => did.push("open"),
    onClose: () => did.push("close"),
  });
  const close = find(tab, "object-thing-T1-close");
  expect(click(close).stopped).toBe(true);
  expect(did).toEqual(["close"]);
  const down = cx();
  close.calls["on_mouse_down:left"][1]({}, down);
  expect(down.stopped).toBe(true);
  click(tab);
  expect(did).toEqual(["close", "open"]);
});

test("a press on a terminal's tab, left or right, does not drag the window", () => {
  const did: string[] = [];
  const tab = terminal({ onPress: () => did.push("press"), onMenu: () => did.push("menu") });
  for (const side of ["left", "right"]) {
    const down = cx();
    tab.calls[`on_mouse_down:${side}`][1]({}, down);
    expect(down.stopped).toBe(true);
  }
  expect(did).toEqual(["press", "menu"]);
});

test("a press on a button of the bar does not drag the window", () => {
  for (const button of [
    barButton("b", "+", none),
    panelButton({ id: "files", label: "Files", on: false, bordered: false, onClick: none }),
  ]) {
    const down = cx();
    button.calls["on_mouse_down:left"][1]({}, down);
    expect(down.stopped).toBe(true);
  }
});
