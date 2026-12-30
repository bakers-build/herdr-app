// Where a branch's test window lives, and the environment that keeps it apart from the everyday
// Herdr: a Herdr home, a herdr-core and a PATH of its own, but the developer's own sign-in.
import { createHash } from "node:crypto";
import { delimiter, dirname, join } from "node:path";

export type Env = Record<string, string | undefined>;

export type Place = {
  key: string;
  /** HC_SESSION of the test window's herdr-core. */
  session: string;
  /** Holds everything below, up to `bin`. */
  dir: string;
  /** Marks the folder as made by try: the branch and its commit. */
  record: string;
  code: string;
  home: string;
  socket: string;
  log: string;
  bin: string;
  /** Where herdr-core keeps this session's state, outside `dir`. */
  coreState: string;
  /** The ref in the checkout that holds the fetched commit. */
  ref: string;
};

/** The folder of every test window. */
export const tryRoot = (userHome: string) => join(userHome, ".herdr-try");

/** The folder's name is short, as it is part of socket paths; the hash tells feat/a from feat-a. */
export function placeOf(branch: string, env: Env, userHome: string): Place {
  const hash = createHash("sha256").update(branch).digest("hex").slice(0, 6);
  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "-")
    .slice(0, 16);
  const key = `${slug}-${hash}`;
  const session = `try-${hash}`;
  const dir = join(tryRoot(userHome), key);
  return {
    key,
    session,
    dir,
    record: join(dir, "try.json"),
    code: join(dir, "code"),
    home: join(dir, "home"),
    socket: join(dir, "hc.sock"),
    log: join(dir, "herdr.log"),
    bin: join(dir, "bin"),
    coreState: join(
      env.XDG_STATE_HOME || join(userHome, ".local", "state"),
      "herdr-core",
      session,
    ),
    ref: `refs/herdr-try/${key}`,
  };
}

/** `base` for the test window. `try` may run in a terminal of the everyday Herdr, whose HC_* and
 *  Herdr variables lead to the everyday core and home. */
export function tryEnv(
  base: Env,
  place: Place,
  tools: { herdr: string; core: string },
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base))
    if (v !== undefined && !/^HC_|^HERDR_APP_(HOME|ID)$/.test(k)) env[k] = v;
  const path = [place.bin, dirname(tools.herdr), dirname(tools.core), env.PATH].filter(Boolean);
  return {
    ...env,
    HERDR_APP_HOME: place.home,
    // Both: HC_SOCKET, or `socket` in herdr-core's config, decides over the session.
    HC_SESSION: place.session,
    HC_SOCKET: place.socket,
    // The app is the everyday Herdr's, too: a test window must not replace it.
    HERDR_APP_NO_UPDATE: "1",
    HERDR_APP_ID: "herdr-app-try",
    PATH: path.join(delimiter),
  };
}

const quote = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;

/** A `bakers` for the test window that calls the `real` one with the herdr-core `try` was started
 *  with: a runner started there belongs to the everyday core and outlives the test window. */
export function bakersWrapper(real: string, base: Env): string {
  const core = ["HC_SESSION", "HC_SOCKET"].map((name) => {
    const value = base[name];
    return value === undefined ? `unset ${name}` : `export ${name}=${quote(value)}`;
  });
  return ["#!/bin/sh", ...core, `exec ${quote(real)} "$@"`, ""].join("\n");
}

/** The longest path of a Unix socket on macOS; Linux allows a few more. */
const MAX_SOCKET = 103;

/** Throws when a socket of the test window would have too long a path. */
export function checkSockets(place: Place): void {
  const sockets = [
    join(place.home, "herdr-app.sock"),
    // herdr-core names its holders' sockets after its own, with 8 hex digits.
    place.socket.replace(/\.sock$/, ".holder.00000000.sock"),
  ];
  for (const path of sockets)
    if (Buffer.byteLength(path) > MAX_SOCKET)
      throw new Error(
        `${place.dir} is too deep: the socket ${path} may have at most ${MAX_SOCKET} bytes`,
      );
}
