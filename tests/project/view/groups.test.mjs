// The sidebar's Projects list (the route project.groups). Copied from the Projects case of
// tests-bakery/top.test.mjs:519-545 (plan map M5, pre-flight 20).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fake, byId, seedFeed, useBakery } from "../../fixtures/bakery.ts";

useBakery();

test("only the shown ticket's row is selected; its project's head only while folded", async () => {
  const { GroupsView } = await import("../../../mods/bakers/project/view/groups.js");
  const tk = (identifier, id, name) => ({
    identifier,
    title: `Title ${identifier}`,
    state: "working",
    project: { id, name },
    labels: [],
    changed: null,
  });
  seedFeed("mine", {
    at: Date.now(),
    rows: [tk("HA-1", "p1", "App"), tk("HA-2", "p1", "App"), tk("OT-1", "p2", "Other")],
  });
  fake.shared["bakers.side.open"] = ["p1", "p2"];
  fake.shared["bakers.detail"] = { identifier: "HA-2", tab: "ticket" };
  const t = new Proxy({}, { get: (_t, k) => `#${String(k)}` });
  const draw = () => ({ kids: new GroupsView().projects(t, () => {}) });
  let el = draw();
  assert.equal(byId(el, "tk-HA-2")._a.bg, "#selected");
  assert.equal(byId(el, "tk-HA-1")._a.bg, undefined);
  assert.equal(byId(el, "tk-OT-1")._a.bg, undefined);
  assert.equal(byId(el, "proj-p1")._a.bg, "#chrome", "unfolded heads are not selected");
  assert.equal(byId(el, "proj-p2")._a.bg, "#chrome");
  fake.shared["bakers.side.open"] = ["p2"];
  el = draw();
  assert.equal(
    byId(el, "proj-p1")._a.bg,
    "#selected",
    "folded: its row is hidden, the head shows it",
  );
  assert.equal(byId(el, "proj-p2")._a.bg, "#chrome");
  assert.equal(byId(el, "tk-HA-2"), null);
});
