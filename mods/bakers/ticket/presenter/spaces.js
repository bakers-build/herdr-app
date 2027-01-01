// ticket/presenter/spaces: a ticket's rows in the modal Spaces (runner/view/spaces.js): each runner
// that worked on it, with the worktree of its newest run that has one. bakers keeps a run's folder
// after it ended, so the rows are there in review and between two runs.
import { classify } from "../../core/errors.js";
import { toMs } from "../../core/format.js";
import {
  connectionTexts,
  inOrder,
  ownerName,
  rowAt,
  whyUnread,
} from "../../runner/presenter/spaces.js";
import { getRunners } from "../../runner/store.js";
import { getStore, readPending, requestTicket } from "../store.js";

/** @typedef {import("../../run/model.js").Run} Run */

/** The runtimes with a disk of their own: the machine's folder is filled once, then stale. */
const VMS = ["microsandbox", "sbx"];

/** By start; a run that has not started has no folder either. @param {Run} a @param {Run} b */
const newestFirst = (a, b) => (toMs(b.started_at) ?? 0) - (toMs(a.started_at) ?? 0);

/** The newest run with a folder of each runner; a runner nobody tells counts as one.
 *  @param {string} id @returns {Run[]} */
function placed(id) {
  /** @type {Run[]} */
  const runs = getStore().cached(id)?.runs ?? [];
  /** @type {Map<string | null, Run>} */
  const newest = new Map();
  for (const r of runs.filter((r) => r.folder).sort(newestFirst))
    if (!newest.has(r.runner)) newest.set(r.runner, r);
  return [...newest.values()];
}

/** Whether the ticket is being read because what is known of it is older than the last Refresh: a
 *  run may have come since, in another folder. @param {string} id */
const isOutdated = (id) => !getStore().isFresh(id) && readPending(id);

/** @param {string} id the ticket's identifier
 *  @returns {import("../../runner/presenter/spaces.js").SpaceRow[]} */
export function ticketSpaces(id) {
  const again = isOutdated(id) ? "The ticket is being read again…" : null;
  return inOrder(
    placed(id).map((r) => {
      const runner = getRunners().runner(r.runner);
      return rowAt(r.machine, {
        runner: r.runner ?? "",
        label: runner?.label ?? "Runner",
        online: Boolean(runner?.online),
        owner: ownerName(runner),
        folder: r.folder,
        name: id,
        reason: VMS.includes(r.runtime ?? "")
          ? `Run ${r.number ?? "?"} worked in a VM: its files are not on the machine`
          : again,
      });
    }),
  );
}

/** Has a ticket read that was not since the last Refresh: that brings no folders, and the palette
 *  opens the modal for any ticket and keeps what it read to itself. A failed read is tried again only
 *  when the modal opens. @param {string} id @param {boolean} first the modal opens */
export function readTicketSpaces(id, first) {
  const s = getStore();
  if (s.isFresh(id) || readPending(id)) return;
  if (first || !s.failureOf(id)) requestTicket(id);
}

/** Why the ticket's last read failed; null while it is read again. @param {string} id
 *  @returns {string | null} */
export const whyTicketUnread = (id) =>
  readPending(id) ? null : (classify(getStore().failureOf(id))?.message ?? null);

/** Why the ticket has no row. @param {string} id @returns {string} */
export function whyNoTicketSpace(id) {
  const failure = whyTicketUnread(id);
  if (failure) return failure;
  if (!getStore().cached(id) || isOutdated(id)) return `Loading ${id}…`;
  const runs = placed(id);
  if (!runs.length) return "The folder of this ticket is not known: no run has worked yet";
  return (
    connectionTexts(runs.map((r) => r.machine)) ||
    whyUnread() ||
    "The machine of this ticket's runs is not known"
  );
}
