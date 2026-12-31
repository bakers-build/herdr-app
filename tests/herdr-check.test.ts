import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildsDir,
  buildUrl,
  checkMods,
  checksumOk,
  coreUrl,
  download,
  downloadCore,
  linuxTarget,
} from "../scripts/check/herdr-check";

const pin = JSON.parse(
  readFileSync(new URL("../types/herdr-version.json", import.meta.url), "utf8"),
);

test("the Linux build target follows the machine", () => {
  expect(linuxTarget("x64")).toBe("linux-x86_64");
  expect(linuxTarget("arm64")).toBe("linux-aarch64");
  expect(() => linuxTarget("ia32")).toThrow(/no Herdr build/);
});

test("the build comes from Herdr's releases for the pinned version", () => {
  expect(buildUrl("0.1.16", "linux-x86_64")).toBe(
    "https://releases.herdr.dev/app/0.1.16/herdr-app-linux-x86_64.tar.gz",
  );
});

test("a download counts only with the pinned checksum", () => {
  const bytes = new TextEncoder().encode("herdr");
  const sha = createHash("sha256").update(bytes).digest("hex");
  expect(checksumOk(bytes, sha)).toBe(true);
  expect(checksumOk(new TextEncoder().encode("other"), sha)).toBe(false);
});

test("both Linux builds of the pinned Herdr have a checksum", () => {
  for (const t of ["linux-x86_64", "linux-aarch64"])
    expect(pin.builds[t]).toMatch(/^[0-9a-f]{64}$/);
});

test("herdr-core is pinned with a checksum for both Linux builds", () => {
  expect(pin.core).toBe("0.1.23");
  for (const t of ["linux-x86_64", "linux-aarch64"])
    expect(pin.coreBuilds[t]).toMatch(/^[0-9a-f]{64}$/);
});

test("herdr-core comes from Herdr's releases for the pinned version", () => {
  expect(coreUrl("0.1.23", "linux-x86_64")).toBe(
    "https://releases.herdr.dev/core/0.1.23/herdr-core-linux-x86_64.tar.gz",
  );
});

/** An empty folder for kept builds. */
const cache = () => mkdtempSync(join(tmpdir(), "herdr-builds-"));

/** A herdr-core tarball like Herdr's: the binary at the top, printing its arguments. */
function coreTarball(): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), "herdr-core-tar-"));
  writeFileSync(join(dir, "herdr-core"), '#!/bin/sh\necho core "$@"\n');
  chmodSync(join(dir, "herdr-core"), 0o755);
  Bun.spawnSync(["tar", "-czf", "core.tar.gz", "herdr-core"], { cwd: dir });
  return new Uint8Array(readFileSync(join(dir, "core.tar.gz")));
}

test("downloadCore verifies and unpacks the pinned Linux herdr-core", async () => {
  const bytes = coreTarball();
  const asked: string[] = [];
  const fetch = async (url: string) => {
    asked.push(url);
    return new Response(bytes);
  };
  const bin = await downloadCore(
    "0.1.23",
    { "linux-x86_64": sha(bytes) },
    { fetch, platform: "linux", arch: "x64", cache: cache() },
  );
  expect(asked).toEqual(["https://releases.herdr.dev/core/0.1.23/herdr-core-linux-x86_64.tar.gz"]);
  expect(bin.endsWith("/herdr-core")).toBe(true);
  expect(Bun.spawnSync([bin, "version"]).stdout.toString()).toBe("core version\n");
});

test("downloadCore refuses a wrong checksum or another OS", async () => {
  const ok = async () => new Response(coreTarball());
  await expect(
    downloadCore(
      "0.1.23",
      { "linux-x86_64": "0".repeat(64) },
      { fetch: ok, platform: "linux", arch: "x64", cache: cache() },
    ),
  ).rejects.toThrow(/checksum/);
  await expect(
    downloadCore("0.1.23", {}, { fetch: ok, platform: "darwin", arch: "arm64", cache: cache() }),
  ).rejects.toThrow(/herdr-core/);
});

/** A herdr-app tarball like Herdr's, whose binary prints its arguments. */
function tarball(): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), "herdr-tar-"));
  mkdirSync(join(dir, "herdr-app"));
  writeFileSync(join(dir, "herdr-app", "herdr-app"), '#!/bin/sh\necho fake "$@"\n');
  chmodSync(join(dir, "herdr-app", "herdr-app"), 0o755);
  Bun.spawnSync(["tar", "-czf", "app.tar.gz", "herdr-app"], { cwd: dir });
  return new Uint8Array(readFileSync(join(dir, "app.tar.gz")));
}
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

test("download verifies and unpacks the pinned Linux build", async () => {
  const bytes = tarball();
  const asked: string[] = [];
  const fetch = async (url: string) => {
    asked.push(url);
    return new Response(bytes);
  };
  const bin = await download(
    "0.1.16",
    { "linux-x86_64": sha(bytes) },
    { fetch, platform: "linux", arch: "x64", cache: cache() },
  );
  expect(asked).toEqual(["https://releases.herdr.dev/app/0.1.16/herdr-app-linux-x86_64.tar.gz"]);
  expect(Bun.spawnSync([bin, "check", "x"]).stdout.toString()).toBe("fake check x\n");
});

