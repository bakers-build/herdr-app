import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hostTarget, installHelper } from "../scripts/flockbook-helper";

const TARGETS = [
  "universal-apple-darwin",
  "x86_64-unknown-linux-musl",
  "aarch64-unknown-linux-musl",
];
const sha = (b: Uint8Array) => new Bun.CryptoHasher("sha256").update(b).digest("hex");
const blobs = Object.fromEntries(TARGETS.map((t) => [t, new TextEncoder().encode(`binary ${t}`)]));
const pins = {
  repo: "o/r",
  version: "1.2.3",
  assets: Object.fromEntries(TARGETS.map((t) => [t, sha(blobs[t])])),
};
/** A fetch serving the blobs by the asset URL; `bad` swaps one blob's content. */
const serve = (bad?: string): typeof fetch =>
  (async (url: string) => {
    const t = TARGETS.find(
      (x) => url === `https://github.com/o/r/releases/download/v1.2.3/flockbook-modfeed-${x}`,
    );
    if (!t) return new Response("nope", { status: 404 });
    return new Response(t === bad ? new TextEncoder().encode("tampered") : blobs[t]);
  }) as unknown as typeof fetch;

let home = "";
afterEach(async () => {
  if (home) await rm(home, { recursive: true, force: true });
  home = "";
});
const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );

test("hostTarget maps the supported platforms and nothing else", () => {
  expect(hostTarget("darwin", "arm64")).toBe("universal-apple-darwin");
  expect(hostTarget("darwin", "x64")).toBe("universal-apple-darwin");
  expect(hostTarget("linux", "x64")).toBe("x86_64-unknown-linux-musl");
  expect(hostTarget("linux", "arm64")).toBe("aarch64-unknown-linux-musl");
  expect(hostTarget("win32", "x64")).toBeNull();
  expect(hostTarget("linux", "ia32")).toBeNull();
});

test("installHelper writes the host binary, every remote binary and SHA256SUMS, never install.json", async () => {
  home = await mkdtemp(join(tmpdir(), "herdr-helper-"));
  await installHelper(home, {
    fetch: serve(),
    pins,
    platform: "linux",
    arch: "x64",
    log: () => {},
  });
  const f = join(home, "flockbook");
  expect(await readFile(join(f, "bin", "flockbook-modfeed"), "utf8")).toBe(
    "binary x86_64-unknown-linux-musl",
  );
  expect((await stat(join(f, "bin", "flockbook-modfeed"))).mode & 0o777).toBe(0o755);
  for (const t of TARGETS)
    expect(await readFile(join(f, "remote", t, "flockbook-modfeed"), "utf8")).toBe(`binary ${t}`);
  expect(await readFile(join(f, "remote", "SHA256SUMS"), "utf8")).toBe(
    `${TARGETS.map((t) => `${pins.assets[t as keyof typeof pins.assets]}  ${t}/flockbook-modfeed`).join("\n")}\n`,
  );
  expect(await exists(join(f, "install.json"))).toBe(false);
});

test("a blob that does not match its SHA-256 stops the install before anything is written", async () => {
  home = await mkdtemp(join(tmpdir(), "herdr-helper-"));
  await expect(
    installHelper(home, {
      fetch: serve("x86_64-unknown-linux-musl"),
      pins,
      platform: "darwin",
      arch: "arm64",
    }),
  ).rejects.toThrow("flockbook-modfeed-x86_64-unknown-linux-musl does not match its SHA-256");
  expect(await exists(join(home, "flockbook"))).toBe(false);
});

test("a failed download stops the install before anything is written", async () => {
  home = await mkdtemp(join(tmpdir(), "herdr-helper-"));
  const fetchFails = (async () => {
    throw new Error("offline");
  }) as unknown as typeof fetch;
  await expect(
    installHelper(home, { fetch: fetchFails, pins, platform: "darwin", arch: "arm64" }),
  ).rejects.toThrow("offline (--no-helper installs without the helper)");
  expect(await exists(join(home, "flockbook"))).toBe(false);
});

test("an HTTP error names the asset", async () => {
  home = await mkdtemp(join(tmpdir(), "herdr-helper-"));
  const notFound = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
  await expect(
    installHelper(home, { fetch: notFound, pins, platform: "darwin", arch: "arm64" }),
  ).rejects.toThrow(
    "flockbook-modfeed-universal-apple-darwin: HTTP 404 (--no-helper installs without the helper)",
  );
});

test("an unsupported platform stops with a reason, and a dry run downloads and writes nothing", async () => {
  home = await mkdtemp(join(tmpdir(), "herdr-helper-"));
  await expect(
    installHelper(home, { fetch: serve(), pins, platform: "win32", arch: "x64" }),
  ).rejects.toThrow("flockbook-modfeed has no build for win32 x64");
  const lines: string[] = [];
  const never = (async () => {
    throw new Error("downloaded");
  }) as unknown as typeof fetch;
  await installHelper(home, {
    fetch: never,
    pins,
    dryRun: true,
    platform: "darwin",
    arch: "arm64",
    log: (l) => lines.push(l),
  });
  expect(lines).toEqual([
    `would install flockbook-modfeed 1.2.3 (universal-apple-darwin) into ${join(home, "flockbook")}`,
  ]);
  expect(await exists(join(home, "flockbook"))).toBe(false);
});
