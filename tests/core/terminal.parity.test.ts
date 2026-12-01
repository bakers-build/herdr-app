// core/terminal loadCli: the herdr CLI agents, published as mods/bakery/bk/data.js loadCli publishes them.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { env, reset } from "../harness";

const terminal: any = await import("../../mods/bakers/core/terminal.js");
const legacy: any = await import("../../mods/bakery/bk/data.js");

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const LIST = {
  result: {
    agents: [
      { pane_id: "w1:p2", agent_status: "blocked", cwd: "/w/trees/feat-x" },
      { pane_id: "w1:p3", agent_status: "idle" },
    ],
  },
};

beforeEach(reset);
afterEach(() => {
  setSystemTime();
});

test("loadCli publishes the agents, asks at most every 4 s, and publishes nothing without the CLI", async () => {
  const side = async (m: any) => {
    reset();
    let fail = false;
    env.exec = async () => {
      if (fail) throw new Error("no herdr");
      return { code: 0, stdout: JSON.stringify(LIST), stderr: "" };
    };
    setSystemTime(new Date(T0));
    await m.loadCli();
    setSystemTime(new Date(T0 + 3999));
    await m.loadCli();
    fail = true;
    setSystemTime(new Date(T0 + 4000));
    await m.loadCli();
    const { exec, shared } = env.log;
    return { exec, shared, agents: terminal.cliAgents() };
  };
  const want = await side(legacy);
  const got = await side(terminal);
  expect(got).toEqual(want);
  expect(got).toMatchSnapshot();
});
