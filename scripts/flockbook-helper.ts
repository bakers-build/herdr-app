// The pinned Rust helper `flockbook-modfeed` (minchenlee/flockbook release): downloads the three
// release assets, checks each against the SHA-256 committed in types/flockbook-helper.json and
// only when all match writes the host's binary to <home>/flockbook/bin and every target's to
// <home>/flockbook/remote/<target> with a SHA256SUMS beside them, as Flockbook's own install
// leaves them. Never writes <home>/flockbook/install.json: without it Flockbook's own updater
// refuses to replace these files. An update of the helper is a commit of new pins.
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pinned from "../types/flockbook-helper.json";

export type Pins = { repo: string; version: string; assets: Record<string, string> };
/** The committed pins. */
export const PINS: Pins = pinned;
type Blobs = Record<string, Uint8Array>;
type Prepared = { target: string; blobs: Blobs | null };
type Options = {
  fetch?: typeof fetch;
  dryRun?: boolean;
  log?: (s: string) => void;
  pins?: Pins;
  platform?: string;
  arch?: string;
  /** Output of prepareHelper, so the caller can download before it changes anything. */
  prepared?: Prepared;
};

const BIN = "flockbook-modfeed";

/** The release target for a host, or null when the helper has no build for it. */
export function hostTarget(platform: string, arch: string): string | null {
  if (platform === "darwin") return "universal-apple-darwin";
  if (platform === "linux" && arch === "x64") return "x86_64-unknown-linux-musl";
  if (platform === "linux" && arch === "arm64") return "aarch64-unknown-linux-musl";
  return null;
}

const NO_HELPER = " (--no-helper installs without the helper)";

/** Resolves the host's target and, unless dry, downloads and verifies all assets; writes nothing. */
export async function prepareHelper(o: Options = {}): Promise<Prepared> {
  const pins = o.pins ?? PINS;
  const platform = o.platform ?? process.platform;
  const arch = o.arch ?? process.arch;
  const target = hostTarget(platform, arch);
  if (!target) throw new Error(`${BIN} has no build for ${platform} ${arch}`);
  if (o.dryRun) return { target, blobs: null };
  const get = o.fetch ?? fetch;
  const blobs: Blobs = {};
  for (const [t, sha] of Object.entries(pins.assets)) {
    const name = `${BIN}-${t}`;
    let res: Response;
    try {
      res = await get(`https://github.com/${pins.repo}/releases/download/v${pins.version}/${name}`);
    } catch (e) {
      throw new Error(`${e instanceof Error ? e.message : e}${NO_HELPER}`);
    }
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}${NO_HELPER}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (new Bun.CryptoHasher("sha256").update(bytes).digest("hex") !== sha)
      throw new Error(`${name} does not match its SHA-256`);
    blobs[t] = bytes;
  }
  return { target, blobs };
}

/** Writes through a rename: a running helper keeps its old file, an interrupted write leaves none. */
async function put(path: string, data: Uint8Array | string, mode: number) {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, data, { mode });
  await rename(tmp, path);
}

export async function installHelper(home: string, o: Options = {}): Promise<void> {
  const pins = o.pins ?? PINS;
  const log = o.log ?? (() => {});
  const { target, blobs } = o.prepared ?? (await prepareHelper(o));
  const dir = join(home, "flockbook");
  if (!blobs) {
    log(`would install ${BIN} ${pins.version} (${target}) into ${dir}`);
    return;
  }
  await mkdir(join(dir, "bin"), { recursive: true });
  await put(join(dir, "bin", BIN), blobs[target], 0o755);
  for (const [t, bytes] of Object.entries(blobs)) {
    await mkdir(join(dir, "remote", t), { recursive: true });
    await put(join(dir, "remote", t, BIN), bytes, 0o755);
  }
  const sums = Object.entries(pins.assets).map(([t, sha]) => `${sha}  ${t}/${BIN}\n`);
  await put(join(dir, "remote", "SHA256SUMS"), sums.join(""), 0o644);
  log(`installed ${BIN} ${pins.version} (${target}) into ${dir}`);
}
