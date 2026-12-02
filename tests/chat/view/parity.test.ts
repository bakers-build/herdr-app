// The chat's parts (composer, cards, CLI ask, helper card) drawn and used as mods/bakery draws them: the same tree
// and the same effects as legacy composer.js, cards.js, bk/cliask.js and helpercard.js, over the scenes' world.
// The chat's own flows (tests/bakery/flows.test.ts "chat ...") run their new side once chat.screen registers
// (Task 14); until then these cases run the same steps on the parts alone.
import { afterEach, expect, test } from "bun:test";
import { El, cx, env, fireTimers, flush } from "../../harness";
import { seedChatLog } from "../../fixtures/bakery";
import { normalise, snapshot } from "../../bakery/normalise";
import { serialise } from "../../golden";
import { LOG_PATH, base, cleanup, findId } from "../../bakery/scenes";

const legacy = {
  composer: await import("../../../mods/bakery/composer.js"),
  cards: await import("../../../mods/bakery/cards.js"),
  cliAsk: await import("../../../mods/bakery/bk/cliask.js"),
  helper: await import("../../../mods/bakery/helpercard.js"),
  state: await import("../../../mods/bakery/state.js"),
  sidecar: await import("../../../mods/bakery/sidecar.js"),
};
const now = {
  composer: await import("../../../mods/bakers/chat/view/composer.js"),
  cards: await import("../../../mods/bakers/chat/view/cards.js"),
  cliAsk: await import("../../../mods/bakers/chat/view/cli-ask.js"),
  helper: await import("../../../mods/bakers/chat/view/helper-card.js"),
  state: await import("../../../mods/bakers/ui/theme.js"),
  sidecar: await import("../../../mods/bakers/core/helper.js"),
};
// The route the composer's context strip opens.
await import("../../../mods/bakers/main.js");

type Side = typeof legacy | typeof now;

// Every exec and hc call (helper reads and writes, keys to a pane), commands, shared writes and overlays.
const IO = ["exec", "hc", "run", "setShared", "openOverlay", "closeOverlay", "notify"];
const effects = (calls: typeof env.calls) =>
  calls
    .filter((c) => IO.includes(c.fn) && !(c.fn === "setShared" && /\.at$/.test(String(c.args[0]))))
    .map((c) => normalise(serialise(c as any)));

afterEach(cleanup);

/** What a person sees and what reaches anyone else: each look's tree, then the effects since the last look. */
async function record(
  side: Side,
  setup: () => void,
  run: (m: any, look: (el: any) => void) => any,
) {
  base();
  side.sidecar.forgetCommands();
  setup();
  const out: unknown[] = [];
  let from = env.calls.length;
  const look = (el: any) => {
    const seen = (x: any) => (x instanceof El ? snapshot(x) : x);
    out.push(effects(env.calls.slice(from)), Array.isArray(el) ? el.map(seen) : seen(el));
    from = env.calls.length;
  };
  await run(side, look);
  out.push(effects(env.calls.slice(from)));
  return out;
}

/** Runs `run` on both sides: the new side equals legacy, and its record is kept. */
async function same(setup: () => void, run: (m: any, look: (el: any) => void) => any) {
  const old = await record(legacy, setup, run);
  cleanup();
  const ported = await record(now, setup, run);
  expect(ported).toEqual(old);
  expect(ported).toMatchSnapshot();
}

const click = async (el: any, id: string) => {
  const found = findId(el, id);
  if (!found?._h?.on_click) throw new Error(`no click on ${id}`);
  found._h.on_click({ click_count: 1, modifiers: {} }, cx());
  await flush();
};
// The timers a flip waits on, then what they started.
const settle = async () => {
  await flush();
  fireTimers();
  await flush();
};
const t7 = () => env.agents.find((a: any) => a.address === "t7");

// The composer as the chat sets it up for t7 (chat.js: seen, the status poll).
async function composer(m: any) {
  const c = new m.composer.Composer(cx());
  c.seen = (a: string) => (a === "t7" ? { agent: "claude", path: LOG_PATH } : null);
  c.box(t7());
  await c.pollStatus(cx());
  await flush();
  return { c, draw: () => c.render(t7(), m.state.tokens()) };
}

