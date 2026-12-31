// ticket/presenter/fresh: the row below the tree: Refresh, and when everything was last read.
import { age } from "../../core/format.js";

/** @param {{ busy: boolean, at: number | null, now: number }} o busy: everything is being read;
 *  at: when that last succeeded, null: not yet
 *  @returns {{ label: string, age: string | null, disabled: boolean }} */
export const freshness = ({ busy, at, now }) => ({
  label: busy ? "Refreshing…" : "Refresh",
  age: at === null ? null : `updated ${age(now - at)} ago`,
  disabled: busy,
});
