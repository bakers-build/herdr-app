# Complexity and dead-code checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `bun run lint` warns about oversized functions, and dead code fails `bun run check` and the CI job `test`.

**Architecture:** Three Biome rules at level `warn` in `biome.json`. Knip, configured in `knip.jsonc`, runs as `bun run dead-code` inside `check` and as its own step of the CI job `test`. The dead code it finds today is removed in the same change.

**Tech Stack:** Biome 2.6.7, Knip 6.59.0, Bun 1.4.4.

**Spec:** the Design section below; acceptance criteria AC1 to AC6 in the ticket's qualification.

## Design

- **Oversized functions warn.** Cognitive complexity above 20, more than 60 lines, more than 4 parameters. Tests are exempt from the length rule only. Warnings do not change Biome's exit code.
- **Every warning is printed.** Biome shows 20 diagnostics by default and about 45 are expected, so `lint` passes `--max-diagnostics=none`; otherwise an error could be hidden behind the warnings.
- **Dead code fails.** Knip exits 1 on any finding.
- **An export used only in its own file is a finding.** The fix is to drop the word `export`. An export that only a test uses counts as used.
- **Entry files are checked too** (`includeEntryExports`). Without it Knip skips the exports of every script and test, and an unused one added there would pass.
- **Exclusions live in `knip.jsonc`, each with a comment giving the reason.** An exclusion that no longer matches fails too (`treatConfigHintsAsErrors`).
- **Known gap:** `ignoreIssues` works per file, so a new unused export in one of the four excluded files is not reported.
- **Not chosen:** Knip's suppressions file (it hides findings without a reason); `ignoreExportsUsedInFile` (hides the most common finding); Knip as a warning (the ticket wants it to fail).

## Global Constraints

- `knip` is pinned exactly: `"knip": "6.59.0"`, no range; `bun.lock` is committed.
- No function the new rules report is rewritten, no `any` is replaced, no ESLint, no jscpd.
- No behaviour of the mod changes. `mods/` loses only `export` keywords or unreferenced code.
- The CI job keeps the name `test`; its permissions and action pins stay.

## Review Focus

- An unused export added to a script, which is an entry file: must fail. Pinned in Task 2.
- More than 20 warnings and one error: the error must be shown. Pinned in Task 1 through the script's flag.
- A function exactly at a limit: no warning. Pinned in Task 1.
- An export used only through `await import(...)` in a test: must not be reported. Pinned in Task 2 by the clean run.
- A long test function: no length warning, but still a complexity warning. Pinned in Task 1.

---

### Task 1: Biome warns about oversized functions

**Files:**
- Modify: `biome.json`, `package.json` (`lint`)
- Test: `tests/lint-rules.test.ts`

**Interfaces:**
- Consumes: `lint(path, source)` in `tests/lint-rules.test.ts`, returning `{ code, out }`.
- Produces: the script `lint` = `biome lint --max-diagnostics=none .`

- [ ] **Step 1: Write the failing tests** in `tests/lint-rules.test.ts`

```ts
const ifs = (n: number) =>
  `export function f(/** @type {number} */ a) {\n${"  if (a) a++;\n".repeat(n)}  return a;\n}\n`;
const lines = (n: number) =>
  `export function f() {\n  let a = 0;\n${"  a++;\n".repeat(n)}  return a;\n}\n`;
const params = (n: number) =>
  `export function f(${Array.from({ length: n }, (_, i) => `p${i}`)}) {\n  return [${Array.from({ length: n }, (_, i) => `p${i}`)}];\n}\n`;

const limits: [string, string, string][] = [
  ["noExcessiveCognitiveComplexity", ifs(20), ifs(21)],
  ["noExcessiveLinesPerFunction", lines(50), lines(70)],
  ["useMaxParams", params(4), params(5)],
];
for (const [rule, within, over] of limits) {
  test(`${rule} warns over its limit and never fails the lint`, () => {
    expect(lint("mods/bakers/lint-fixture.js", within).out).not.toContain(rule);
    const r = lint("mods/bakers/lint-fixture.js", over);
    expect(r.out).toContain(rule);
    expect(r.code).toBe(0);
  });
}

test("tests may be long, but not complex", () => {
  expect(lint("tests/lint-fixture.ts", lines(70)).out).not.toContain("noExcessiveLinesPerFunction");
  expect(lint("tests/lint-fixture.ts", ifs(21)).out).toContain("noExcessiveCognitiveComplexity");
});

test("biome.json sets the limits and the lint script prints every finding", () => {
  const read = (p: string) => JSON.parse(readFileSync(join(root, p), "utf8"));
  expect(read("biome.json").linter.rules.complexity).toEqual({
    noExcessiveCognitiveComplexity: { level: "warn", options: { maxAllowedComplexity: 20 } },
    noExcessiveLinesPerFunction: { level: "warn", options: { maxLines: 60 } },
    useMaxParams: { level: "warn", options: { max: 4 } },
  });
  expect(read("package.json").scripts.lint).toBe("biome lint --max-diagnostics=none .");
});
```

