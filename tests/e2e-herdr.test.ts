// The E2E driver helpers (tests/e2e/herdr.ts) against the real herdr-app outputs saved in
// tests/fixtures (Herdr 0.1.16). Runs in a plain `bun test`.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  activeChild,
  cutOff,
  e2eEnv,
  herdrCli,
  isHidden,
  layoutName,
  readShared,
  runArea,
  statusErrors,
  tabNames,
  tempRoot,
  terminalsIn,
  waitFor,
} from "./e2e/herdr";

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dir, "fixtures", name), "utf8"));
const ls = fixture("herdr-ls.json");
const status = fixture("herdr-status.json");

test("e2eEnv keeps every home under the temp directory", () => {
  const env = e2eEnv({ PATH: "/bin", DISPLAY: ":99", HOME: "/Users/dev" }, "/tmp/he2e-x");
  for (const k of ["HOME", "HERDR_APP_HOME", "BAKERS_HOME"])
    expect(env[k]).toStartWith("/tmp/he2e-x/");
  expect(env.BAKERS_CONNECTION).toBe("e2e");
  expect(env.PATH).toBe("/bin");
  expect(env.DISPLAY).toBe(":99");
});

test("e2eEnv points the XDG directories under the temp directory, not the developer's", () => {
  const env = e2eEnv(
    { XDG_RUNTIME_DIR: "/run/user/1000", XDG_CONFIG_HOME: "/home/dev/.config", PATH: "/bin" },
    "/tmp/he2e-x",
  );
  for (const k of [
    "XDG_RUNTIME_DIR",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_STATE_HOME",
    "XDG_CACHE_HOME",
  ])
    expect(env[k]).toStartWith("/tmp/he2e-x/");
});

test("e2eEnv drops the developer's own bakers and dropsh selection", () => {
  const env = e2eEnv(
    { BAKERS_CONFIG: "/x.js", DROPSH_CONFIG: "/y.js", DROPSH_CONNECTION: "prod", PATH: "/bin" },
    "/tmp/t",
  );
  expect(env.BAKERS_CONFIG).toBeUndefined();
  expect(env.DROPSH_CONFIG).toBeUndefined();
  expect(env.DROPSH_CONNECTION).toBeUndefined();
});

test("tempRoot is short on macOS, where the core's socket path is limited", () => {
  expect(tempRoot("darwin")).toBe("/tmp");
  expect(tempRoot("linux")).toBe(tmpdir());
});

test("waitFor resolves with the first non-null probe", async () => {
  let n = 0;
  const v = await waitFor(async () => (++n === 3 ? "ok" : null), 1000, "three", 1);
  expect(v).toBe("ok");
  expect(n).toBe(3);
});

test("waitFor rejects after ms with what it waited for and the last error", async () => {
  const p = waitFor(
    async () => {
      throw new Error("no window");
    },
    30,
    "Herdr status",
    5,
  );
  await expect(p).rejects.toThrow(/30 ms for Herdr status.*no window/);
});

test("tabNames lists the tabs of this computer's spaces only", () => {
  expect(tabNames(ls)).toEqual(["1", "Tickets"]);
  const worker = { spaces: [...ls.spaces, { machine: "worker", tabs: [{ name: "Elsewhere" }] }] };
  expect(tabNames(worker)).toEqual(["1", "Tickets"]);
  expect(tabNames(null)).toEqual([]);
});

test("layoutName and statusErrors read herdr-app status", () => {
  expect(layoutName(status)).toBe("bakers");
  expect(statusErrors(status)).toEqual([]);
  expect(statusErrors({ ...status, errors: ["mods/bakers/main.js: boom"] })).toEqual([
    "mods/bakers/main.js: boom",
  ]);
  expect(statusErrors({ errors: [{ file: "a.js", message: "x" }] })).toEqual([
    '{"file":"a.js","message":"x"}',
  ]);
  expect(layoutName({})).toBeNull();
});

