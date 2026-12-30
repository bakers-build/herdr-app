// machine/ssh: the mod's own host file, and its one line in ~/.ssh/config, on real files.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, readlinkSync, symlinkSync } from "node:fs";
import { FW, machine, type SshHome, sshHome, TWO, VPS } from "../fixtures/ssh-home";
import { env, reset } from "../harness";

const { addLine, hasLine, writeHosts }: any = await import("../../mods/bakers/machine/ssh.js");

let h: SshHome;
beforeEach(() => {
  reset();
  h = sshHome();
});
afterEach(() => h.remove());
const writes = () => env.calls.filter((c) => c.fn === "writeTextFile").length;
const BY_HAND = "Put this line at the top of it yourself: Include bakers-machines";

test("the host file holds every machine with an address, readable by the user alone", async () => {
  await writeHosts([...TWO, machine("m-3", "no-address", null)]);
  const text = h.read(h.hosts) ?? "";
  expect(text.match(/^Host .*/gm)).toEqual(["Host bb-cw-framework", "Host bb-vps"]);
  expect(text).toStartWith("# ");
  expect(h.mode(h.hosts)).toBe(0o600);
  expect(h.read(h.config)).toBeNull();
});

test("it follows bakers: unchanged is not written, a gone machine leaves, an address changes", async () => {
  await writeHosts(TWO);
  await writeHosts(structuredClone(TWO));
  expect(writes()).toBe(1);
  await writeHosts([machine(FW, "cw-framework", "ssh://cw@100.64.0.9")]);
  const text = h.read(h.hosts) ?? "";
  expect(text).toContain("HostName 100.64.0.9");
  expect(text).not.toContain("Host bb-vps");
});

const OTHER = "0b7c1f0e-3333-4222-8333-444455556666";
/** What ssh itself makes of a host in the mod's file. */
function resolved(host: string) {
  const r = Bun.spawnSync(["ssh", "-F", h.hosts, "-G", host], { stdin: "ignore" });
  const got = Object.fromEntries(
    r.stdout
      .toString()
      .split("\n")
      .map((l) => l.split(" ") as [string, string]),
  );
  return { address: got.hostname, key: got.hostkeyalias };
}
const A = machine(FW, "vps", "ssh://cw@host-a");
const B = machine(VPS, "vps", "ssh://cw@host-b");
const C = machine(OTHER, "vps", "ssh://cw@host-c");
const at = (m: any, address: string) => ({ address, key: `bakers-${m.uuid}` });

test("a gone machine's name leads nowhere, not to another machine of that name", async () => {
  await writeHosts([B, A]);
  expect(resolved("bb-vps")).toEqual(at(B, "host-b"));
  expect(resolved("bb-vps-2")).toEqual(at(A, "host-a"));
  await writeHosts([A]);
  expect(resolved("bb-vps").address).toEndWith(".invalid");
  expect(resolved("bb-vps-2")).toEqual(at(A, "host-a"));
  // a new one does not get it either, also after more loads
  await writeHosts([C, A]);
  await writeHosts([C, A]);
  expect(resolved("bb-vps").address).toEndWith(".invalid");
  expect(resolved("bb-vps-3")).toEqual(at(C, "host-c"));
  // back in bakers, it has its own name again
  await writeHosts([C, B, A]);
  expect(resolved("bb-vps")).toEqual(at(B, "host-b"));
  expect(h.read(h.hosts)).not.toContain(".invalid");
});

test("a new machine that sorts first, or a rename, takes no name from another", async () => {
  await writeHosts([A]);
  await writeHosts([B, A]);
  expect(resolved("bb-vps")).toEqual(at(A, "host-a"));
  expect(resolved("bb-vps-2")).toEqual(at(B, "host-b"));
  await writeHosts([B, { ...A, name: "box" }]);
  expect(resolved("bb-vps")).toEqual(at(A, "host-a"));
});

test("a server that says no address of any machine changes nothing", async () => {
  await writeHosts(TWO);
  const before = h.read(h.hosts);
  await writeHosts(TWO.map((m) => ({ ...m, address: undefined })));
  expect(h.read(h.hosts)).toBe(before);
});

