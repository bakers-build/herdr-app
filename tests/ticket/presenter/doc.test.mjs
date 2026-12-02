// What the ticket page summarizes from bakers' comments (ticket/presenter/doc.js). Copied from
// tests-bakery/ticketdoc.test.mjs (plan map M5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mdSections, acsOf, acShort } from "../../../mods/bakers/ticket/presenter/doc.js";

const SUMMARY =
  "### 🎯 Outcome\nFACHPORTAL-1 is qualified.\n\n### ⚠️ Problems\nNone.\n\n### ➡️ Next action\nAnswer the question comment.\n";
const QUAL =
  "## Qualification — handoff v1\n\n### Outcome\nA smoke scenario.\n\n### Acceptance\n- **AC-1** As an operator after a deploy, I want a scenario that opens `/search` and asserts **at least 1** card, so that an empty index fails.\n- **AC-2** As an operator, I want the scenario to need no login (no Drush-ULI step), so that it runs anywhere.\n\nWording tally: 2 derived.\n\n### Out of scope\nReindex.\n";

test("mdSections keys sections by heading without emoji", () => {
  const s = mdSections(SUMMARY);
  assert.equal(s.outcome, "FACHPORTAL-1 is qualified.");
  assert.equal(s["next action"], "Answer the question comment.");
  assert.equal(s.problems, "None.");
});

test("acsOf lists the qualification's acceptance criteria with their ids", () => {
  const acs = acsOf(QUAL);
  assert.deepEqual(
    acs.map((a) => a.id),
    ["AC-1", "AC-2"],
  );
  assert.match(acs[0].text, /^As an operator after a deploy/);
});

test("acShort keeps the wish of a user story, without markup and the reason", () => {
  assert.equal(
    acShort(acsOf(QUAL)[0].text),
    "A scenario that opens /search and asserts at least 1 card",
  );
  assert.equal(acShort("Plain criterion without a story."), "Plain criterion without a story");
});

test("acShort drops a leading 'it' and leaves code at the start as written", () => {
  assert.equal(
    acShort("As a developer, I want it tagged `@post-deploy`, so that MRs skip it."),
    "Tagged @post-deploy",
  );
  assert.equal(
    acShort("As the reviewer, I want `provision_exec('x')` green, so that it is proven."),
    "provision_exec('x') green",
  );
});
