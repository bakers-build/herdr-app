// THROWAWAY, reverted before the PR: pictures of a long and a short popup, printed as base64.
import { expect, test } from "bun:test";
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrCli } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const sh = (...c: string[]) => Bun.spawnSync(c, { stderr: "pipe" });

const main = (n: number) => `import { View } from "gpui-kit";
import { PopupList } from "./ui/components/menu.js";
class Rows extends PopupList {
  width = 260;
  items() {
    return Array.from({ length: ${n} }, (_, i) =>
      i % 21 === 0
        ? { key: "h" + i, label: "Heading " + i, heading: true, disabled: true }
        : { key: String(i), label: "Row " + i, hint: String(100 + i), choose: () => {} });
  }
}
export default class Shot extends View {
  init(p, cx) { this.inner = new Rows(); this.inner.init(p, cx); }
  render(cx) { return this.inner.render(cx); }
}
`;

test.skipIf(!HOME)("popup pictures", async () => {
  sh("sudo", "apt-get", "install", "-y", "-q", "--no-install-recommends", "imagemagick");
  for (const n of [42, 4]) {
    const dir = join(HOME, "mods", `shots-${n}`);
    cpSync(join(import.meta.dir, "../../mods/bakers"), dir, { recursive: true });
    writeFileSync(join(dir, "main.js"), main(n));
    writeFileSync(
      join(dir, "mod.json"),
      JSON.stringify({
        place: "none",
        overlay: { kind: "popup", at: "top", offset: 40, width: 260 },
      }),
    );
  }
  await Bun.sleep(3000);
  const shot = (label: string) => {
    const png = `/tmp/${label}.png`;
    const r = herdrCli(BIN, process.env, "shot", png);
    const small = `/tmp/${label}-s.png`;
    const c = sh(
      "convert",
      png,
      "-gravity",
      "north",
      "-crop",
      "300x370+0+30",
      "+repage",
      "-colors",
      "16",
      "-strip",
      small,
    );
    if (!existsSync(small))
      return process.stdout.write(`PIC ${label} failed ${r.text} ${c.stderr}\n`);
    process.stdout.write(`PIC ${label} ${readFileSync(small).toString("base64")}\n`);
  };
  for (const n of [42, 4]) {
    herdrCli(BIN, process.env, "do", "mod.open", "--name", `shots-${n}`);
    await Bun.sleep(2000);
    shot(`rows${n}`);
    herdrCli(BIN, process.env, "do", "overlay.close");
    await Bun.sleep(600);
    rmSync(join(HOME, "mods", `shots-${n}`), { recursive: true, force: true });
  }
  expect(true).toBe(true);
});
