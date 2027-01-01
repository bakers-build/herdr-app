// The server's list of changes (bakers_change_list) for the tests: what stands in the returned array is
// numbered in its order, and an answer names what came after the number asked from.
import { env } from "../harness";

/** Type, uuid and operation ("changed" without one). */
export type Named = [type: string, uuid: string, operation?: string];

export function changeList(): Named[] {
  const names: Named[] = [];
  const before = env.exec;
  env.exec = async (cmd, argv, o) => {
    if (argv[1] !== "bakers_change_list") return before(cmd, argv, o);
    const { last } = JSON.parse(argv[3]);
    const changes = (last === undefined ? [] : names.slice(last)).map(
      ([type, uuid, operation = "changed"]) => ({ type, uuid, operation }),
    );
    const answer = { changes, last: names.length, more: false, full_read: last === undefined };
    return { code: 0, stdout: JSON.stringify(answer), stderr: "" };
  };
  return names;
}
