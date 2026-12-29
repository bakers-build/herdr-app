// machine/network: what tailscale says about this computer.
import { beforeEach, expect, test } from "bun:test";
import { backend, resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const net: any = await import("../../mods/bakers/machine/network.js");
const { listLogins }: any = await import("../../mods/bakers/machine/repository.js");

beforeEach(() => {
  reset();
  resetMod();
});

const status = (extra: any = {}) => ({
  BackendState: "Running",
  Self: { DNSName: "bb-cw-macbook.net.example.", TailscaleIPs: ["100.64.0.1"], Online: true },
  ...extra,
});
const prefs = { ControlURL: "https://vpn.a/" };
const of = (s: any, p: any, logins: string[] | null) => net.networkOf(s, p, logins);

test("this computer is known by its DNS name or IP", () => {
  const n = of(status(), prefs, []);
  for (const host of ["BB-CW-MACBOOK", "bb-cw-macbook.net.example.", "100.64.0.1"])
    expect(net.isSelf(n, host)).toBe(true);
  expect(net.isSelf(n, "bb-x")).toBe(false);
  expect(net.isSelf(of(status({ Self: null }), prefs, []), "")).toBe(false);
});

test.each([
  ["bb-krew", true],
  ["BB-krew.net.example.", true],
  ["laptop.net.example", true], // this computer's own domain there
  ["100.64.0.7", true],
  ["100.127.255.1", true],
  ["100.128.0.1", false],
  ["100.64.example.com", false],
  ["203.0.113.7", false],
  ["krew.example.com", false],
  ["othernet.example", false],
  ["krew", false],
])("%s is an address in the private network: %p", (host, is) => {
  expect(net.inNetwork(of(status({ BackendState: "Stopped" }), prefs, []), host)).toBe(is);
});

test("signed in to another network, its domain is not the private network's", () => {
  const other = of(status(), prefs, ["https://vpn.b"]);
  expect(other.state).toBe("other");
  expect(net.inNetwork(other, "laptop.net.example")).toBe(false);
  expect(net.inNetwork(other, "bb-krew")).toBe(true);
});

test("running is joined in a workspace's network, or when that cannot be told", () => {
  expect(of(status(), prefs, ["https://vpn.a"]).state).toBe("joined");
  expect(of(status(), prefs, []).state).toBe("joined");
  expect(of(status(), prefs, null).state).toBe("joined");
  expect(of(status(), null, ["https://vpn.b"]).state).toBe("joined");
  expect(of(status(), prefs, ["https://vpn.b"])).toMatchObject({
    state: "other",
    reason:
      "This computer is signed in to another network, https://vpn.a. Run `tailscale logout` first",
  });
});

test("signed out, waiting, and no private network at all", () => {
  for (const BackendState of ["NeedsLogin", "Stopped"]) {
    expect(of(status({ BackendState }), prefs, ["https://vpn.a"])).toMatchObject({
      state: "signed-out",
      reason: "This computer is not in the private network",
    });
    expect(of(status({ BackendState }), prefs, null).state).toBe("signed-out");
    expect(of(status({ BackendState }), prefs, [])).toMatchObject({
      state: "none",
      reason: "None of your workspaces has a private network",
    });
  }
  expect(of(status({ BackendState: "NeedsMachineAuth" }), prefs, [])).toMatchObject({
    state: "waiting",
    reason: "This computer waits to be admitted to the private network",
  });
  expect(of(status({ BackendState: "Starting" }), prefs, []).state).toBe("unknown");
});

test("tailscale is not installed: how to install it on this system", async () => {
  env.platform = "linux";
  expect(await net.readNetwork([])).toMatchObject({
    state: "missing",
    reason:
      "tailscale is not installed. Install it: curl -fsSL https://tailscale.com/install.sh | sh",
  });
  env.platform = "macos";
  env.exec = async () => {
    throw new Error("No such file or directory");
  };
  expect(await net.readNetwork([])).toMatchObject({
    state: "missing",
    reason: "tailscale is not installed. Install it from https://tailscale.com/download",
  });
});

const APP = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
/** A Mac with the Tailscale app only, without the command `tailscale`: what the app was asked. */
function appOnly(answer: any) {
  const asked: any[] = [];
  env.platform = "macos";
  env.exec = async (cmd, args, opts) => {
    if (cmd === "tailscale") throw new Error("No such file or directory");
    asked.push([cmd, ...args, opts]);
    const said = args.includes("status") ? answer : prefs;
    return { code: 0, stdout: JSON.stringify(said), stderr: "" };
  };
  return asked;
}

test("macOS without the command: the app's own program is asked, as a command, not a window", async () => {
  const asked = appOnly(status());
  const n = await net.readNetwork(["https://vpn.a"]);
  expect(n).toMatchObject({ state: "joined", reason: null });
  const program = ["/usr/bin/env", "TAILSCALE_BE_CLI=1", APP];
  expect(asked).toEqual([
    [...program, "status", "--json", { timeout: 5000 }],
    [...program, "debug", "prefs", { timeout: 5000 }],
  ]);
});

test("macOS without the command, not joined: the command is what is missing", async () => {
  const need =
    "Joining needs the terminal command `tailscale`: install it from the Tailscale app's settings";
  appOnly(status({ BackendState: "Stopped" }));
  expect(await net.readNetwork(["https://vpn.a"])).toMatchObject({
    state: "signed-out",
    noCommand: true,
    reason: `This computer is not in the private network. ${need}`,
  });
  appOnly(status());
  expect(await net.readNetwork(["https://vpn.b"])).toMatchObject({
    state: "other",
    noCommand: true,
    reason: `This computer is signed in to another network, https://vpn.a. ${need}`,
  });
  appOnly(status({ BackendState: "NeedsMachineAuth" }));
  expect((await net.readNetwork([])).reason).toBe(
    "This computer waits to be admitted to the private network",
  );
});

test("the app is looked for only on macOS and only when the command is missing", async () => {
  const seen: string[] = [];
  env.exec = async (cmd) => {
    seen.push(cmd);
    return { code: 127, stdout: "", stderr: "" };
  };
  for (const platform of ["linux", "windows"]) {
    env.platform = platform;
    expect((await net.readNetwork([])).state).toBe("missing");
  }
  env.platform = "macos";
  env.exec = async (cmd) => {
    seen.push(cmd);
    throw new Error("tailscale took longer than 5 s and was stopped");
  };
  expect((await net.readNetwork([])).state).toBe("unknown");
  expect(new Set(seen)).toEqual(new Set(["tailscale"]));
});

test("tailscale that does not answer is not called missing", async () => {
  env.exec = async () => ({
    code: 1,
    stdout: "",
    stderr: "failed to connect to local tailscaled\nmore",
  });
  expect(await net.readNetwork([])).toMatchObject({
    state: "unknown",
    reason: "tailscale does not answer: failed to connect to local tailscaled",
  });
  env.exec = async () => {
    throw new Error("tailscale took longer than 5 s and was stopped");
  };
  expect((await net.readNetwork([])).state).toBe("unknown");
});

test("the network is read from tailscale's status and prefs, 5 s each", async () => {
  const seen: any[] = [];
  env.exec = async (cmd, args, opts) => {
    seen.push([cmd, ...args, opts]);
    return { code: 0, stdout: JSON.stringify(args[0] === "status" ? status() : prefs), stderr: "" };
  };
  expect(await net.readNetwork(["https://vpn.b"])).toMatchObject({ state: "other" });
  expect(seen).toEqual([
    ["tailscale", "status", "--json", { timeout: 5000 }],
    ["tailscale", "debug", "prefs", { timeout: 5000 }],
  ]);
});

test("the workspaces that name a login server", async () => {
  backend({
    jsonapi: {
      projects: [
        { id: "p1", name: "a", workspace: { id: "w1", name: "acme" } },
        { id: "p2", name: "b", workspace: { id: "w2", name: "beta", login: "https://vpn.b" } },
      ],
    },
  });
  expect(await listLogins()).toEqual([{ uuid: "w2", name: "beta", login: "https://vpn.b" }]);
});

test("the login servers are read with the machines; the last ones stay when they cannot be read", async () => {
  const store: any = await import("../../mods/bakers/runner/store.js");
  const state: any = await import("../../mods/bakers/machine/state.js");
  const projects = [
    { id: "p1", name: "a", workspace: { id: "w1", name: "acme", login: "https://vpn.a" } },
  ];
  backend({ jsonapi: { projects } });
  await store.load();
  const logins = [{ uuid: "w1", name: "acme", login: "https://vpn.a" }];
  expect(state.getMachines()).toMatchObject({ logins, error: null });
  const { updated } = state.getMachines();
  const { fetch } = env;
  env.fetch = async (url: string, o: any) => {
    if (url.includes("bb_workspace")) throw new Error("no answer");
    return fetch(url, o);
  };
  await Bun.sleep(2);
  await store.load();
  expect(state.getMachines()).toMatchObject({ logins, error: null });
  expect(state.getMachines().updated).toBeGreaterThan(updated);
});
