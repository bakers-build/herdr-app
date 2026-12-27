// The project in the overlay: read only, with its page on the web.
import { beforeEach, expect, test } from "bun:test";
import { world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { click, env, find, reset, texts, walk } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const projects: any = await import("../../mods/bakers/project/state.js");
const View: any = await import("../../mods/bakers/project/view/detail.js");
const { projectUrl }: any = await import("../../mods/bakers/project/presenter/detail.js");

beforeEach(() => {
  reset();
  resetMod();
});

test("name, workspace, runners, no edit; Open on the web", async () => {
  world();
  await store.load();
  await projects.loadChoices();
  const root = new View.default({ id: "p1", focus() {} }).render();
  expect(texts(find(root, "field-name"))).toEqual(["Name", "acme-shop"]);
  expect(texts(find(root, "field-workspace"))).toEqual(["Workspace", "acme"]);
  expect(texts(find(root, "related-project-runners"))).toContain("cw-framework · acme-shop");
  const ids: string[] = [];
  walk(root, (n) => ids.push(String(n.calls.id?.[0] ?? "")));
  expect(ids.some((id) => id.startsWith("field-input"))).toBe(false);
  click(find(root, "project-web"));
  const open = env.calls
    .filter((c) => c.fn === "exec")
    .at(-1)
    ?.args.slice(0, 2);
  expect(open).toEqual(["open", ["https://bakers.test/acme/project/acmeshop"]]);
});

test("the server's own path of the project wins; without a web address the button is off", async () => {
  expect(
    projectUrl({ path: "/acme/projects/7", key: "X", workspace: null }, "https://b.test"),
  ).toBe("https://b.test/acme/projects/7");
  expect(projectUrl({ path: null, key: null, workspace: null }, "https://b.test")).toBeNull();
  expect(projectUrl({ path: "/x", key: "X", workspace: null }, null)).toBeNull();
});
