// THROWAWAY spike (HERDRAPP-58): can an overlay with a layout hold a live terminal that takes
// input, get Esc, close by a mod's button and leave the terminal running? Not for merging.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrCli, readShared, waitFor } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const HC = process.env.BAKERS_E2E_HC ?? "hc";
const MOD = "modal-spike";
const DIR = join(HOME, "mods", MOD);
const OUT = join(HOME, "spike-keys.txt");

const MAIN = `import { div, View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, openOverlay, props, setShared, shared, focused } from "herdr";
export default class Spike extends View {
  init(p, cx) {
    const q = props() ?? {};
    if (q.role === "bar") { setShared("${MOD}.bar", { overlay: q.overlay ?? null, at: Date.now() }); return; }
    const want = shared("${MOD}.want");
    const spec = {
      kind: want.kind, width: 0.8, height: 0.8,
      ...(want.modal ? { modal: true } : {}),
      ...(want.key ? { key: want.key } : {}),
      layout: { id: "spike-root", type: "column", children: [
        { id: "spike-bar", type: "block", size: { px: 40 }, resizable: false,
          content: { mod: "${MOD}", props: { role: "bar" } } },
        { id: "spike-term", type: "block", size: { weight: 1 }, content: { terminal: want.terminal } },
      ] },
    };
    try { setShared("${MOD}.opened", { id: openOverlay(spec), at: Date.now() }); }
    catch (e) { setShared("${MOD}.opened", { error: String(e?.message ?? e), at: Date.now() }); }
    cx.timer.after(200, () => closeOverlay(props().overlay));
  }
  render(cx) {
    if ((props() ?? {}).role !== "bar") return div().child("opener");
    setShared("${MOD}.focused", focused());
    return v_flex().size_full().id("spike-close").child("CLOSE")
      .on_click(() => closeOverlay(props().overlay));
  }
}
`;

const run = (c: string, a?: object) => herdrCli(BIN, process.env, "do", c, ...(a ? [JSON.stringify(a)] : []));
function xdo(...args: (string | number)[]) {
  const r = Bun.spawnSync(["xdotool", ...args.map(String)], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`xdotool ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}
const typed = () => (existsSync(OUT) ? readFileSync(OUT).toString("hex") : "");
const live = (t: string) =>
  JSON.stringify(herdrCli(HC, process.env, "ls", "--json").json ?? "").includes(`"${t}"`);
const overlays = () => JSON.stringify((herdrCli(BIN, process.env, "status").json as any)?.overlays);
const log = (what: string, v: unknown) => console.log(`SPIKE ${what}: ${JSON.stringify(v)}`);

describe.skipIf(!HOME || !Bun.which("xdotool"))("SPIKE a terminal in an overlay", () => {
  let terminal = "";
  let win = { x: 0, y: 0, w: 0, h: 0 };
  beforeAll(async () => {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(join(DIR, "main.js"), MAIN);
    writeFileSync(join(DIR, "mod.json"), JSON.stringify({ place: "none", overlay: { kind: "popup", width: 100 } }));
    // raw mode: every byte typed, Esc included, lands in the file as it comes
    const script = `stty raw -echo; echo READY; exec cat > '${OUT}'`;
    const r = herdrCli(HC, process.env, "run", "--json", "--bg", "--no-parent", "--cwd", HOME,
      "--label", "bakers.thread=spike", "--", "sh", "-c", script);
    log("hc run", { code: r.code, text: r.text });
    terminal = /\bt\d+\b/.exec(r.text)?.[0] ?? "";
    await Bun.sleep(3000);
    const w = xdo("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
    const g = xdo("getwindowgeometry", "--shell", w);
    const n = (k: string) => Number(new RegExp(`^${k}=(-?\\d+)`, "m").exec(g)?.[1]);
    win = { x: n("X"), y: n("Y"), w: n("WIDTH"), h: n("HEIGHT") };
    xdo("windowfocus", w);
    log("terminal", { terminal, win });
  });
  afterAll(() => {
    run("overlay.close");
    if (terminal) run("terminal.kill", { terminal });
    rmSync(DIR, { recursive: true, force: true });
  });

  for (const spec of [
    { kind: "window", key: "spike.thread" },
    { kind: "dialog", modal: true },
  ] as { kind: string; key?: string; modal?: boolean }[]) {
    test(`${spec.kind}`, async () => {
      expect(terminal).not.toBe("");
      for (let round = 1; round <= 2; round++) {
        const since = Date.now();
        // shared.json is read at start only, so the wish goes in through the mod's source
        writeFileSync(
          join(DIR, "main.js"),
          MAIN.replace(`shared("${MOD}.want")`, JSON.stringify({ ...spec, terminal })),
        );
        await Bun.sleep(2500);
        const opened0 = run("mod.open", { name: MOD });
        log(`${spec.kind} ${round} mod.open`, opened0.text);
        const opened: any = await waitFor(async () => {
          const o: any = readShared(HOME)[`${MOD}.opened`];
          return o && o.at > since ? o : null;
        }, 10_000, "the overlay to open");
        await Bun.sleep(2000);
        log(`${spec.kind} ${round} opened`, { opened, overlays: overlays(), bar: readShared(HOME)[`${MOD}.bar`] });
        expect(opened.error).toBeUndefined();
        const before = typed();
        xdo("mousemove", win.x + Math.round(win.w / 2), win.y + Math.round(win.h * 0.6));
        xdo("click", 1);
        await Bun.sleep(500);
        xdo("type", "--delay", 60, "abc");
        await Bun.sleep(700);
        const afterText = typed().slice(before.length);
        xdo("key", "Escape");
        await Bun.sleep(1200);
        const afterEsc = typed().slice(before.length);
        const openAfterEsc = overlays();
        log(`${spec.kind} ${round} typed`, { afterText, afterEsc, openAfterEsc, focused: readShared(HOME)[`${MOD}.focused`] });
        // the mod's own bar: 80 % box, centered; 40 px high at its top
        xdo("mousemove", win.x + Math.round(win.w / 2), win.y + Math.round(win.h * 0.1) + 20);
        xdo("click", 1);
        await Bun.sleep(1200);
        log(`${spec.kind} ${round} closed`, { overlays: overlays(), live: live(terminal) });
        expect(afterText).toContain("616263");
        expect(afterEsc).toContain("1b");
        expect(openAfterEsc).not.toBe("[]");
        expect(overlays()).toBe("[]");
        expect(live(terminal)).toBe(true);
      }
      log("status errors", (herdrCli(BIN, process.env, "status").json as any)?.errors);
    });
  }
});
