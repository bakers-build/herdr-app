// Which window tests a run takes: `bun run test:e2e [file] [-t "<name>"]`.

import { join } from "node:path";

const END = ".e2e.test.ts";
const short = (file: string) => file.slice(0, -END.length);

/** The files, and a part of the names of the tests to run in them; null for all tests. */
export type Selection = { files: string[]; name: string | null };

/** Reads the arguments; throws what the user got wrong. @param files the window tests there are */
export function selection(args: string[], files: string[]): Selection {
  let file: string | null = null;
  let name: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-t") {
      name = args[++i] || null;
      if (!name) throw new Error("-t needs a part of a test's name");
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown option ${arg}: only a file and -t "<name>" are taken`);
    } else {
      if (file) throw new Error(`only one file can be selected, not ${file} and ${arg} too`);
      const base = arg.split("/").pop() ?? "";
      file = files.find((f) => f === base || short(f) === base) ?? null;
      if (!file)
        throw new Error(`no window tests ${arg}; there are ${files.map(short).join(", ")}`);
    }
  }
  return { files: file ? [file] : files, name };
}

/** The arguments of `bun test`. A name is taken literally, where Bun reads a pattern.
 *  @param report where the JUnit report goes */
export function testArgs({ files, name }: Selection, report: string): string[] {
  const pattern = name?.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  return [
    ...["--timeout", "120000", "--reporter=junit", `--reporter-outfile=${report}`],
    ...(pattern ? ["-t", pattern] : []),
    ...files.map((f) => join(import.meta.dir, f)),
  ];
}

/** How many tests a JUnit report holds that were not skipped, as those are that `-t` leaves out. */
export const ranTests = (junit: string): number =>
  (junit.match(/<testcase\b/g) ?? []).length - (junit.match(/<skipped\b/g) ?? []).length;