test("readShared gives {} for a missing or broken shared.json", () => {
  const home = mkdtempSync(join(tmpdir(), "e2e-shared-"));
  expect(readShared(home)).toEqual({});
  writeFileSync(join(home, "shared.json"), "{oops");
  expect(readShared(home)).toEqual({});
  writeFileSync(join(home, "shared.json"), '{"bakers.selected":"BB-1"}');
  expect(readShared(home)).toEqual({ "bakers.selected": "BB-1" });
});

test("runArea reads the run's place from the layout file and Herdr's saved clicks over it", () => {
  const home = mkdtempSync(join(tmpdir(), "e2e-layout-"));
  expect(runArea(home)).toEqual({ panel: null, active: null, terminals: [] });
  mkdirSync(join(home, "layouts", ".state"), { recursive: true });
  const write = (run: object[], hidden = false) =>
    writeFileSync(
      join(home, "layouts", "bakers.json"),
      JSON.stringify({
        id: "root",
        children: [
          { id: "panel", hidden, children: [{ id: "panel-body", active: "side", children: run }] },
        ],
      }),
    );
  write([{ id: "side" }], true);
  expect(isHidden(home, "panel")).toBe(true);
  expect(runArea(home)).toEqual({ panel: null, active: null, terminals: [] });
  write([
    {
      id: "run",
      children: [
        { id: "run-header" },
        {
          id: "run-stack",
          active: "run-terminal",
          children: [
            { id: "run-terminal", content: { terminal: "t7" } },
            { id: "run-x-t8", content: { terminal: "t8" } },
          ],
        },
      ],
    },
  ]);
  const shown = { panel: "side", active: "run-terminal", terminals: ["t7", "t8"] };
  expect(runArea(home)).toEqual(shown);
  expect(activeChild(home, "run-stack")).toBe("run-terminal");
  writeFileSync(
    join(home, "layouts", ".state", "bakers.json"),
    JSON.stringify({
      nodes: { "panel-body": { active: "run" }, "run-stack": { active: "run-x-t8" } },
    }),
  );
  expect(runArea(home)).toEqual({ ...shown, panel: "run", active: "run-x-t8" });
  expect(terminalsIn(home, "run-stack")).toEqual(["t7", "t8"]);
});

test("herdrCli runs the binary and parses its JSON answer", () => {
  const ok = herdrCli(
    process.execPath,
    {},
    "-e",
    "console.log(JSON.stringify({ layout: 'bakers' }))",
  );
  expect(ok).toEqual({ code: 0, json: { layout: "bakers" }, text: '{"layout":"bakers"}\n' });
  const bad = herdrCli(process.execPath, {}, "-e", "console.log('no json'); process.exit(1)");
  expect(bad.code).toBe(1);
  expect(bad.json).toBeNull();
});

test("bun run test:e2e starts the E2E runner", () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8"));
  expect(pkg.scripts["test:e2e"]).toBe("bun tests/e2e/run.ts");
});

test("cutOff names each box that reaches past the sides of the box it is in", () => {
  const boxes = {
    list: { x: 100, width: 400 },
    "list/header": { x: 112, width: 376 },
    "list/header/field": { x: 112, width: 220 },
    "list/header/new": { x: 420, width: 92 }, // ends at 512, the header at 488
    "list/bar": { x: 90, width: 300 }, // starts left of the list
    "list/bar/state": { x: 112, width: 100 },
  };
  expect(cutOff(boxes)).toEqual(["list/header/new", "list/bar"]);
});

test("cutOff allows a rounding pixel and refuses a box without the one around it", () => {
  const list = { x: 0, width: 400 };
  expect(cutOff({ list, "list/a": { x: -1, width: 402 } })).toEqual([]);
  expect(() => cutOff({ list, "list/bar/a": { x: 0, width: 10 } })).toThrow("list/bar");
});
