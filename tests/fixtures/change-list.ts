// The server's list of changes (bakers_change_list) for the tests: the first answer gives only the
// number to ask from, the later ones name what stands in the returned array.
import { env } from "../harness";

/** Type, uuid and operation ("changed" without one). */
export type Named = [type: string, uuid: string, operation?: string];

export function changeList(): Named[] {
  const names: Named[] = [];
  const before = env.exec;
  let last = 0;
  env.exec = async (cmd, argv, o) => {
    if (argv[1] !== "bakers_change_list") return before(cmd, argv, o);
    last += 1;
    const changes = (last === 1 ? [] : names).map(([type, uuid, operation = "changed"]) => ({
      type,
      uuid,
      operation,
    }));
    const answer = { changes, last, more: false, full_read: last === 1 };
    return { code: 0, stdout: JSON.stringify(answer), stderr: "" };
  };
  return names;
}
