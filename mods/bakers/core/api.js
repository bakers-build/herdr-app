// core/api: reading bakers entities through JSON:API, with the developer's own sign-in.
// The CLI hands out a short-lived access token (`bakers auth token`, BAKERS-264); the mod
// keeps it in memory only, sends it with fetch to <base_url>/jsonapi/..., and asks the CLI
// again after a 401. An older CLI without that command is read through `bakers dropsh`
// instead, one process per request; both give the same JSON:API document.
// Each request names the CLI whose token it uses (X-Bakers-Client: bakers/<version>); without a
// readable version it goes out without that header.
import { BakersError, run, version } from "./cli.js";
import { normalize } from "./jsonapi.js";

/** @typedef {[string, string, (string | number | boolean | string[])?]} Condition [path, operator, value; IN and NOT IN take a list] */

/** A condition value as Drupal reads it: booleans as 1 or 0. @param {string | number | boolean} v */
const value = (v) => (typeof v === "boolean" ? (v ? "1" : "0") : String(v));
/** The conditions of `filter` hold all together; of those of `any`, one must hold.
 *  @typedef {{ filter?: Condition[], any?: Condition[], include?: string[], fields?: Record<string, string[]>, sort?: string, limit?: number, offset?: number, all?: boolean }} Query */

/** @typedef {{ base: string, token: string, client: string | null }} Session client: the CLI's version */

/** @type {Session | null} */
let session = null;
/** @type {"fetch" | "dropsh" | null} */
let mode = null;

/** The token request in flight, shared by parallel callers. @type {Promise<Session | null> | null} */
let pending = null;

/** How long a read of the CLI's version is kept, a failed one included: a server that refuses every
 *  token must not start a version process per request. */
const VERSION_AGE = 10 * 60_000;
/** The last read of the CLI's version, and when it began. @type {{ at: number, value: Promise<string | null> } | null} */
let versionRead = null;

function cliVersion() {
  if (!versionRead || Date.now() - versionRead.at > VERSION_AGE)
    versionRead = { at: Date.now(), value: version() };
  return versionRead.value;
}

export function _resetForTests() {
  session = null;
  mode = null;
  pending = null;
  versionRead = null;
}

/** @param {string} [stale] the token a request was refused with: refresh unless the session already holds a newer one */
async function token(stale) {
  if (session && session.token !== stale) return session;
  if (mode === "dropsh") return null;
  if (!pending) pending = askToken().finally(() => (pending = null));
  return pending;
}

async function askToken() {
  try {
    const [t, client] = await Promise.all([
      run(["auth", "token"], "bakers auth token"),
      cliVersion(),
    ]);
    session = { base: String(t.base_url).replace(/\/$/, ""), token: t.token, client };
    mode = "fetch";
    return session;
  } catch (/** @type {any} */ e) {
    if (/unknown command|unknown option|too many arguments/i.test(e?.message ?? "")) {
      mode = "dropsh";
      return null;
    }
    throw e;
  }
}

/** The signed-in server's address, once a token was handed out; null before and through dropsh. */
export const serverUrl = () => session?.base ?? null;

/** The server's own reason in an error document, or null. The hint it adds for a client without the
 *  X-Bakers-Client header says nothing about what failed, so it is no reason. @param {any} body */
function reason(body) {
  const errors = Array.isArray(body?.errors) ? body.errors : [];
  for (const e of errors) {
    const text = e?.detail || e?.title;
    if (text && !/X-Bakers-Client header missing/i.test(text)) return String(text);
  }
  return null;
}

/** @param {string} path @param {URLSearchParams} params */
async function get(path, params) {
  const q = params.toString();
  /** @type {string | undefined} */
  let staleToken;
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await token(staleToken);
    if (!s) return null;
    let r;
    try {
      r = await fetch(`${s.base}/jsonapi${path ? `/${path}` : ""}${q ? `?${q}` : ""}`, {
        headers: {
          Authorization: `Bearer ${s.token}`,
          Accept: "application/vnd.api+json",
          ...(s.client ? { "X-Bakers-Client": `bakers/${s.client}` } : {}),
        },
      });
    } catch (e) {
      throw new BakersError(path, null, `bakers offline: ${e instanceof Error ? e.message : e}`, {
        offline: true,
      });
    }
    if (r.status === 401 && attempt === 0) {
      staleToken = s.token;
      continue;
    }
    if (!r.ok) {
      /** @type {any} */
      let body = null;
      try {
        body = await r.json();
      } catch {
        // not JSON
      }
      throw new BakersError(path, r.status, reason(body) ?? `HTTP ${r.status}: ${path}`);
    }
    return r.json();
  }
  return null;
}

