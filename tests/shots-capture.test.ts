import { expect, test } from "bun:test";
import { steady } from "./shots/capture";
import { SCENES } from "./shots/scenes";

const bytes = (text: string) => new TextEncoder().encode(text);

test("steady returns the first picture that equals the one before it", async () => {
  const pictures = ["loading", "half", "done", "done", "later"];
  let shots = 0;
  const r = await steady(async () => bytes(pictures[shots++]), { everyMs: 1, maxMs: 1000 });
  expect(r.steady).toBe(true);
  expect(r.png).toEqual(bytes("done"));
  expect(shots).toBe(4);
});

test("steady gives the last picture when they never stop changing", async () => {
  let shots = 0;
  const r = await steady(async () => bytes(String(++shots)), { everyMs: 5, maxMs: 40 });
  expect(r.steady).toBe(false);
  expect(r.png).toEqual(bytes(String(shots)));
  expect(shots).toBeGreaterThan(1);
});

test("the scenes have names of their own that make file names", () => {
  const names = SCENES.map((s) => s.name);
  expect(new Set(names).size).toBe(names.length);
  for (const name of names) expect(name).toMatch(/^[a-z0-9-]+$/);
  for (const name of ["tickets", "ticket", "projects", "project", "manage"])
    expect(names).toContain(name);
});
