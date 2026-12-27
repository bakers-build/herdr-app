// list/query: a server list's definition as a core/api.js query (filter, sort, paging).

/**
 * @param {any} def @param {any} ctx the caller's values for the conditions, such as args @param {number} page
 * @returns {import("../core/api.js").Query}
 */
export function toQuery(def, ctx, page) {
  const q = def.query ?? {};
  /** @type {any} */
  const out = {
    // A condition whose value is undefined does not apply (the caller has no value for it).
    filter: (q.filters ?? [])
      .map((/** @type {any} */ f) => [
        f.field,
        f.op,
        typeof f.value === "function" ? f.value(ctx) : f.value,
      ])
      .filter((/** @type {any[]} */ c) => c[2] !== undefined),
  };
  const any = q.any?.(ctx);
  if (any) out.any = any;
  if (q.sort) out.sort = q.sort;
  if (q.include) out.include = q.include;
  if (def.pager?.type === "more") {
    out.limit = def.pager.limit;
    out.offset = page * def.pager.limit;
  }
  return out;
}
