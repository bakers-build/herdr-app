// machine/network: what tailscale says about this computer, its peers and their host keys.
import { beforeEach, expect, test } from "bun:test";
import { backend, resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const net: any = await import("../../mods/bakers/machine/network.js");
const { listLogins }: any = await import("../../mods/bakers/machine/repository.js");

const U1 = "0b7c1f0e-1111-4222-8333-444455556666";
const U2 = "1b7c1f0e-1111-4222-8333-444455556666";

beforeEach(() => {
  reset();
  resetMod();
});

const status = (extra: any = {}) => ({
  BackendState: "Running",
  Self: { DNSName: "bb-cw-macbook.net.example.", TailscaleIPs: ["100.64.0.1"], Online: true },
  Peer: {
    k1: {
      HostName: "bb-x",
      DNSName: "bb-x-1.net.example.",
      TailscaleIPs: ["100.64.0.3"],
      Online: true,
      sshHostKeys: ["ssh-ed25519 AAAA1", "ssh-rsa AAAA2 $(id)"],
    },
  },
  ...extra,
});
const prefs = { ControlURL: "https://vpn.a/" };
const of = (s: any, p: any, logins: string[] | null) => net.networkOf(s, p, logins);

test("a peer is found by its DNS name or IP, never by its host name, which is not unique", () => {
  const n = of(status(), prefs, []);
  for (const host of ["bb-x-1", "BB-X-1.net.example", "bb-x-1.net.example.", "100.64.0.3"])
    expect(net.peerOf(n, host)?.ips).toEqual(["100.64.0.3"]);
  expect(net.peerOf(n, "bb-x")).toBeNull();
  expect(net.isSelf(n, "BB-CW-MACBOOK")).toBe(true);
  expect(net.isSelf(n, "100.64.0.1")).toBe(true);
  expect(net.isSelf(n, "bb-x-1")).toBe(false);
});

test("only a well-formed host key counts", () => {
  expect(net.peerOf(of(status(), prefs, []), "bb-x-1").keys).toEqual(["ssh-ed25519 AAAA1"]);
});

test("running is joined in a workspace's network, or when that cannot be told", () => {
  expect(of(status(), prefs, ["https://vpn.a"]).state).toBe("joined");
  expect(of(status(), prefs, []).state).toBe("joined");
  expect(of(status(), prefs, null).state).toBe("joined");
  expect(of(status(), null, ["https://vpn.b"]).state).toBe("joined");
  expect(of(status(), prefs, ["https://vpn.b"])).toMatchObject({
    state: "other",
    login: "https://vpn.a",
    reason:
      "This computer is signed in to another network, https://vpn.a. Run `tailscale logout` first",
  });
});

test("several login servers are told apart from one named twice", () => {
  expect(of(status(), prefs, ["https://vpn.a", "https://vpn.a/"]).several).toBe(false);
  expect(of(status(), prefs, ["https://vpn.a", "https://vpn.b"]).several).toBe(true);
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
  expect(of(status({ BackendState: "Starting", Peer: null }), prefs, []).state).toBe("unknown");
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
    throw new Error("tailscale timed out after 5s");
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

test("a key set that shares none with the known one has changed", () => {
  expect(net.mergeKeys(["a"], ["b"])).toBe("changed");
  expect(net.mergeKeys(["a"], ["a", "b"])).toEqual(["a", "b"]);
  expect(net.mergeKeys(["a"], [])).toEqual(["a"]);
  expect(net.mergeKeys([], ["b"])).toEqual(["b"]);
});

test("the known-hosts file is written and read back; foreign lines are dropped", () => {
  const map = new Map([
    [U2, ["ssh-ed25519 B"]],
    [U1, ["ssh-rsa C", "ssh-ed25519 A"]],
  ]);
  const text = net.knownHostsText(map);
  expect(text).toBe(
    `bakers-${U1} ssh-ed25519 A\nbakers-${U1} ssh-rsa C\nbakers-${U2} ssh-ed25519 B\n`,
  );
  const back = net.knownHosts(`github.com ssh-rsa X\n${text}bakers-nope ssh-rsa X\n`);
  expect(net.knownHostsText(back)).toBe(text);
  expect(net.knownHosts(null).size).toBe(0);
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
