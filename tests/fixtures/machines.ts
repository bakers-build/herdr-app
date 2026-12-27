// The user's bakers machines, Herdr's own entries and the private network, for the tests of the
// connections: `hc machine` and tailscale answered from what a test sets here.
import { env } from "../harness";

const state: any = await import("../../mods/bakers/machine/state.js");

export const uuid = (n: number) => `0b7c1f0e-1111-4222-8333-44445555666${n}`;
export const KEY = "ssh-ed25519 AAAA1";
export const FILE = "/home/dev/.config/herdr-app/bakers-known-hosts";

/** A bakers machine: `ssh://cw@bb-<n>`, machine_id key-<n>. */
export const machine = (n: number, name: string, extra: any = {}) => ({
  uuid: uuid(n),
  hostKey: `key-${n}`,
  name,
  max: null,
  taken: null,
  owner: null,
  address: `ssh://cw@bb-${n}`,
  sshUser: null,
  privateNetwork: null,
  ...extra,
});
export const peer = (n: number, extra: any = {}) => ({
  DNSName: `bb-${n}.net.example.`,
  TailscaleIPs: [`100.64.0.${n}`],
  Online: true,
  sshHostKeys: [KEY],
  ...extra,
});

export type HcWorld = {
  entries: any[];
  /** The machine whose core answers at a host; a test changes it. Each core is `core-<host>`. */
  cores: Record<string, string>;
  /** Instead of dialling: what an add by this name or to this host gets. */
  refuse: Record<string, { kind: string; message: string; hint?: string }>;
  /** An add to this host waits for it. */
  slow: Record<string, Promise<void>>;
  tailscale: { status: any; prefs: any };
  /** The changing calls, as ["add", name, host], ["rm", name], ["rename", name, to]. */
  changed: () => string[][];
};

const refused = (e: any) => ({
  code: 1,
  stdout: "",
  stderr: JSON.stringify({ error: { hint: "", ...e } }),
});
const ok = (stdout = "{}") => ({ code: 0, stdout, stderr: "" });

/** Herdr with `entries`, this computer (bb-9) in the network with the peers bb-1 to bb-3. */
export function hcWorld(entries: any[] = []): HcWorld {
  const changed: string[][] = [];
  const w: HcWorld = {
    entries,
    cores: {},
    refuse: {},
    slow: {},
    tailscale: {
      status: {
        BackendState: "Running",
        Self: peer(9),
        Peer: { a: peer(1), b: peer(2), c: peer(3) },
      },
      prefs: { ControlURL: "https://vpn.a" },
    },
    changed: () => changed,
  };
  env.exec = async (cmd, args) => {
    if (cmd !== "tailscale") return { code: 1, stdout: "", stderr: "" };
    return ok(JSON.stringify(args[0] === "status" ? w.tailscale.status : w.tailscale.prefs));
  };
  env.hc = async (args) => {
    const [, verb, ...rest] = args;
    if (verb === "ls") return ok(JSON.stringify(w.entries));
    if (verb === "rm") {
      changed.push(["rm", rest[0]]);
      w.entries = w.entries.filter((e) => e.name !== rest[0]);
      return ok();
    }
    if (verb === "rename") {
      changed.push(["rename", rest[0], rest[1]]);
      w.entries = w.entries.map((e) => (e.name === rest[0] ? { ...e, name: rest[1] } : e));
      return ok();
    }
    const [name, via] = [rest[1], rest[3]];
    const host = via.split(" ").at(-1) as string;
    changed.push(["add", name, host]);
    await w.slow[host];
    const no = w.refuse[name] ?? w.refuse[host];
    if (no) return refused(no);
    if (w.entries.some((e) => e.name === name))
      return refused({ kind: "name_taken", message: `"${name}" is already a machine here` });
    const id = w.cores[host] ?? `core-${host}`;
    const same = w.entries.find((e) => e.id === id);
    if (same)
      return refused({
        kind: "already_added",
        // herdr-core 0.1.23, api.rs: the plain words only for the very same command
        message:
          same.via && same.target === via
            ? `that core is already added as ${same.name}`
            : `${via} answers as ${same.name}'s core: it looks like a copy of ${same.name}`,
      });
    w.entries = [...w.entries, { name, target: via, via: true, id, state: "connected" }];
    return ok();
  };
  return w;
}

let loads = 0;
/** A good load of the machines, by a known user. */
export const loaded = (machines: any[], extra: any = {}) =>
  state.setMachines({ machines, me: { uuid: "u-me" }, error: null, updated: ++loads, ...extra });
