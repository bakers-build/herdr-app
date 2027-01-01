// ticket/reads: what the ticket module reads when something is stale (core/stale.js): the tickets and
// their runs, which the tree, the tab bar and the My runs count always draw, and the comments
// of the ticket in front.
import { front } from "../core/front.js";
import { getStore, publishMyRuns } from "./store.js";
import { selectedTicket } from "./tabs.js";

export const reads = {
  types: ["tickets", "runs", "comments"],
  /** @param {string} type */
  onScreen: (type) => type !== "comments" || (front() === "ticket" && selectedTicket() !== null),
  /** After a full read no detail held is fresh any more: nothing to mark.
   *  @param {string} type @param {boolean} full */
  stale(type, full) {
    if (!full && type === "comments") getStore().markStale();
  },
  behind() {
    const open = selectedTicket();
    const failed = open !== null && getStore().failureOf(open) !== null;
    return [...(getStore().isBehind() ? ["tickets"] : []), ...(failed ? ["comments"] : [])];
  },
  /** @param {import("../core/changes.js").Uuids} gone */
  drop(gone) {
    getStore().drop(gone);
    publishMyRuns();
  },
  /** @param {{ full: boolean, types: string[], changed: import("../core/changes.js").Uuids | null }} o
   */
  async read({ full, types, changed }) {
    const store = getStore();
    if (full) {
      await store.readAll();
      return publishMyRuns();
    }
    const work = [];
    const open = selectedTicket();
    if (types.includes("comments") && open) {
      store.markStale();
      // its failure is kept with the ticket (failureOf): the tickets read beside it did not fail
      work.push(store.readComments(open).catch(() => undefined));
    }
    if (types.includes("tickets") || types.includes("runs"))
      work.push(store.readChanges(changed).then(publishMyRuns));
    await Promise.all(work);
  },
  /** The refresh begun with it reads the selected ticket too: that one is not read twice.
   *  @param {string} type @param {string} id @param {{ full: boolean }} o */
  async one(type, id, { full }) {
    const store = getStore();
    if (type === "comments") return store.readComments(id);
    // the failure is the store's to tell (loadError)
    await (full ? store.ensure(id) : store.ticket(id)).then(publishMyRuns, publishMyRuns);
  },
  /** @param {unknown} error */
  failed: (error) => getStore().fallBehind(error),
};
