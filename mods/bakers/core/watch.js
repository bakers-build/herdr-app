// core/watch: what happened to the terminals with a label since the last look: started, ended or stopped
// working. While Herdr does not report a host as ready, what was seen of it stays as it is; what the
// first looks at a host find is only remembered: Herdr (0.1.21) calls a host ready some 20 to
// 40 ms before it lists the terminals that live there. Its terminals may go a moment before it turns:
// an entry that went is remembered a few looks longer, and counts as live again if the host turns.
import { machineIn } from "./herdr.js";

/** How many more looks, one per second, an entry whose terminal went is remembered. */
const GONE_LOOKS = 5;
/** In how many looks at a host that is ready for the first time its terminals are only remembered; one
 *  that really starts in these seconds is not told. */
const FIRST_LOOKS = 5;

/** @typedef {{ id: string, status: string | null, gone: number }} Entry a labelled terminal: what its
 *  label names, its status, for how many looks it has been gone (0: live) */
/** @typedef {Map<string, Entry>} Entries address -> entry */
/** @typedef {Map<string | null, { looks: number, entries: Entries }>} Seen host (null: this computer) ->
 *  how often it was looked at while ready, and its entries */
/** @typedef {{ id: string, kind: "started" | "ended" | "stopped" }} Event */

/** The live terminals with the label, by host. @param {any[]} list @param {string} label
 *  @returns {Map<string | null, Entries>} */
function entriesOf(list, label) {
  /** @type {Map<string | null, Entries>} */
  const found = new Map();
  for (const t of list) {
    const id = t?.labels?.[label];
    if (t?.state !== "live" || !id) continue;
    const address = String(t.address);
    const host = machineIn(address);
    const entries = found.get(host) ?? new Map();
    found.set(host, entries.set(address, { id, status: t.status ?? null, gone: 0 }));
  }
  return found;
}

/**
 * What happened to the labelled terminals since the last look. Starts come last: of several events of
 * one id, the last one says what to expect of the server.
 * @param {Seen | null} seen the last look, null at the first @param {any[]} terminals
 * @param {any[]} hosts @param {string} label whose value names what a terminal belongs to
 * @returns {{ seen: Seen, events: Event[] }}
 */
export function observe(seen, terminals, hosts, label) {
  const found = entriesOf(terminals, label);
  const local = hosts.find((m) => m.name === null);
  const ready = hosts.filter((m) => m.layout === "ready").map((m) => m.name);
  if (!local) ready.push(null);
  /** @type {Seen} */
  const next = new Map(seen ?? []);
  /** @type {Record<Event["kind"], Event[]>} */
  const events = { stopped: [], ended: [], started: [] };
  const add = (/** @type {Event["kind"]} */ kind, /** @type {Entry} */ entry) =>
    events[kind].push({ id: entry.id, kind });
  // Entries that went just before their host turned went with it: they count as live again.
  for (const [host, { looks, entries }] of next)
    if (!ready.includes(host)) {
      const live = new Map(
        [...entries].map(([address, entry]) => [address, { ...entry, gone: 0 }]),
      );
      next.set(host, { looks, entries: live });
    }
  for (const host of ready) {
    const { looks, entries: before } = seen?.get(host) ?? { looks: 0, entries: new Map() };
    const now = found.get(host) ?? new Map();
    next.set(host, { looks: looks + 1, entries: now });
    for (const [address, entry] of now) {
      const was = before.get(address);
      if (!was || was.gone || was.id !== entry.id) {
        if (looks >= FIRST_LOOKS) add("started", entry);
      } else if (was.status === "working" && entry.status !== "working") add("stopped", entry);
    }
    for (const [address, entry] of before) {
      if (!entry.gone && now.get(address)?.id !== entry.id) add("ended", entry);
      if (!now.has(address) && entry.gone < GONE_LOOKS)
        now.set(address, { ...entry, gone: entry.gone + 1 });
    }
  }
  return { seen: next, events: [...events.stopped, ...events.ended, ...events.started] };
}
