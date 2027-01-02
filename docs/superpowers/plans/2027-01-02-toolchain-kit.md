# Toolchain Kit for the Run's VM: Design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every new ticket's VM has the pinned Bun, `zip`, `unzip` and `ssh`, so a run calls `bun run check` directly.

**Architecture:** A project kit, `.bakers/kits/toolchain/`, switched on in `runtime.kits`. The runner builds its dockerfile and copies the files of the final stage over the VM's image. A unit test holds every copy of the Bun version to `packageManager`.

**Tech Stack:** bakers kit format v3 (CLI 0.36.0), Docker, Bun 1.4.4 tests. No new npm dependency.

**Spec:** the section *Design* below; criteria AC1 to AC5 in the qualification of HERDRAPP-86.

## Design

Every choice here is a call of the planner.

| Choice | Why |
|---|---|
| One kit `toolchain`, not one per tool | They are needed together, for one command. |
| `unzip` too, beyond the ticket's list | The VM lacks it and `tests/release-package.test.ts` calls it, so AC2 fails without it. |
| Bun copied from `oven/bun:<version>` | The shots' image takes it from there as well; no download or checksum code. |
| `zip`, `unzip`, `ssh` from `ubuntu:22.04` | Its glibc 2.35 fits the VM's Debian 12 (2.36), and `archive.ubuntu.com` is reachable from a run, `deb.debian.org` is not. So a run can build the kit. |
| Their libraries in `/opt/toolchain/lib`, found by an rpath (`patchelf --force-rpath`, `$ORIGIN/../lib`) | A kit may add files only, no `ENV`. No system library is overwritten, and unlike a wrapper with `LD_LIBRARY_PATH` nothing leaks into child processes. glibc itself stays the VM's. |
| Version as the kit's `args.bun.default` | The one place the kit needs it. The test compares it with `package.json`. |
| `runtime.network.allow` unchanged | The runner's Docker builds the kit outside the VM's rules. |

Tried in the plan run, in a VM of this project without the kit: with the files of such an image on `PATH`, all eight parts of `bun run check` exit 0 (2133 pass, 0 fail; the 114 skipped are the contract and window tests, which skip outside their own jobs). The CLI's own `resolveKits` accepts the descriptor.

**When it takes effect.** The runner reads kits from the project's checkout: after the merge, once the checkout is updated; the runner then restarts itself (`restart_on_change`, on by default). Then every VM made without a kit is replaced, which loses its database and uncommitted work. Who updates the checkout picks the moment. After a later change of the kit, VMs made with the old one are refused until each is removed by hand.

**Not part of it:** window tests, screenshots and their container; the three tests; bakers itself; prose and old plans that name a Bun version.

## Global Constraints

- The Bun version is `1.4.4`, from `package.json` `packageManager`. This ticket does not raise it.
- The final stage of the dockerfile has no `ENV`, the folder no symlink: the loader refuses both.
- No test is skipped, changed or given a longer timeout for this.
- A kit's `README.md` does not count for its hash, every other file does.

## Review Focus

- Someone raises Bun in `package.json` and forgets a copy: the test names the file that differs (Task 1).
- A second Bun install command or `FROM oven/bun` appears with another version: every match is compared, not the first (Task 1).
- A pattern no longer matches, since a file was reworded: the test fails instead of comparing nothing (Task 1).
- `ssh` starts a child process such as a `ProxyCommand`: it sees no changed library path (Task 2, by the rpath).
- A run works in a VM from before the kit: `WORKFLOW.md` says what to do (Task 3).

---

### Task 1: The kit's descriptor and the version check

AC3.

**Files:** create `.bakers/kits/toolchain/toolchain.yaml`, `tests/toolchain.test.ts`.

- [ ] **Step 1: Write the failing test** in `tests/toolchain.test.ts`. `PINNED` is `packageManager` without `bun@`. One test per row, named `<file> has the Bun version of package.json`; it collects all matches, expects at least one, and expects each to equal `PINNED`:

  | File | Pattern |
  |---|---|
  | `package.json` | `engines.bun`, from the parsed JSON |
  | `.bakers/kits/toolchain/toolchain.yaml` | `args.bun.default`, from `Bun.YAML.parse` |
  | `.github/workflows/ci.yml` | `/BUN_VERSION: *["']?([\d.]+)/g` |
  | `tests/shots/Dockerfile` | `/oven\/bun:([\w.-]+)/g` |
  | `README.md` | `/bun-v([\d.]+)/g` and `/\[Bun\]\(https:\/\/bun\.sh\) (\d+\.\d+\.\d+)/g`, each at least once |

