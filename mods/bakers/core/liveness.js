// core/liveness: whether a process that reports to the server is online, by the bakers CLI's own
// rule. The status alone can be out of date: after a crash nobody
// reports offline.
import { toMs } from "./format.js";

/** The age at which a heartbeat no longer counts, as in the CLI. */
const STALE_MS = 600_000;

/** Whether both signs of life have lapsed: the heartbeat and the lease. @param {any} attrs @param {number} nowMs */
export function isSilent(attrs, nowMs) {
  const seen = toMs(attrs.last_seen);
  const lease = toMs(attrs.lease_expires_at);
  return (!seen || nowMs - seen > STALE_MS) && (lease === null || lease < nowMs);
}

/**
 * Status online, a heartbeat at most 600 seconds old, and a lease that has not lapsed.
 * @param {any} attrs status, last_seen, lease_expires_at as the server sends them
 * @param {number} nowMs
 */
export function isOnline(attrs, nowMs) {
  if (attrs?.status !== "online") return false;
  const seen = toMs(attrs.last_seen);
  if (!seen || nowMs - seen > STALE_MS) return false;
  const lease = toMs(attrs.lease_expires_at);
  return lease === null || lease >= nowMs;
}