test("an empty list changes nothing, and machines without an address make no file", async () => {
  await writeHosts([machine(FW, "a", null)]);
  expect(h.read(h.hosts)).toBeNull();
  await writeHosts(TWO);
  await writeHosts([]);
  expect(h.read(h.hosts)).toContain("bb-vps");
  await writeHosts([machine(FW, "a", null)]);
  expect(h.read(h.hosts)).not.toContain("Host ");
});

test.each([
  ["Include bakers-machines\n", true],
  ["# mine\n\n  include = ~/.ssh/bakers-machines\nHost x\n", true],
  ['Include "conf.d/*" bakers-machines\r\nHost x\r\n', true],
  ["User me\nInclude bakers-machines", true],
  ["Host x\n  User me\nInclude bakers-machines\n", false],
  ["Match all\nInclude bakers-machines\n", false],
  ["#Include bakers-machines\n", false],
  ["Include bakers-machines-old\n", false],
  ["", false],
])("the line counts only above every Host and Match: %j", async (text, want) => {
  h.put(h.config, text);
  expect(await hasLine()).toBe(want);
});

test("the line goes on top, the rest stays byte for byte, and never twice", async () => {
  const mine = "Host a\r\n\tUser  b\n\n# end without newline";
  h.put(h.config, mine);
  Bun.spawnSync(["chmod", "640", h.config]);
  await addLine();
  await addLine();
  expect(h.read(h.config)).toBe(`Include bakers-machines\n${mine}`);
  expect(h.mode(h.config)).toBe(0o640);
  expect(await hasLine()).toBe(true);
});

test("a missing config is made for the user alone, also without ~/.ssh", async () => {
  h.remove();
  h = sshHome(false);
  expect(await hasLine()).toBe(false);
  await addLine();
  expect(h.read(h.config)).toBe("Include bakers-machines\n");
  expect(h.mode(h.config)).toBe(0o600);
  expect(h.mode(`${h.dir}/.ssh`)).toBe(0o700);
});

test("a config that is a link is left alone, a dangling one too; the line is shown", async () => {
  const target = `${h.dir}/dotfile`;
  h.put(target, "Host a\n");
  symlinkSync(target, h.config);
  await expect(addLine()).rejects.toThrow(BY_HAND);
  expect(h.read(target)).toBe("Host a\n");
  Bun.spawnSync(["rm", target]);
  await expect(addLine()).rejects.toThrow(BY_HAND);
  expect(h.read(target)).toBeNull();
  expect(readlinkSync(h.config)).toBe(target);
  // put in by hand, it counts
  h.put(target, "Include bakers-machines\n");
  await addLine();
  expect(await hasLine()).toBe(true);
});

test("a config that cannot be read, or changes meanwhile, is left alone", async () => {
  h.put(h.config, "Host a\n");
  const write = env.writeText;
  env.writeText = (path, text, expected) => {
    h.put(h.config, "Host b\n");
    return write(path, text, expected);
  };
  await expect(addLine()).rejects.toThrow(BY_HAND);
  expect(h.read(h.config)).toBe("Host b\n");
  env.readText = async () => {
    throw new Error("Permission denied");
  };
  expect(await hasLine()).toBe(false);
  await expect(addLine()).rejects.toThrow(`Permission denied. ${BY_HAND}`);
});

test("a config edited while the mod looks at it keeps that edit", async () => {
  h.put(h.config, "Host a\n");
  const exec = env.exec;
  env.exec = (cmd, args, opts) => {
    h.put(h.config, "Host b\n");
    return exec(cmd, args, opts);
  };
  await expect(addLine()).rejects.toThrow(BY_HAND);
  expect(h.read(h.config)).toBe("Host b\n");
});

test("on Windows there is no sh: Herdr makes the files", async () => {
  env.platform = "windows";
  env.exec = async () => {
    throw new Error("no sh");
  };
  mkdirSync(`${h.dir}/.ssh`, { recursive: true });
  await writeHosts(TWO);
  await addLine();
  expect(h.read(h.hosts)).toContain("Host bb-vps");
  expect(await hasLine()).toBe(true);
});