test("download refuses a build with the wrong checksum, a failed request or another OS", async () => {
  const bytes = tarball();
  const ok = async () => new Response(bytes);
  const opts = { platform: "linux", arch: "x64", cache: cache() };
  await expect(
    download("0.1.16", { "linux-x86_64": "0".repeat(64) }, { ...opts, fetch: ok }),
  ).rejects.toThrow(/checksum/);
  await expect(download("0.1.16", {}, { ...opts, fetch: ok })).rejects.toThrow(/checksum/);
  const gone = async () => new Response("", { status: 404 });
  await expect(
    download("0.1.16", { "linux-x86_64": sha(bytes) }, { ...opts, fetch: gone }),
  ).rejects.toThrow(/HTTP 404/);
  await expect(
    download("0.1.16", {}, { fetch: ok, platform: "darwin", arch: "arm64", cache: cache() }),
  ).rejects.toThrow(/HERDR_APP/);
});

/** Downloads of one tarball into one folder of kept builds, and what was asked of the net. */
function keeping(bytes = tarball()) {
  const asked: string[] = [];
  const dir = cache();
  const fetch = async (url: string) => {
    asked.push(url);
    return new Response(bytes);
  };
  const host = { fetch, platform: "linux", arch: "x64", cache: dir };
  const get = (version = "0.1.16", builds = { "linux-x86_64": sha(bytes) }) =>
    download(version, builds, host);
  return { asked, dir, get, host };
}
const runs = (bin: string) => Bun.spawnSync([bin, "x"]).stdout.toString() === "fake x\n";

test("a kept build is not fetched again", async () => {
  const k = keeping();
  const bins = [await k.get(), await k.get()];
  expect(k.asked).toHaveLength(1);
  expect(bins.map(runs)).toEqual([true, true]);
  expect(bins[0]).not.toBe(bins[1]); // unpacked afresh
  expect(readdirSync(k.dir)).toEqual(["herdr-app-0.1.16-linux-x86_64.tar.gz"]);
});

test("a damaged kept build is fetched again", async () => {
  const k = keeping();
  await k.get();
  writeFileSync(join(k.dir, "herdr-app-0.1.16-linux-x86_64.tar.gz"), "x");
  expect(runs(await k.get())).toBe(true);
  expect(k.asked).toHaveLength(2);
  await k.get();
  expect(k.asked).toHaveLength(2); // the good one was kept in its place
});

test("another version is another file", async () => {
  const k = keeping();
  await k.get("0.1.16");
  await k.get("0.1.17");
  expect(k.asked).toEqual([buildUrl("0.1.16", "linux-x86_64"), buildUrl("0.1.17", "linux-x86_64")]);
});

test("a refused download is not kept", async () => {
  const k = keeping();
  await expect(k.get("0.1.16", { "linux-x86_64": "0".repeat(64) })).rejects.toThrow(/checksum/);
  expect(readdirSync(k.dir)).toEqual([]);
});

test("a folder that cannot be written keeps nothing, and the build is used all the same", async () => {
  const k = keeping();
  const file = join(k.dir, "file");
  writeFileSync(file, "");
  k.host.cache = join(file, "builds"); // below a file no folder can be made
  expect(runs(await k.get())).toBe(true);
});

test("builds are kept in HERDR_BUILDS, else in the user's cache folder", () => {
  expect(buildsDir({ HERDR_BUILDS: "/b", XDG_CACHE_HOME: "/c" }, "/h")).toBe("/b");
  expect(buildsDir({ XDG_CACHE_HOME: "/c" }, "/h")).toBe("/c/herdr-bakers");
  expect(buildsDir({}, "/h")).toBe("/h/.cache/herdr-bakers");
});

test("checkMods runs herdr-app check on each mod with a mod.json and fails if one fails", () => {
  const root = mkdtempSync(join(tmpdir(), "herdr-mods-"));
  for (const m of ["good", "bad", "notamod"]) mkdirSync(join(root, "mods", m), { recursive: true });
  writeFileSync(join(root, "mods/good/mod.json"), "{}");
  writeFileSync(join(root, "mods/bad/mod.json"), "{}");
  const bin = join(root, "fake-herdr");
  writeFileSync(
    bin,
    '#!/bin/sh\necho "$@" >> "$(dirname "$0")/calls"\ncase "$2" in *bad) exit 1;; esac\n',
  );
  chmodSync(bin, 0o755);
  expect(checkMods(bin, root, "ignore")).toBe(1);
  expect(readFileSync(join(root, "calls"), "utf8").split("\n").filter(Boolean).sort()).toEqual([
    "check mods/bad",
    "check mods/good",
  ]);
  Bun.spawnSync(["rm", "-r", join(root, "mods/bad")]);
  expect(checkMods(bin, root, "ignore")).toBe(0);
});