- [ ] **Step 2:** `bun test tests/toolchain.test.ts`. Expected: the kit's row fails (no such file), the other rows pass.
- [ ] **Step 3: Write `toolchain.yaml`:** `schemaVersion: "3"`, `kind: mixin`, `displayName`, `description`, `args.bun` with `description`, `default: "1.4.4"`, `pattern: '^[0-9]+\.[0-9]+\.[0-9]+$'`, `buildArg: BUN_VERSION`, and `provides: ["bun@${{ kit.args.bun }}"]`.
- [ ] **Step 4:** the same command passes. Then change each of the five places alone to `1.4.5`, see that row fail, and undo it. Keep the five results for the handoff.
- [ ] **Step 5: Commit** `test(toolchain): one Bun version in every place that names it`.

### Task 2: The image, switched on

AC1, AC2.

**Files:** create `.bakers/kits/toolchain/toolchain.dockerfile`; modify `.bakers/project.config.js` (`runtime`), `tests/toolchain.test.ts`.

- [ ] **Step 1: Write the failing tests.** `bakers adds the kit to every ticket's VM`: `runtime.kits` of the config equals `{ toolchain: {} }`. `the kit builds with its own Bun argument and only adds files`: the dockerfile has `ARG BUN_VERSION` before its first `FROM`, its last stage is `FROM scratch`, and no line of that stage starts with `ENV`.
- [ ] **Step 2:** `bun test tests/toolchain.test.ts`. Expected: both fail.
- [ ] **Step 3: Write the dockerfile.** Stages: `bun` (`oven/bun:${BUN_VERSION}`); `tools` (`ubuntu:22.04`, `bash -euo pipefail`: install `zip unzip openssh-client patchelf`, copy `zip`, `unzip`, `ssh` to `/out/opt/toolchain/bin`, fail on `not found` in `ldd`, copy every library `ldd` names except those of the package `libc6` to `/out/opt/toolchain/lib`, set the rpath `$ORIGIN/../lib` with `--force-rpath` on the three programs, link them from `/out/usr/local/bin`); then `scratch` with `/usr/local/bin/bun` and `/out/`. Give `ARG BUN_VERSION` no default that could hide a missing argument.
- [ ] **Step 4: Switch it on:** `kits: { toolchain: {} }` in `runtime`, with a comment on what it is for. `network.allow` stays.
- [ ] **Step 5:** the tests pass.
- [ ] **Step 6: Build as the runner does:** `docker build -t toolchain-kit -f .bakers/kits/toolchain/toolchain.dockerfile --build-arg BUN_VERSION=1.4.4 .bakers/kits/toolchain`. Load the folder with `resolveKits` of the installed CLI (`addon-runtime-vm/dist/src/kits.js`); `unsupported` is empty.
- [ ] **Step 7: See it in a VM.** This VM has the same base image. Export the built image and unpack only `opt/toolchain` and `usr/local/bin` of it over `/`, which is what the runner's `COPY --from=<kit> / /` does. In a new shell: `bun --version` gives `1.4.4`; `command -v zip unzip ssh` finds all three; `ssh -V` and `ssh -G example` work; `env -i /usr/local/bin/ssh -V` too. Then `bun install --frozen-lockfile` and `bun run check`: exit 0.
- [ ] **Step 8: Commit** `chore(toolchain): Bun, zip, unzip and ssh in every ticket's VM`.

### Task 3: How a run uses it

AC4.

**Files:** modify `WORKFLOW.md` (`## bb-phase-validate`), `docs/conventions.md`, `tests/toolchain.test.ts`; create `.bakers/kits/toolchain/README.md`.

- [ ] **Step 1: Write the failing test** `WORKFLOW.md says how a run calls the check`: the section `bb-phase-validate` contains `bun install --frozen-lockfile`, `bun run check` and `.bakers/kits/toolchain`.
- [ ] **Step 2:** it fails.
- [ ] **Step 3: `WORKFLOW.md`**, a paragraph **The check, for every ticket type.** before *Window tests*: in the ticket's VM run `bun install --frozen-lockfile`, then `bun run check`, without a container; a failure is a real one. Bun, `zip`, `unzip` and `ssh` come from the kit `.bakers/kits/toolchain`. A VM without `bun` is older than the kit: use the container of the shots, where the package test and two ssh tests fail for lack of `zip` and `ssh`, and say so in the handoff. The bullet "`bun run check` always runs in full" stays.
- [ ] **Step 4: The kit's `README.md`:** what it adds and why its libraries lie apart; the places of the Bun version and the test that compares them; *When it takes effect* of the design above, with the two consequences for existing VMs and the command the runner's refusal names (`msb rm -f <vm>`), which loses the VM's database and uncommitted work.
- [ ] **Step 5: `docs/conventions.md`:** name the kit and the test in the row *Runtime version*.
- [ ] **Step 6:** the test passes, `bun run check` exits 0 in full.
- [ ] **Step 7: Commit** `docs(toolchain): how a run calls the check`.

AC5 is the coding gate: push, and every CI job on the handed-over commit is green, `e2e` included. No screenshots: nothing under `mods/`, `scripts/install.ts`, `scripts/layout.js` or `types/herdr-version.json` changes.