test("the composer for t7 draws as composer.js does; Send sends the text", async () => {
  await same(
    () => {},
    async (m, look) => {
      const { c, draw } = await composer(m);
      look(draw());
      c.input.type("Run them again");
      await click(draw(), "send");
      look(draw());
    },
  );
});

test("the composer's context strip opens the context dialog (chat.context)", async () => {
  await same(
    () => {},
    async (m) => {
      const { draw } = await composer(m);
      await click(draw(), "ctx-strip");
    },
  );
});

/** The cards as the chat polls them for t7 (chat.js: shown, poll with wanted). */
async function cards(m: any) {
  const c = new m.cards.Cards(cx());
  c.shown = "t7";
  void c.poll(cx(), "t7", true);
  await settle();
  return { c, draw: () => c.view("t7", m.state.tokens(), "chat-card") };
}

test("a card for t7 draws as cards.js does; Allow approves it", async () => {
  await same(
    () => {},
    async (m, look) => {
      const { draw } = await cards(m);
      look(draw());
      await click(draw(), "chat-card-allow");
      await settle();
      look(draw());
    },
  );
});

const selects = () =>
  env.calls.filter(
    (c) => c.fn === "run" && c.args[0] === "layout.select" && (c.args[1] as any)?.child === "tab",
  ).length;
const sized = (cols: number, rows: number) => ({
  code: 0,
  stdout: JSON.stringify({ cols, rows }),
  stderr: "",
});

test("a card on a terminal too small shows the tab for a moment, then the chat; Allow then approves", async () => {
  await same(
    () => {
      const hc0 = env.hc;
      env.hc = ((args: string[]) =>
        args[0] !== "get"
          ? hc0(args)
          : selects()
            ? sized(123, 32)
            : sized(47, 35)) as typeof env.hc;
    },
    async (m, look) => {
      const { draw } = await cards(m);
      look(draw());
      await click(draw(), "chat-card-allow");
      await settle();
    },
  );
});

test("a refused approve after a flip on a small window flips again", async () => {
  await same(
    () => {
      const exec0 = env.exec,
        hc0 = env.hc;
      env.exec = ((cmd: string, args: string[], opts: unknown) =>
        Promise.resolve(exec0(cmd, args, opts)).then((r) =>
          cmd.endsWith("/flockbook/bin/flockbook-modfeed") && args[0] === "approve"
            ? { ...r, stdout: r.stdout.replace('"result":"sent"', '"result":"screen_changed"') }
            : r,
        )) as typeof env.exec;
      env.hc = ((args: string[]) => {
        if (args[0] !== "get") return hc0(args);
        const [cols, rows] = [
          [47, 35],
          [70, 27],
        ][selects()] ?? [123, 32];
        return sized(cols, rows);
      }) as typeof env.hc;
    },
    async (m, look) => {
      const { draw } = await cards(m);
      await click(draw(), "chat-card-allow");
      await settle();
      look(draw());
    },
  );
});

test("the CLI ask for a live herdr CLI run draws as bk/cliask.js does; an option goes to its pane", async () => {
  const SCREEN = "⏺ I will delete the file.\nDo you want to proceed?\n  1. Yes\n  2. No\n";
  await same(
    () => {
      seedChatLog({ identifier: "HERDRAPP-41", live: true });
      env.shared["bakers.cli"] = [{ pane: "p1", status: "blocked", cwd: "/w/herdrapp-41" }];
      env.exec = ((_cmd: string, args: string[]) => {
        const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
        if (args[0] === "agent" && args[1] === "get")
          return ok(JSON.stringify({ result: { agent: { agent_status: "blocked" } } }));
        if (args[0] === "pane" && args[1] === "read") return ok(SCREEN);
        return ok("");
      }) as any;
    },
    async (m, look) => {
      const a = new m.cliAsk.CliAsk(cx());
      a.tick(cx());
      await flush();
      const draw = () => a.view(m.state.tokens());
      look(draw());
      await click(draw(), "cli-opt-1");
      look(draw());
    },
  );
});

