// A real home folder in a temp directory: readTextFile, writeTextFile and `sh` work on it as in
// Herdr (writeTextFile refuses a stale snapshot and writes through a link), so the mod's ssh files
// are tested as files. Machines m-1 and m-2 have an address.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "../harness";

export const FW = "0b7c1f0e-1111-4222-8333-444455556666";
export const VPS = "0b7c1f0e-2222-4222-8333-444455556666";
export const machine = (uuid: string, name: string, address: string | null | undefined) => ({
  uuid,
  hostKey: `key-${name}`,
  name,
  max: null,
  taken: null,
  owner: null,
  address,
  sshUser: null,
  privateNetwork: null,
});
export const TWO = [
  machine(FW, "cw-framework", "ssh://cw@bb-cw-framework"),
  machine(VPS, "vps", "ssh://root@100.64.0.3:2222"),
];

export type SshHome = {
  dir: string;
  config: string;
  hosts: string;
  read: (path: string) => string | null;
  put: (path: string, text: string) => void;
  mode: (path: string) => number;
  remove: () => void;
};

/** @param ssh whether ~/.ssh exists */
export function sshHome(ssh = true): SshHome {
  const dir = mkdtempSync(join(tmpdir(), "bakers-ssh-"));
  if (ssh) mkdirSync(join(dir, ".ssh"), { mode: 0o700 });
  const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null);
  env.home = dir;
  env.readText = async (path) => read(path);
  env.writeText = async (path, text, expected) => {
    if (read(path) !== expected) throw new Error("The file changed outside Herdr. Reload.");
    writeFileSync(path, text);
    return null;
  };
  const before = env.exec;
  env.exec = async (cmd, args, opts: any) => {
    if (cmd !== "sh" || opts?.on || !String(args[2] ?? "").startsWith(dir))
      return before(cmd, args, opts);
    const r = Bun.spawnSync([cmd, ...args], { stderr: "pipe" });
    return { code: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString() };
  };
  return {
    dir,
    config: join(dir, ".ssh/config"),
    hosts: join(dir, ".ssh/bakers-machines"),
    read,
    put: (path, text) => writeFileSync(path, text),
    mode: (path) => statSync(path).mode & 0o777,
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
