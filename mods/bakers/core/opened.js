// core/opened: the open objects, each a tab of the tab bar until the user closes it. One of
// them may be the preview, which the next preview replaces where it stands. The list holds kinds and ids
// only, and no Herdr tab is made for an object. A kind ("front.object", core/side.js) also has
//   open(id, { as })   shows an object; it calls noteOpen before it selects the object
//   select(id | null)  sets the kind's object while something else is in front
// An object that lost its tab is not its kind's selected one either, so nothing leads back to it.
import { shared } from "herdr";
import { front, showTerminals } from "./front.js";
import { all, get } from "./registry.js";
import { share } from "./signal.js";

/** @typedef {{ kind: string, id: string, preview?: boolean }} Entry */
/** @typedef {"lasting" | "preview" | "same"} As how an object opens: for good, in the preview, or by
 *  its own tab, which stays what it is */

const KEY = "bakers.openTabs";

const kinds = () => all("front.object").map((d) => /** @type {string} */ (d.id));
/** @param {string} kind @returns {string | null} */
const selectedOf = (kind) => get("front.object", kind)?.id() ?? null;

/** What is kept; an older version kept nothing, so what it had open counts. @returns {Entry[]} */
function entries() {
  const kept = shared(KEY);
  if (kept == null)
    return kinds().flatMap((kind) => {
      const id = selectedOf(kind);
      return id === null ? [] : [{ kind, id }];
    });
  return Array.isArray(kept) ? kept.filter((e) => get("front.object", e?.kind)) : [];
}

/** @param {Entry[]} list @param {string} kind @param {string} id */
const indexOf = (list, kind, id) => list.findIndex((e) => e.kind === kind && e.id === id);

/** A kind whose selected object has no tab any more goes to its last one that has.
 *  @param {Entry[]} list @param {string} [but] a kind about to select another */
function settle(list, but) {
  for (const kind of kinds()) {
    const id = selectedOf(kind);
    if (kind === but || id === null || indexOf(list, kind, id) >= 0) continue;
    get("front.object", kind).select(list.filter((e) => e.kind === kind).at(-1)?.id ?? null);
  }
}

/** The tabs from left to right.
 *  @returns {{ kind: string, id: string, label: string, preview: boolean, front: boolean }[]} */
export function openTabs() {
  const now = front();
  return entries().map(({ kind, id, preview }) => ({
    kind,
    id,
    label: get("front.object", kind).label(id),
    preview: preview === true,
    front: kind === now && selectedOf(kind) === id,
  }));
}

/** Gives an object about to be shown its tab. @param {string} kind @param {string} id @param {As} [as] */
export function noteOpen(kind, id, as = "lasting") {
  const list = entries();
  const at = indexOf(list, kind, id);
  if (at >= 0) {
    if (as === "lasting") list[at] = { kind, id };
  } else {
    const old = as === "preview" ? list.findIndex((e) => e.preview) : -1;
    const entry = as === "preview" ? { kind, id, preview: true } : { kind, id };
    list.splice(old < 0 ? list.length : old, old < 0 ? 0 : 1, entry);
  }
  share(KEY, list);
  settle(list, kind);
}

/** Shows an open object, as a click on its tab. @param {string} kind @param {string} id */
export const showObject = (kind, id) => get("front.object", kind)?.open(id, { as: "same" });

/** Closes an object's tab; nothing that belongs to it ends. The one in front gives way to its
 *  neighbour, else to the terminals. @param {string} kind @param {string} id */
export function closeObject(kind, id) {
  const list = entries();
  const at = indexOf(list, kind, id);
  if (at < 0) return;
  const inFront = front() === kind && selectedOf(kind) === id;
  const rest = list.filter((_, i) => i !== at);
  share(KEY, rest);
  if (inFront) {
    const next = rest[at] ?? rest[at - 1];
    if (next) showObject(next.kind, next.id);
    else showTerminals();
  }
  settle(rest);
}