// A remote terminal's helper cards (helpercard.js), as the chat draws them for box/t7.
const SHA = `7ac5${"0".repeat(56)}beef`;
const INSTALL = {
  machine: "box",
  target: "x86_64-unknown-linux-musl",
  path: "~/.local/share/flockbook/helper/0.1.0/flockbook-modfeed",
  bytes: 4371392,
  sha256: SHA,
  source: "release",
};
const PROBLEMS: Record<string, any> = {
  missing: { code: "remote_helper_missing", message: "box has no helper", install: INSTALL },
  dev: { code: "remote_helper_missing", install: { ...INSTALL, source: "dev" } },
  "no build": { code: "remote_helper_missing", install: null },
  outdated: {
    code: "remote_helper_outdated",
    remote: { protocol: 1, sidecar: "0.0.9" },
    install: INSTALL,
  },
  unsupported: { code: "remote_helper_unsupported", message: "box runs Windows" },
  "bad terminal": { code: "bad_terminal", message: "x" },
  failed: { code: "remote_failed", message: "timed out" },
};
const helperAnswer = (lines: unknown[]) => ({
  code: 0,
  stdout: [{ type: "header", protocol: 1, sidecar: "0.1.0", command: "helper" }, ...lines]
    .map((l) => JSON.stringify(l))
    .join("\n"),
  stderr: "",
});

test("each helper problem draws as helpercard.js does; isRemoteProblem and mb agree", async () => {
  await same(
    () => {},
    async (m, look) => {
      const h = new m.helper.HelperUI();
      for (const err of Object.values(PROBLEMS))
        look(h.problem(m.state.tokens(), err, "box", () => null));
      look([
        ...Object.values(PROBLEMS).map((e) => m.helper.isRemoteProblem(e)),
        m.helper.isRemoteProblem({ code: "protocol" }),
        m.helper.mb(4371392),
      ]);
    },
  );
});

test("Install puts the helper on the machine with the card's checksum; Cancel and a failure as helpercard.js", async () => {
  await same(
    () => {
      env.exec = ((_cmd: string, args: string[]) =>
        helperAnswer(
          args[2] === "--machine" && args.includes(SHA)
            ? [
                { type: "installed", machine: "box", path: INSTALL.path },
                { type: "end", ok: true },
              ]
            : [
                {
                  type: "error",
                  code: "checksum",
                  message: "The file is not the one you said yes to.",
                },
                { type: "end", ok: false },
              ],
        )) as any;
    },
    async (m, look) => {
      const h = new m.helper.HelperUI();
      const refreshed: unknown[] = [];
      const draw = (err: unknown = PROBLEMS.missing) =>
        h.problem(m.state.tokens(), err, "box", () => refreshed.push("refresh"));
      await click(draw(), "helper-cancel");
      look(draw());
      await click(draw(), "helper-again");
      await click(draw(), "helper-install");
      look(draw());
      const other = { ...PROBLEMS.missing, install: { ...INSTALL, sha256: "bad" } };
      await click(draw(other), "helper-install");
      look(draw(other));
      look(refreshed);
    },
  );
});

test("Remove helper: the card asks, Remove takes it off the machine, Keep leaves it", async () => {
  await same(
    () => {
      env.exec = (() =>
        helperAnswer([
          { type: "removed", machine: "box", path: "~/.local/share/flockbook/helper" },
          { type: "end", ok: true },
        ])) as any;
    },
    async (m, look) => {
      const h = new m.helper.HelperUI();
      const draw = () => h.removeCard(m.state.tokens(), () => null);
      look([h.changed(), draw()]);
      env.shared["bakery.helper.remove"] = "box";
      look([h.changed(), h.changed(), draw()]);
      await click(draw(), "helper-remove");
      look(draw());
      await click(draw(), "helper-ok");
      env.shared["bakery.helper.remove"] = "box";
      h.changed();
      await click(draw(), "helper-keep");
      look([h.changed(), draw()]);
    },
  );
});
