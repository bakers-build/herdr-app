import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONTRACT_SERVER, E2E_SERVER, IMAGE } from "./server/bakers-server";
import { seedHash, startFrom, whyPrepare } from "./server/prepare";

test("contract and e2e servers can run side by side", () => {
  expect(E2E_SERVER.name).not.toBe(CONTRACT_SERVER.name);
  expect(E2E_SERVER.port).not.toBe(CONTRACT_SERVER.port);
  expect(E2E_SERVER).toEqual({ name: "herdr-e2e", port: 18081 });
  expect(CONTRACT_SERVER).toEqual({ name: "herdr-contract", port: 18080 });
});

test("the server image is the newest dev build", () => {
  expect(IMAGE).toBe("ghcr.io/bakers-build/bakers-build/php:next");
});

const want = { image: "sha256:a", seed: "1" };

test("a prepared server is reused only for the same image and seed", () => {
  expect(whyPrepare(want, want)).toBe(null);
  expect(whyPrepare({ ...want }, want)).toBe(null);
  expect(whyPrepare(null, want)).toBe("none yet");
  expect(whyPrepare({ ...want, image: "sha256:b" }, want)).toBe("the server image changed");
  expect(whyPrepare({ ...want, seed: "2" }, want)).toBe("the seed changed");
});

test("a run starts from the very image it checked, and checks again once when that is gone", () => {
  const start = (found: string[], gone: string[]) => {
    const ran: string[] = [];
    const left = [...found];
    const run = (id: string) => {
      ran.push(id);
      if (gone.includes(id)) throw new Error(`no ${id}`);
    };
    const there = (id: string) => id !== "removed";
    let error = "";
    try {
      startFrom(() => left.shift() ?? "none", run, there);
    } catch (e) {
      error = String(e);
    }
    return { ran, error };
  };
  expect(start(["one"], [])).toEqual({ ran: ["one"], error: "" });
  // another run replaced it in between
  expect(start(["removed", "two"], ["removed"])).toEqual({ ran: ["removed", "two"], error: "" });
  // any other reason, such as a port in use, is told at once
  expect(start(["one", "two"], ["one"])).toEqual({ ran: ["one"], error: "Error: no one" });
});

test("the seed's hash follows the content of every file that seeds", () => {
  const dir = mkdtempSync(join(tmpdir(), "seed-"));
  const files = [join(dir, "a"), join(dir, "b")];
  const hash = (a: string, b: string) => {
    writeFileSync(files[0], a);
    writeFileSync(files[1], b);
    return seedHash(files);
  };
  const first = hash("one", "two");
  expect(hash("one", "two")).toBe(first);
  expect(hash("onE", "two")).not.toBe(first);
  expect(hash("one", "twO")).not.toBe(first);
  expect(hash("onet", "wo")).not.toBe(first); // a byte that only moved to the other file
  rmSync(dir, { recursive: true });
});
