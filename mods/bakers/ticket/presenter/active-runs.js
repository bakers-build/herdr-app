// ticket/presenter/active-runs: the signed-in user's active runs as the rows of the list at the lower
// left: one for each run, since a click opens a run, not a ticket.
import { toMs } from "../../core/format.js";
import { isActiveRun } from "../../run/model.js";
import { asksFor, dotOf } from "../../run/presenter/dot.js";
import { statusOfRuns, terminalOfRun } from "../../run/state.js";
import { runReason } from "../terminal.js";

/**
 * @typedef {{ key: string, ticket: string, title: string,
 *   dot: import("../../core/side.js").RowDot | null, needs: string | null, reason: string | null,
 *   terminal: string | null }} ActiveRun
 *   key: the run's uuid; needs: what a blocked run waits for; reason: why it cannot be opened;
 *   terminal: its address
 * @typedef {{ records: any[], me: string | null,
 *   runner: (uuid: string | null) => import("../../runner/model.js").Runner | null,
 *   machine: (uuid: string | null) => { name: string } | null,
 *   terminals: (id: string, uuid: string) => any[], now: number }} Known
 *   records: the store's; me: who is signed in; terminals: the live ones of a ticket
 */

/** @param {any} record @param {import("../../run/model.js").Run} run
 *  @param {import("../../runner/model.js").Runner} runner @param {Known} known */
function rowOf(record, run, runner, { machine, terminals, now }) {
  const terminal = terminalOfRun(run, terminals(record.id, record.uuid));
  // the list of runs holds neither: its runner tells both
  const on = { ...run, executor: runner.executor };
  const claim_machine = machine(runner.machine)?.name ?? null;
  const reason = runReason({ runs: [on], claim_machine }, terminal);
  const status = statusOfRuns([run], terminal ? [terminal] : [], now);
  const asks = asksFor(status);
  return {
    blocked: asks !== null,
    started: toMs(run.started_at) ?? Number.POSITIVE_INFINITY,
    row: {
      key: run.uuid,
      ticket: record.id,
      title: record.title,
      dot: dotOf(status, now, reason),
      needs: asks && `needs you · ${asks}`,
      reason,
      terminal: terminal?.address ?? null,
    },
  };
}

/** Those that wait for you first, then the newest; equal ones by identifier, so no row jumps.
 *  @param {ReturnType<typeof rowOf>} a @param {ReturnType<typeof rowOf>} b */
function inOrder(a, b) {
  if (a.blocked !== b.blocked) return a.blocked ? -1 : 1;
  if (a.started !== b.started) return a.started > b.started ? -1 : 1;
  return (
    a.row.ticket.localeCompare(b.row.ticket, "en", { numeric: true }) ||
    a.row.key.localeCompare(b.row.key)
  );
}

/** The runs going on, on the user's own runners that are online. @param {Known} known
 *  @returns {ActiveRun[]} */
export function activeRuns(known) {
  const { records, me, runner } = known;
  if (!me) return [];
  const rows = [];
  for (const record of records)
    for (const run of record.runs.filter(isActiveRun)) {
      const its = runner(run.runner);
      if (its?.online && its.owner?.uuid === me) rows.push(rowOf(record, run, its, known));
    }
  return rows.sort(inOrder).map(({ row }) => row);
}
