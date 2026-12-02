// The terminal window's bar (chat.termbar) and the top bar's terminal button (chat.terminal-button), as legacy
// termbar.js and top.js's button drew and did them (recorded while they existed).
import { afterEach, expect, test } from "bun:test";
import { cx, env, flush, mount } from "../../harness";
import { effects, snapshot } from "../../bakery/normalise";
import { base, cleanup, findId } from "../../bakery/scenes";

const { TerminalButton } = await import("../../../mods/bakers/chat/view/terminal-button.js");
const { TermBar } = await import("../../../mods/bakers/chat/view/termbar.js");

afterEach(cleanup);

test("chat.terminal-button draws nothing without a current terminal", () => {
  base();
  env.agents = [];
  env.panes = [];
  expect(new TerminalButton().render(cx())).toEqual([]);
});

/** What a click on the button does: the effects from the click on. */
async function click(el) {
  const from = env.calls.length;
  el._h.on_click({ click_count: 1, modifiers: {} }, cx());
  await flush();
  return effects(env.calls.slice(from));
}

test("chat.terminal-button is the top bar's terminal button, and opens the agent's terminal window", async () => {
  base();
  const el = mount(TerminalButton, { view: "chat.terminal-button" }).render(cx());
  const now = { look: snapshot(el), click: await click(el) };
  expect(now).toMatchSnapshot();
});

test("chat.termbar's Close forgets the terminal window and closes it, as termbar.js did", async () => {
  const run = async (View) => {
    base();
    env.shared["bakery.terminal"] = "o1";
    const view = mount(View, { terminal: "t7", name: "Claude Code", overlay: "o1" });
    const out = await click(findId(view.render(cx()), "term-close"));
    return { out, term: env.shared["bakery.terminal"] };
  };
  const now = await run(TermBar);
  expect(now.term).toBe(null);
  expect(now).toMatchSnapshot();
});