/** The conditions that all must hold and those of which one must; a single one of these simply must
 *  hold. @param {Query} q @returns {{ all: Condition[], any: Condition[] }} */
function conditions({ filter = [], any = [] }) {
  return any.length > 1 ? { all: filter, any } : { all: [...filter, ...any], any: [] };
}

/** @param {Query} q @param {number} offset */
function params(q, offset) {
  const p = new URLSearchParams();
  const { all, any } = conditions(q);
  if (any.length) p.set("filter[any][group][conjunction]", "OR");
  [...all, ...any].forEach(([path, op, v], i) => {
    p.set(`filter[f${i}][condition][path]`, path);
    p.set(`filter[f${i}][condition][operator]`, op);
    if (Array.isArray(v)) for (const x of v) p.append(`filter[f${i}][condition][value][]`, x);
    else if (v !== undefined) p.set(`filter[f${i}][condition][value]`, value(v));
    if (i >= all.length) p.set(`filter[f${i}][condition][memberOf]`, "any");
  });
  if (q.sort) p.set("sort", q.sort);
  if (q.include?.length) p.set("include", q.include.join(","));
  for (const [type, names] of Object.entries(q.fields ?? {}))
    p.set(`fields[${type}]`, names.join(","));
  if (q.limit != null) {
    p.set("page[limit]", String(q.limit));
    p.set("page[offset]", String(offset));
  }
  return p;
}

/** The same query for `bakers dropsh search`; it has no sparse fieldsets, so `fields` is not sent. @param {string} type @param {string} bundle @param {Query} q @param {number} offset */
function dropshArgs(type, bundle, q, offset) {
  const a = ["dropsh", "search", type, "--bundle", bundle];
  const { all, any } = conditions(q);
  // it only ANDs; the one list that asks for either is the closed tickets by machine
  if (any.length)
    throw new BakersError(
      `${type} search`,
      null,
      "Filtering by machine and No machine together needs a newer bakers CLI",
    );
  for (const [path, op, v] of all) {
    const val = Array.isArray(v) ? v.join(",") : v === undefined ? undefined : value(v);
    a.push(
      "--filter",
      op === "=" ? `${path}:${val}` : val === undefined ? `${path}:${op}` : `${path}:${op}:${val}`,
    );
  }
  if (q.sort) a.push("--sort", q.sort);
  if (q.include?.length) a.push("--include", ...q.include);
  if (q.limit != null) a.push("--limit", String(q.limit), "--offset", String(offset));
  return a;
}

/**
 * One entity by UUID, with its includes resolved.
 * @param {string} type @param {string} bundle @param {string} uuid @param {string[]} [include]
 */
export async function read(type, bundle, uuid, include = []) {
  await token();
  const doc =
    mode === "dropsh"
      ? await run(
          [
            "dropsh",
            "read",
            `${type}/${bundle}/${uuid}`,
            ...(include.length ? ["--include", ...include] : []),
          ],
          `${type} ${uuid}`,
        )
      : await get(`${type}/${bundle}/${uuid}`, params({ include }, 0));
  return normalize(doc).data;
}

/** The pages an `all` search reads before it gives up; a server that never ends its pages stops here. */
const MAX_PAGES = 400;

/**
 * Entities matching the conditions; with `all`, every page, or an error past MAX_PAGES: rows are
 * never left out silently.
 * @param {string} type @param {string} bundle @param {Query} [q]
 */
export async function search(type, bundle, q = {}) {
  await token();
  const out = [];
  let offset = q.offset ?? 0;
  for (let page = 0; ; page++) {
    const doc =
      mode === "dropsh"
        ? await run(dropshArgs(type, bundle, q, offset), `${type} search`)
        : await get(`${type}/${bundle}`, params(q, offset));
    const { data, next } = normalize(doc);
    out.push(...(data ?? []));
    if (!q.all || !next || q.limit == null) break;
    if (page + 1 >= MAX_PAGES)
      throw new BakersError(
        `${type} search`,
        null,
        `The bakers server holds more than ${MAX_PAGES * q.limit} rows for this list.`,
      );
    offset += q.limit;
  }
  return out;
}

/** The signed-in user's UUID, from the JSON:API index; null through dropsh, without one, or on any failure. */
export async function me() {
  try {
    /** @type {any} */
    const doc = await get("", new URLSearchParams());
    return doc?.meta?.links?.me?.meta?.id ?? null;
  } catch {
    return null;
  }
}
