// The sidebar's pure parts (shell/presenter/side.js). Copied from tests-bakery/side-marks.test.mjs (plan map M5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { monogram, tabMarks } from "../../../mods/bakers/shell/presenter/side.js";

const tab = (id, status) => ({ id, status });

test("tab marks: up to 5 shown, else 3 and +N; monograms", () => {
  assert.equal(tabMarks([tab(1, "done"), tab(2, null)]).shown.length, 1);
  const six = tabMarks(Array(6).fill(tab(1, "done")));
  assert.deepEqual([six.shown.length, six.more], [3, 3]);
  assert.equal(monogram("flock book"), "FB");
  assert.equal(monogram("api"), "AP");
});
