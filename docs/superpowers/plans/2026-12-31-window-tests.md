# Window tests: prepared server and selection Implementation Plan (HERDRAPP-73, part 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A selected window test starts within 30 s on a machine that has run one before.

**Architecture:** `tests/server/prepare.ts` installs and seeds once and commits the container as an image; `startServer` starts a fresh container from it and renews what ages. Herdr's tarballs are kept and checked each run. `tests/e2e/run.ts` takes a file and a name.

**Tech Stack:** Bun 1.4.4, Docker, PHP scripts run by the server's drush. No new dependency.

**Spec:** [2026-12-31-window-tests-design.md](../specs/2026-12-31-window-tests-design.md)

## Global Constraints

- Image `herdr-bakers-server:prepared`; labels `herdr.server-image`, `herdr.seed`.
- Cache: `$HERDR_BUILDS`, else `${XDG_CACHE_HOME:-~/.cache}/herdr-bakers`.
- `.github/workflows/ci.yml` does not change. No window test is removed, skipped or stubbed.
- `bun run check` is green at every commit; line width and style by Biome.

## Review Focus

1. A preparation killed half way: the next run prepares again (Task 2).
2. A prepared server older than an hour: key and leases are fresh (Task 2).
3. A name with brackets, dots or `×`: taken literally (Task 4).
4. A truncated tarball in the cache: downloaded again, not unpacked (Task 3).
5. The server image cannot be pulled (no network): the run fails with Docker's reason, as today (Task 2).

---

### Task 1: Measure before

No file changes. Runs in the container of `tests/shots/Dockerfile` with `docker run --init`, or wherever Xvfb and Bun are.

- [ ] **Step 1:** Run `bun run test:e2e` once to warm the pull, then a second time with `ts`-like timestamps. Note: seconds until the first test
  starts, split into server, Herdr download, window; and the total. Keep the log in `assets-ai/HERDRAPP-73/before.log`.
- [ ] **Step 2:** Note the machine (`nproc`, memory) and the server image's ID beside it: Task 6 measures on the same ones.

### Task 2: The prepared server

**Files:**
- Create: `tests/server/prepare.ts`, `tests/contract/refresh.php`
- Modify: `tests/server/bakers-server.ts`
- Test: `tests/server.test.ts`

**Interfaces:**
- Produces, in `prepare.ts`: `PREPARED = "herdr-bakers-server:prepared"`;
  `seedHash(files?: string[]): string` (default: the four files the spec names);
  `type Stamp = { image: string; seed: string }`;
  `whyPrepare(have: Stamp | null, want: Stamp): string | null`;
  `prepare(o: { name: string; image: string; stamp: Stamp; log(line: string): void }): void`.
- `startServer` keeps its signature and its `Server`.

- [ ] **Step 1: Write the failing tests**

```ts
const want = { image: "sha256:a", seed: "1" };
test("a prepared server is reused only for the same image and seed", () => {
  expect(whyPrepare(want, want)).toBe(null);
  expect(whyPrepare(null, want)).toBe("none yet");
  expect(whyPrepare({ ...want, image: "sha256:b" }, want)).toBe("the server image changed");
  expect(whyPrepare({ ...want, seed: "2" }, want)).toBe("the seed changed");
});
test("the seed's hash follows the content of every file that seeds", () => {
  // two temp files; changing one byte of either changes seedHash([a, b]); the same content gives the same hash
});
```

- [ ] **Step 2:** `bun test tests/server.test.ts`: fails, `whyPrepare` is not exported.
- [ ] **Step 3: `prepare.ts`.** Move the steps from `docker run` to the thread seed out of `startServer`, without the API key. `BASE_URL=http://127.0.0.1:8080`. The container has no
  published port and is named `<name>-prepare`; remove a leftover one first. Last step: `docker commit --change "LABEL herdr.server-image=<id>" --change "LABEL herdr.seed=<hash>"`
  to `PREPARED`, then remove the container, also on failure, and the image that had the tag before (a failure of that is ignored: another run may use it).
- [ ] **Step 4: `startServer`.** `docker pull --platform linux/amd64`, ID by `docker image inspect -f {{.Id}}`, `Stamp` of `PREPARED` from its labels (null when the inspect fails), log the spec's line,
  `prepare` when needed, `docker run` from `PREPARED` with the port and the mount of `settings.sqlite.php`, no salt.
  Then `seed-test-world.sh --dates-only` (skipped with a log line when the script does not contain `--dates-only`), `refresh.php`, `key.php`, read `fixtures.json`, `php -S`, `healthy`.
- [ ] **Step 5: `refresh.php`.** For each `bb_run` in `claimed` or `running` whose `claim_expires_at` is set: request time + 3600, as `seed-test-world.sh` does.
- [ ] **Step 6: Prove it.** `bun run test:contract` twice. Run 1 logs `preparing the server: none yet`, run 2 `reusing the prepared server`, no `site:install`; both green. Then:
  change a comment in `threads.php` → `the seed changed`; undo it. Kill a run during `site:install` → the next one prepares. `docker rmi` the tag → `none yet`.
- [ ] **Step 7: Same start.** `bun test` of the contract prints the seed's open tickets and threads equal in two runs with a `bun run test:e2e writes` between them (it writes threads and runner fields).
- [ ] **Step 8:** `bun run check`, commit `test(server): prepare the bakers server once`.

### Task 3: Herdr once

**Files:**
- Modify: `scripts/check/herdr-check.ts`, `scripts/shots/take.js`
- Test: `tests/herdr-check.test.ts`, `tests/shots-take.test.ts`

