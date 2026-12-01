// Fails when the mods' and scripts' coverage falls below a fixed floor. Bun's own
// coverageThreshold applies to every file on its own, so it cannot hold a floor for the
// whole repo; this merges the lcov reports of the two `bun test --coverage` runs of
// `bun run test` (tests/ and tests-bakery/, see bunfig.toml and package.json).
//   bun scripts/check/coverage.ts   → exit 1 and the measures below the floor on stderr

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The measured baseline (HERDRAPP-4: lines 92.76 %, functions 90.23 %), rounded down to a whole percent. Raise it, never lower it. */
export const FLOOR = { lines: 0.92, functions: 0.9 };

export type Coverage = { lines: number; functions: number };

// A file both runs load has a record in each report: its lines count once (hit when either run hits them),
// its functions as the record with the most (lcov from Bun has only the FNF/FNH counts, no names).
export function totals(lcov: string): Coverage {
  const files = new Map<string, { lines: Map<string, boolean>; fnf: number; fnh: number }>();
  for (const rec of lcov.split("end_of_record")) {
    const sf = /^SF:(.+)$/m.exec(rec)?.[1];
    if (!sf) continue;
    const f = files.get(sf) ?? { lines: new Map(), fnf: 0, fnh: 0 };
    for (const [, line, n] of rec.matchAll(/^DA:(\d+),(\d+)/gm))
      f.lines.set(line, f.lines.get(line) === true || Number(n) > 0);
    const count = (key: string) => Number(new RegExp(`^${key}:(\\d+)$`, "m").exec(rec)?.[1] ?? 0);
    f.fnf = Math.max(f.fnf, count("FNF"));
    f.fnh = Math.max(f.fnh, count("FNH"));
    files.set(sf, f);
  }
  let found = 0,
    hit = 0,
    fnf = 0,
    fnh = 0;
  for (const f of files.values()) {
    found += f.lines.size;
    hit += [...f.lines.values()].filter(Boolean).length;
    fnf += f.fnf;
    fnh += f.fnh;
  }
  const ratio = (h: number, n: number) => (n === 0 ? 1 : h / n);
  return { lines: ratio(hit, found), functions: ratio(fnh, fnf) };
}

/** The lcov reports of both test runs (herdr-app's, then the vendored prototype's) as one text. */
export function readReports(dir = "."): string {
  const files = ["coverage/lcov.info", "coverage/bakery/lcov.info"];
  for (const f of files) if (!existsSync(join(dir, f))) throw new Error(`missing ${f}`);
  return files.map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
}

/** Tracked source files missing from the report: no test loads them, so the totals miss them. */
export function notMeasured(lcov: string, tracked: string[]): string[] {
  const measured = new Set([...lcov.matchAll(/^SF:(.+)$/gm)].map((m) => m[1]));
  return tracked.filter((f) => !measured.has(f));
}

export function belowFloor(found: Coverage, floor: Coverage): string[] {
  return (["lines", "functions"] as const)
    .filter((k) => found[k] < floor[k])
    .map(
      (k) =>
        `${k}: ${(found[k] * 100).toFixed(2)} % is below the floor of ${Math.round(floor[k] * 100)} %`,
    );
}

if (import.meta.main) {
  const lcov = readReports();
  const found = totals(lcov);
  const files = Bun.spawnSync(["git", "ls-files", "-z", "mods", "scripts"]).stdout.toString();
  const tracked = files.split("\0").filter((f) => /\.(js|ts)$/.test(f) && !f.endsWith(".d.ts"));
  const bad = [
    ...belowFloor(found, FLOOR),
    ...notMeasured(lcov, tracked).map((f) => `${f}: no test loads it, so coverage cannot see it`),
  ];
  process.stdout.write(
    `coverage: lines ${(found.lines * 100).toFixed(2)} %, functions ${(found.functions * 100).toFixed(2)} %\n`,
  );
  if (bad.length > 0) {
    process.stderr.write(`${bad.map((m) => `${m}\n`).join("")}`);
    process.exit(1);
  }
}
