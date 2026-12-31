// Runners and machines as the signed-in user u-me sees them: this computer is cw-macbook, Herdr
// calls cw-framework "worker", vps belongs to pg and Herdr does not know it.
import { env } from "../harness";
import { backend } from "./shop";

type Result = { code: number; stdout: string; stderr: string };
export const ok = (stdout = ""): Result => ({ code: 0, stdout, stderr: "" });

export const MACHINES = [
  { id: "m1", name: "cw-framework", address: "ssh://fw", max: 20, taken: 7, owner: "u-me" },
  { id: "m2", name: "cw-macbook", address: "ssh://mb", owner: "u-me" },
  { id: "m3", name: "vps", address: "ssh://vps", owner: "u-pg", max: 4, taken: 0 },
];
/** herdr on cw-framework is offline and yours, api on cw-macbook is online, vps is pg's. */
export const RUNNERS = [
  {
    id: "c1",
    label: "cw-framework · acme-shop",
    name: "conductor",
    status: "offline",
    folder: "/projects/acme-shop",
    machineId: "m1",
    owner: "u-me",
    project: "p1",
    assignment: "allow",
  },
  {
    id: "c2",
    label: "cw-macbook · acme-shop",
    name: "qa",
    folder: "/work/acme-shop",
    machineId: "m2",
    owner: "u-me",
    project: "p1",
    autostart: true,
  },
  {
    id: "c3",
    label: "vps · acme-shop",
    status: "offline",
    folder: "/srv/acme-shop",
    machineId: "m3",
    owner: "u-pg",
    project: "p1",
  },
];

export type World = {
  /** Changed by a test between two reads. */
  runners: any[];
  machines: any[];
  /** machine_id by Herdr name, "" for this computer. */
  ids: Record<string, string>;
  /** Answers `runner start` and `runner stop`. */
  runner: (verb: "start" | "stop", cmd: string, args: string[], opts: any) => Promise<Result>;
  /** Answers the check whether a space's folder is there. */
  folder: (path: string, on: string | null) => Promise<Result>;
  /** Answers why it is not: `ls -d` there. */
  ls: (path: string) => Promise<Result>;
  /** Every runner call as [cmd, args, options]. */
  started: [string, string[], any][];
};

/** Serves the world; `extra` as backend's. */
export function world(extra: Record<string, any> = {}): World {
  const { jsonapi, ...tools } = extra;
  const w: World = {
    runners: structuredClone(jsonapi?.runners ?? RUNNERS),
    machines: structuredClone(jsonapi?.machines ?? MACHINES),
    ids: { "": "cw-macbook", worker: "cw-framework" },
    runner: async () => ok(),
    folder: async () => ok(),
    ls: async (path) => ({
      code: 2,
      stdout: "",
      stderr: `ls: cannot access '${path}': No such file or directory\n`,
    }),
    started: [],
  };
  backend({
    ...tools,
    jsonapi: {
      users: [
        { id: "u-me", display_name: "Pascal Glass" },
        { id: "u-pg", display_name: "pg" },
      ],
      ...jsonapi,
      runners: w.runners,
      machines: w.machines,
    },
  });
  const cli = env.exec;
  env.machines = [
    { name: null, layout: "ready" },
    { name: "worker", layout: "ready" },
  ];
  env.exec = async (cmd, args, opts: any) => {
    const line = [cmd, ...args].join(" ");
    if (line.includes("machine.config.js")) return ok(`${w.ids[opts?.on ?? ""] ?? ""}\n`);
    if (line.includes("test -d")) return w.folder(args.at(-1) ?? "", opts?.on ?? null);
    if (line.includes("ls -d")) return w.ls(args.at(-1) ?? "");
    const verb = /runner (start|stop)/.exec(line)?.[1] as "start" | "stop" | undefined;
    if (!verb) return cli(cmd, args, opts);
    w.started.push([cmd, args, opts]);
    return w.runner(verb, cmd, args, opts);
  };
  return w;
}