**Interfaces:**
- Produces: `Host` gains `cache: string`; `buildsDir(env: Record<string, string | undefined>, home: string): string`. `download` and `downloadCore` keep their signatures.
  File name: `<what>-<version>-<target>.tar.gz`.

- [ ] **Step 1: Write the failing tests**; every existing call of `download*` with a host gets a temp `cache`.

```ts
test("a kept build is not fetched again", ...);        // two downloads, asked has length 1, both binaries run
test("a damaged kept build is fetched again", ...);    // overwrite the file with "x": asked has length 2, the binary runs
test("another version is another file", ...);          // asked holds both URLs
test("a refused download is not kept", ...);           // wrong checksum: rejects, the cache folder is empty
expect(buildsDir({ HERDR_BUILDS: "/b" }, "/h")).toBe("/b");
expect(buildsDir({ XDG_CACHE_HOME: "/c" }, "/h")).toBe("/c/herdr-bakers");
expect(buildsDir({}, "/h")).toBe("/h/.cache/herdr-bakers");
```

- [ ] **Step 2:** `bun test tests/herdr-check.test.ts`: the new tests fail.
- [ ] **Step 3:** Implement in `fetchPinned`: read and check the kept file, else fetch, check, write to `<name>.<pid>` and rename; unpack into a temp directory as today. A cache folder that cannot be written is no error: the
  run goes on without keeping.
- [ ] **Step 4:** `take.js` creates the folder and adds `-v <dir>:<dir> -e HERDR_BUILDS=<dir>`; a test in `tests/shots-take.test.ts` asserts both arguments.
- [ ] **Step 5:** `bun run check`, commit `test(herdr): download the pinned Herdr once`.

### Task 4: Selection

**Files:**
- Create: `tests/e2e/selection.ts`
- Modify: `tests/e2e/run.ts`
- Test: `tests/e2e-selection.test.ts`

**Interfaces:**
- Produces: `selection(args: string[], files: string[]): { files: string[]; name: string | null }` (throws the message for the user);
  `testArgs(s, report: string): string[]` (the arguments after `bun test`); `ranTests(junit: string): number` (tests that were not skipped).

- [ ] **Step 1: Write the failing tests**

```ts
const files = ["app.e2e.test.ts", "layout.e2e.test.ts"];
expect(selection([], files)).toEqual({ files, name: null });
for (const f of ["layout", "layout.e2e.test.ts", "tests/e2e/layout.e2e.test.ts"])
  expect(selection([f, "-t", "a (b)"], files)).toEqual({ files: ["layout.e2e.test.ts"], name: "a (b)" });
expect(selection(["-t", "x"], files)).toEqual({ files, name: "x" });
expect(() => selection(["nope"], files)).toThrow(/nope.*app.*layout/s);
expect(() => selection(["-t"], files)).toThrow(/-t/);
expect(() => selection(["--watch"], files)).toThrow(/--watch/);
```

  `testArgs`: the pattern after `-t`, used as a `RegExp`, matches `"a (b)"` and not `"a b"`. `ranTests`: a report with 3 tests of which 2 are skipped gives 1; one without tests gives 0.

- [ ] **Step 2:** Run them: they fail.
- [ ] **Step 3:** Implement. The report is Bun's `--reporter=junit --reporter-outfile=<temp>`; a throwaway test file first shows how Bun 1.4.4 reports tests that `-t` leaves out, and its exit code then.
- [ ] **Step 4:** `run.ts`: the selection comes before `startServer`; after the run `ranTests` 0 gives exit 1 and `no test ran for <file> -t "<name>"`; log `tests start after <n> s`, counted from the process's start.
- [ ] **Step 5: Prove it** in the window: file and name; file; name; an unknown file (no container starts); a name without a match (exit 1); nothing (all tests run).
- [ ] **Step 6:** `bun run check`, commit `test(e2e): run one window test by file and name`.

### Task 5: Each test passes alone

**Files:** Modify `tests/e2e/{layout,app,filter,popup-scroll,thread-modal,writes}.e2e.test.ts` where a test fails alone

- [ ] **Step 1:** Run every test of these files alone by name, in a loop, and list those that fail or time out in `assets-ai/HERDRAPP-73/alone.log`.
- [ ] **Step 2:** For each: a helper in its file brings the window to where the test begins and does nothing when it is there (`unfolded()` in `layout`, the reading of the open tickets in `app`). No assertion changes.
- [ ] **Step 3:** The loop passes for every test, then the whole suite in one run.
- [ ] **Step 4:** `bun run check`, commit `test(e2e): each window test passes alone`.

### Task 6: Measure after, documents

**Files:** Modify `WORKFLOW.md`, `docs/conventions.md`, `docs/screenshots.md` if it tells of the download, the head comments of `run.ts` and `bakers-server.ts`

- [ ] **Step 1:** Measure as in Task 1: `bun run test:e2e layout -t "the arrow unfolds"` with everything prepared, three times. Until the first test starts, its file's `beforeAll` (a second window) included: at most 30 s.
  Above it: one PHP call for dates, leases and key; measure again. Still above it: stop, report the split, cw decides the figure.
- [ ] **Step 2:** `WORKFLOW.md`, *Window tests*: the bullet on the hand-made copy becomes `bun run test:e2e <file> -t "<name>"`, with the container command for a machine without a screen (`docker run --init`). It says that `try` runs as a file only. The other rules stay.
- [ ] **Step 3:** `docs/conventions.md`, rows *Contract test*, *E2E test*, *Herdr check*: the prepared server, what makes it anew, what is renewed, how to discard it, the kept tarballs.
- [ ] **Step 4:** `npm run shots` ends with a site (AC7). `bun run check`, commit `docs: one window test by name, the prepared server`.