- [ ] **Step 2: Run** `bun install --frozen-lockfile && bun test tests/lint-rules.test.ts`. Expected: the new tests FAIL (rule names missing), the old ones PASS.
- [ ] **Step 3: Set the rules** in `biome.json` › `linter.rules.complexity` with the values above; in the `tests/**` override set `complexity.noExcessiveLinesPerFunction` to `"off"`. Change the `lint` script.
- [ ] **Step 4: Run** `bun test tests/lint-rules.test.ts && bun run lint`. Expected: PASS, and exit 0 with warnings.
- [ ] **Step 5: Count per rule** for the `coding` comment, split by `mods`, `scripts` and `tests`: `for d in mods scripts tests; do for r in noExcessiveCognitiveComplexity noExcessiveLinesPerFunction useMaxParams; do echo "$d $r $(bunx biome lint --max-diagnostics=none --colors=off --only=complexity/$r $d 2>&1 | grep -c "lint/complexity/$r")"; done; done`. Check one cell by hand against the output: each finding must count once, and tests must show 0 for the length rule (if `--only` ignores the override, count from the full `bun run lint` output instead).
- [ ] **Step 6: Commit** `chore(lint): warn about complex, long and parameter-heavy functions`

### Task 2: Knip fails on dead code

**Files:**
- Create: `knip.jsonc`, `tests/dead-code.test.ts`
- Modify: `package.json`, `bun.lock`, `.github/workflows/ci.yml`, `tests/ci.test.ts`, `tests/ticket/presenter.test.ts`, `tests/ticket/form.test.ts`, and the files with findings (Step 5)

**Interfaces:**
- Consumes: `makeRepo()` from `tests/git-fixture.ts`; `named(name)` in `tests/ci.test.ts`.
- Produces: the script `dead-code` = `knip --tsConfig jsconfig.json`, placed in `check` after `herdr-types` and before `test`; the CI step `Dead code`.

- [ ] **Step 1: Write the failing tests.** `tests/dead-code.test.ts` copies the working tree (`git ls-files -co --exclude-standard`, skipping deleted files) into a `makeRepo()` directory, symlinks `node_modules`, and runs `bun run dead-code` there; `add(path, text)` writes or appends to a file and each test restores it. Timeout 60 s per test.
  - "the repository has no dead code": exit 0.
  - "an unused export fails, in the mod and in a script": append `export const deadFixture = 1;` to `mods/bakers/core/format.js`, then to `scripts/check/hygiene.ts`; each exits 1 and the output contains `deadFixture`.
  - "an unused file fails": `scripts/dead-fixture.ts` with `console.log(1);`; exit 1, output contains `scripts/dead-fixture.ts`.
  - "an unused package fails": `devDependencies["left-pad"] = "1.3.0"` in the copy's `package.json`; exit 1, output contains `left-pad`.

  In `tests/ci.test.ts`, in "the test job checks repo hygiene, the Herdr types and coverage":

```ts
  expect(named("Dead code")?.run).toBe("bun run dead-code");
  expect(pkg.scripts["dead-code"]).toBe("knip --tsConfig jsconfig.json");
  expect(pkg.scripts.check).toContain("bun run dead-code");
  expect(pkg.devDependencies.knip).toMatch(/^\d+\.\d+\.\d+$/);
```

- [ ] **Step 2: Run** `bun test tests/dead-code.test.ts tests/ci.test.ts`. Expected: FAIL (no script `dead-code`).
- [ ] **Step 3: Install and configure.** `bun add --dev --exact knip@6.59.0`; add the script, the `check` entry and the CI step. Start `knip.jsonc` with:

