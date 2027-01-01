// A live terminal in the modal of core/router.js openTerminal, in the real Herdr window with real
// keys and presses (xdotool, X11): the stubbed tests cannot show where the keyboard goes. A copy of
// the mod opens it on a terminal that writes every byte it gets to a file; the bar in it is the
// installed mod's own. Runs only from tests/e2e/run.ts, where xdotool is installed.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrCli, waitFor } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const HC = process.env.BAKERS_E2E_HC ?? "hc";
const MOD = "thread-modal";
const DIR = join(HOME, "mods", MOD);
const OUT = join(HOME, "thread-modal-keys.txt");

const main = (terminal: string) => `import { div, View } from "gpui-kit";
import { closeOverlay, props } from "herdr";
import { openTerminal } from "./core/router.js";
import { register } from "./thread/register.js";
register();
export default class ThreadModal extends View {
  init(p, cx) {
    openTerminal("thread.bar", { thread: "e2e" }, ${JSON.stringify(terminal)});
    cx.timer.after(200, () => closeOverlay(props().overlay));
  }
  render() { return div().child("opener"); }
}
`;

function xdotool(...args: (string | number)[]): string {
  const r = Bun.spawnSync(["xdotool", ...args.map(String)], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`xdotool ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}

/** What the terminal got so far, as hex. */
const typed = () => (existsSync(OUT) ? readFileSync(OUT).toString("hex") : "");
// Herdr's own welcome and the mod's window stand among the overlays too.
const isOpen = () => (herdrCli(BIN, process.env, "status").json?.overlays ?? []).includes("layout");
const until = (what: string, ok: () => boolean) =>
  waitFor(async () => (ok() ? true : null), 8000, what, 200);
const live = () => JSON.stringify(herdrCli(HC, process.env, "ls", "--json").json ?? "");
async function open() {
  const opened = herdrCli(BIN, process.env, "do", "mod.open", "--name", MOD);
  if (opened.code !== 0) throw new Error(`mod.open ${MOD}: ${opened.text}`);
  await until("the modal to open", isOpen);
  await Bun.sleep(500);
  // Herdr tells a refused command in a toast
  expect(herdrCli(BIN, process.env, "status").json?.overlays).not.toContain("toast");
}

describe.skipIf(!HOME || !Bun.which("xdotool"))("a thread's terminal in the modal", () => {
  let terminal = "";
  let send = { x: 0, y: 0 };

  beforeAll(async () => {
    // raw mode: every byte typed, Esc included, lands in the file as it comes
    const script = `stty raw -echo; echo READY; exec cat > '${OUT}'`;
    const args = ["run", "--json", "--bg", "--no-parent", "--cwd", HOME];
    const label = ["--label", "bakers.thread=e2e"];
    const r = herdrCli(HC, process.env, ...args, ...label, "--", "sh", "-c", script);
    terminal = /\bt\d+\b/.exec(r.text)?.[0] ?? "";
    if (!terminal) throw new Error(`hc run gave no terminal: ${r.code} ${r.text}`);
    cpSync(join(import.meta.dir, "../../mods/bakers"), DIR, { recursive: true });
    writeFileSync(join(DIR, "main.js"), main(terminal));
    // a window does not take the keyboard, so the opener leaves it alone, as the panel does
    writeFileSync(
      join(DIR, "mod.json"),
      JSON.stringify({ place: "none", overlay: { kind: "window", width: 100, height: 40 } }),
    );
    await Bun.sleep(3000); // Herdr finds the new mod folder
    const window = xdotool("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
    const geometry = xdotool("getwindowgeometry", "--shell", window);
    const num = (key: string) => Number(new RegExp(`^${key}=(-?\\d+)`, "m").exec(geometry)?.[1]);
    // the box is 80 % of the window, centered; at the right of its 40 px bar stands Close, left of it Send Esc
    send = {
      x: num("X") + Math.round(num("WIDTH") * 0.9) - 110,
      y: num("Y") + Math.round(num("HEIGHT") * 0.1) + 20,
    };
    xdotool("windowfocus", window);
  });

  afterAll(() => {
    herdrCli(BIN, process.env, "do", "overlay.close");
    if (terminal) herdrCli(BIN, process.env, "do", "terminal.kill", JSON.stringify({ terminal }));
    rmSync(DIR, { recursive: true, force: true });
  });

  // Twice: the second opening shows the same terminal again.
  test.each([1, 2])(
    "opening %i: it takes the keyboard, Send Esc reaches the agent, Esc closes it and leaves it live",
    async () => {
      await open();
      await Bun.sleep(1500);
      const before = typed().length;
      const got = () => typed().slice(before);
      xdotool("type", "--delay", 60, "abc"); // no press into the terminal before
      await until("the typed text in the terminal", () => got().includes("616263"));
      xdotool("mousemove", send.x, send.y);
      xdotool("click", 1);
      await until("Esc in the terminal", () => got() === "6162631b");
      await Bun.sleep(800);
      expect(isOpen()).toBe(true);
      xdotool("type", "d"); // the terminal kept the keyboard
      await until("the letter after it", () => got() === "6162631b64");
      xdotool("mousemove", send.x - 200, send.y); // nor does the bar's empty part take the keyboard
      xdotool("click", 1);
      xdotool("key", "Escape");
      await until("the modal to close", () => !isOpen());
      await Bun.sleep(500);
      expect(got()).toBe("6162631b64");
      expect(live()).toContain(`"${terminal}"`);
    },
  );

  test("Esc right after it opened closes it, and the agent gets nothing", async () => {
    const before = typed();
    await open();
    xdotool("key", "Escape");
    await until("the modal to close", () => !isOpen());
    await Bun.sleep(800);
    expect(typed()).toBe(before);
    expect(live()).toContain(`"${terminal}"`);
  });
});
