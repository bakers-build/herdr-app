// THROWAWAY diagnosis probe, never merged: does the shared PopupList scroll in the real Herdr?
// Each variant is a copy of mods/bakers whose main.js shows a PopupList of 42 rows; a chosen row
// writes its index to shared "probe". The same screen point is clicked before and after input.
import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrCli, readShared } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const ROOT = join(import.meta.dir, "../..");
const sh = (cmd: string) => {
  const r = Bun.spawnSync(["bash", "-c", cmd], { env: process.env, stderr: "pipe" });
  return { code: r.exitCode, out: r.stdout.toString().trim(), err: r.stderr.toString().trim() };
};
const say = (s: string) => process.stdout.write(`PROBE ${s}\n`);

const MAIN = `import { View } from "gpui-kit";
import { setShared } from "herdr";
import { PopupList } from "./ui/components/menu.js";
class Rows extends PopupList {
  width = 260;
  items() {
    return Array.from({ length: 42 }, (_, i) => i === 0 || i === 21
      ? { key: "h" + i, label: "Heading " + i, heading: true, disabled: true }
      : { key: String(i), label: "Row " + i, choose: () => setShared("probe", { i, at: Date.now() }) });
  }
}
export default class Probe extends View {
  init(p, cx) { this.inner = new Rows(); this.inner.init(p, cx); }
  render(cx) { return this.inner.render(cx); }
}
`;

const swap = (s: string, a: string, b: string) => {
  if (s.split(a).length !== 2) throw new Error(`not exactly once: ${a}`);
  return s.replace(a, () => b);
};
const VARIANTS: Record<string, (s: string) => string> = {
  asis: (s) => s,
  // the hypothesis alone: the plain scroll area instead of the wrapper
  plain: (s) => swap(s, ".overflow_y_scrollbar()", ".overflow_y_scroll()"),
  // the candidate: plain area, handle, reveal on Up/Down, a bar that is always drawn
  candidate: (s) => {
    let o = swap(s, 'import { h_flex, v_flex } from "gpui-base";', 'import { h_flex, v_flex, Scrollbar, ScrollHandle } from "gpui-base";');
    o = swap(o, "    this.handle = cx.focus_handle();", "    this.scroll = ScrollHandle.new();\n    this.handle = cx.focus_handle();");
    o = swap(o, "        else return;\n", '        else return;\n        if (e.key === "down" || e.key === "up") this.scroll.scroll_to_item(items.indexOf(choosable[this.at]));\n');
    o = swap(o, "        v_flex()\n          .id(\"rows\")", "        div().relative().child(v_flex()\n          .id(\"rows\")");
    o = swap(o, ".overflow_y_scrollbar()", ".overflow_y_scroll().track_scroll(this.scroll)");
    return swap(o, "(cx) => it.choose(cx))),\n          ),", '(cx) => it.choose(cx))),\n          )).child(Scrollbar.vertical("rows").mode("always").absolute().inset_0()),');
  },
};

test.skipIf(!HOME)("popup probe", async () => {
  const inst = sh("sudo apt-get install -y -q --no-install-recommends xdotool imagemagick");
  say(`tools ${inst.code} ${inst.err.slice(-300)}`);
  for (const [name, patch] of Object.entries(VARIANTS)) {
    const dir = join(HOME, "mods", `probe-${name}`);
    mkdirSync(join(HOME, "mods"), { recursive: true });
    cpSync(join(ROOT, "mods/bakers"), dir, { recursive: true });
    const menu = join(dir, "ui/components/menu.js");
    writeFileSync(menu, patch(readFileSync(menu, "utf8")));
    writeFileSync(join(dir, "main.js"), MAIN);
    writeFileSync(
      join(dir, "mod.json"),
      JSON.stringify({ place: "none", overlay: { kind: "popup", at: "top", offset: 40, width: 260 } }),
    );
  }
  await Bun.sleep(3000);
  const win = sh("xdotool search --onlyvisible --name '.*' | tail -1").out;
  const geo = sh(`xdotool getwindowgeometry --shell ${win}`).out;
  say(`window ${win} ${geo.replace(/\n/g, " ")}`);
  const num = (k: string) => Number(new RegExp(`^${k}=(-?\\d+)`, "m").exec(geo)?.[1]);
  const x = num("X") + Math.round(num("WIDTH") / 2);
  const y = num("Y") + 40 + 150;
  sh(`xdotool windowfocus ${win}`);

  const click = async (button = 1, n = 1) => {
    sh(`xdotool mousemove ${x} ${y}; sleep 0.2; xdotool click --repeat ${n} --delay 60 ${button}`);
    await Bun.sleep(900);
  };
  const last = () => (readShared(HOME) as any).probe ?? null;
  const chosen = async (act: () => Promise<unknown>) => {
    const before = last()?.at ?? 0;
    await act();
    for (let i = 0; i < 20 && (last()?.at ?? 0) === before; i++) await Bun.sleep(150);
    const l = last();
    return l && l.at !== before ? l.i : null;
  };
  const keys = async (k: string, n = 1) => {
    sh(`xdotool key --delay 60 --repeat ${n} ${k}`);
    await Bun.sleep(900);
  };
  const shot = (label: string) => {
    const png = `/tmp/probe-${label}.png`;
    const r = herdrCli(BIN, process.env, "shot", png);
    if (!existsSync(png)) return say(`shot ${label} failed ${r.code} ${r.text}`);
    const small = `/tmp/probe-${label}-s.png`;
    const c = sh(`convert ${png} -gravity north -crop 300x400+0+30 +repage -colors 24 -strip ${small}`);
    if (c.code !== 0) return say(`crop ${label} failed ${c.err}`);
    const b = readFileSync(small).toString("base64");
    say(`png ${label} ${b.length}`);
    for (let i = 0; i < b.length; i += 4000) say(`b64 ${label} ${b.slice(i, i + 4000)}`);
  };

  for (const name of Object.keys(VARIANTS)) {
    const open = herdrCli(BIN, process.env, "do", "mod.open", "--name", `probe-${name}`);
    await Bun.sleep(2000);
    shot(`${name}-open`);
    const r: Record<string, unknown> = { open: open.code };
    r.start = await chosen(() => click());
    await click(5, 5);
    r.afterWheelDown = await chosen(() => click());
    await click(5, 60);
    r.atWheelEnd = await chosen(() => click());
    await click(4, 80);
    r.afterWheelUp = await chosen(() => click());
    await keys("Down", 25);
    r.keyboardChose = await chosen(() => keys("Return"));
    shot(`${name}-down25`);
    r.clickAfterDown25 = await chosen(() => click());
    await keys("Down", 15); // wraps from the last row to the first
    r.wrapChose = await chosen(() => keys("Return"));
    r.clickAfterWrap = await chosen(() => click());
    await keys("Up", 1);
    r.upChose = await chosen(() => keys("Return"));
    r.clickAfterUp = await chosen(() => click());
    say(`result ${name} ${JSON.stringify(r)}`);
    herdrCli(BIN, process.env, "do", "overlay.close");
    await Bun.sleep(600);
  }
  const status = herdrCli(BIN, process.env, "status").json;
  say(`status errors ${JSON.stringify(status?.errors ?? null)}`);
  expect(true).toBe(true);
});