```jsonc
{
  "$schema": "./node_modules/knip/schema-jsonc.json",
  // Scripts and tests need no entry: Knip reads them from package.json, the CI workflow and
  // Bun's test file names.
  "entry": [
    // Herdr loads it (mods/bakers/mod.json lies beside it).
    "mods/bakers/main.js",
    // tests/harness.test.ts loads it by path through load().
    "tests/fixtures/click/main.js"
  ],
  "project": ["mods/**/*.js", "scripts/**/*.{js,ts}", "tests/**/*.{js,ts}"],
  "includeEntryExports": true,
  "treatConfigHintsAsErrors": true,
  // Herdr provides these modules at run time; types/ declares them.
  "ignoreDependencies": ["gpui-kit", "gpui-base", "gpui-shell"],
  "ignoreIssues": {
    // Herdr, or the harness in its place, loads the default export.
    "mods/bakers/main.js": ["exports"],
    "tests/fixtures/click/main.js": ["exports"],
    // The e2e test copies itself into a mod as its main.js: Herdr loads the default export, and
    // its imports resolve only there.
    "tests/e2e/popup-scroll.e2e.test.ts": ["exports", "unresolved"],
    "tests/e2e/thread-modal.e2e.test.ts": ["exports", "unresolved"]
  }
}
```

- [ ] **Step 4: Make the imports readable for Knip.** Replace the template specifiers `` `${P}/…` `` (`tests/ticket/presenter.test.ts`) and `` `${F}/…` `` (`tests/ticket/form.test.ts`) with literal paths and drop the constants `P` and `F`. Knip does not follow computed specifiers.
- [ ] **Step 5: Run** `bun run dead-code` and work through the findings:
  - Used only in its own file: drop `export`.
  - Used nowhere: delete it. Expected: `liveCopy` (`tests/harness.ts`) and `WEB_SOURCE` (`tests/fixtures/web-placement.ts`; its header comment already names the source).
  - Loaded by Herdr, a script, a CI step or a test in a way Knip cannot see: a narrow exclusion in `knip.jsonc` with a reason. Check with `git grep` first.
  - A configuration hint: remove the entry it names.

  Estimate from a static scan, Knip decides: 43 exports, of which 37 only lose `export` (26 in `mods`, 4 in `scripts`, 7 in `tests`), 2 are deleted and 4 are the excluded default exports. No unused file or package is expected. If Knip reports far more (over 80), stop and record it in the ticket before removing anything.
- [ ] **Step 6: Run** `bun run check`. Expected: PASS, Knip without findings.
- [ ] **Step 7: Commit** `chore(ci): fail on unused exports, files and packages`

### Task 3: Documentation

**Files:**
- Modify: `docs/conventions.md`, `README.md` (the list under `bun run check`), the comments above `check` in `justfile` and at the top of `.github/workflows/ci.yml`

- [ ] **Step 1: Write** in `docs/conventions.md`:
  - A row *Function size* after *Lint / format*: the three rules with limits 20, 60 and 4, warnings only, tests exempt from the length rule. Handling: split a function you are changing anyway; where the size is right, `// biome-ignore lint/complexity/<rule>: <reason>`; do not raise a limit for one function.
  - A row *Dead code*: Knip `6.59.0`, `bun run dead-code`, part of `check` and of the CI job `test`, fails on any finding. Handling: delete it, or drop `export` when only its own file uses it; exclude it in `knip.jsonc` with a reason only when something Knip cannot see loads it.
  - *Lint / format*: "a single dev dependency" now speaks of lint and format only. *CI jobs*: add the dead-code check to the steps of `test`.
- [ ] **Step 2: Add** the new check to the README list, the `justfile` comment and the `ci.yml` header.
- [ ] **Step 3: Run** `bun run check`, `bun run lint:ci` (needs Docker) and `git grep -n "dead-code" -- README.md docs/conventions.md .github package.json`. Expected: PASS, and a match in each.
- [ ] **Step 4: Commit** `docs: name the function-size and dead-code checks`

## Acceptance criteria and their proof

| AC | Task | Proof |
|---|---|---|
| AC1 | 1 | `lint-rules.test.ts`: each limit from both sides |
| AC2 | 1 | `lint-rules.test.ts`: exit 0; counts in the `coding` comment |
| AC3 | 2 | `ci.test.ts`: pin and script; `dead-code.test.ts`: clean run |
| AC4 | 2 | `dead-code.test.ts`: export, file and package each fail; `ci.test.ts`: step in CI |
| AC5 | 3 | reading `docs/conventions.md` |
| AC6 | all | `bun run check`, CI job `test` |
