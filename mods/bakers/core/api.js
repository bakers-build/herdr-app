// core/api: reading bakers entities through JSON:API, with the developer's own sign-in.
// The CLI hands out a short-lived access token (`bakers auth token`, BAKERS-264); the mod
// keeps it in memory only, sends it with fetch to <base_url>/jsonapi/..., and asks the CLI
// again after a 401. An older CLI without that command is read through `bakers dropsh`
// instead, one process per request; both give the same JSON:API document.
// Each request names the CLI whose token it uses (X-Bakers-Client: bakers/<version>); without a
// readable version it goes out without that header.
import { BakersError, run, version } from "./cli.js";
import { seconds } from "./format.js";
import { normalize } from "./jsonapi.js";

/** @typedef {[string, string, (string | number | boolean | string[])?]} Condition [path, operator, value; IN and NOT IN take a list] */

/** A condition value as Drupal reads it: booleans as 1 or 0. @param {string | number | boolean} v */
const value = (v) => (typeof v === "boolean" ? (v ? "1" : "0") : String(v));
/** @typedef {{ filter?: Condition[], include?: string[], fields?: Record<string, string[]>, sort?: string, limit?: number, offset?: number, all?: boolean }} Query */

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

/** One request below the server's address, with a new token after a 401: the server's answer, also a refusal;
 *  null without a token (dropsh). @param {string} url @param {string} name what is read, for the error
 *  @param {string} accept @returns {Promise<Response | null>} */
async function request(url, name, accept) {
  /** @type {string | undefined} */
  let staleToken;
  for (let again = false; ; again = true) {
    const s = await token(staleToken);
    if (!s) return null;
    let r;
    try {
      r = await fetch(`${s.base}/${url}`, {
        headers: {
          Authorization: `Bearer ${s.token}`,
          Accept: accept,
          ...(s.client ? { "X-Bakers-Client": `bakers/${s.client}` } : {}),
        },
      });
    } catch (e) {
      throw new BakersError(name, null, `bakers offline: ${e instanceof Error ? e.message : e}`, {
        offline: true,
      });
    }
    if (r.status !== 401 || again) return r;
    staleToken = s.token;
  }
}

/** @param {string} path @param {URLSearchParams} params */
async function get(path, params) {
  const q = params.toString();
  const url = `jsonapi${path ? `/${path}` : ""}${q ? `?${q}` : ""}`;
  const r = await request(url, path, "application/vnd.api+json");
  if (!r) return null;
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

/** A plain text by its path below the server's address, "" when there is none; null through dropsh, which has
 *  no such read. A refusal tells its status (code), never what the answer held. @param {string} path
 *  @returns {Promise<string | null>} */
export async function readText(path) {
  const r = await request(path, path, "text/plain");
  if (!r) return null;
  if (!r.ok) throw new BakersError(path, r.status, `HTTP ${r.status}: ${path}`);
  return r.status === 204 ? "" : r.text();
}

/** @param {Query} q @param {number} offset */
function params(q, offset) {
  const p = new URLSearchParams();
  (q.filter ?? []).forEach(([path, op, v], i) => {
    p.set(`filter[f${i}][condition][path]`, path);
    p.set(`filter[f${i}][condition][operator]`, op);
    if (Array.isArray(v)) for (const x of v) p.append(`filter[f${i}][condition][value][]`, x);
    else if (v !== undefined) p.set(`filter[f${i}][condition][value]`, value(v));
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
  for (const [path, op, v] of q.filter ?? []) {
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

/**
 * What changed of a type since a time, or the entities named: with only these fields, and the newest
 * change found, else the time given. The time is the server's, in Unix seconds: an ISO date is answered
 * with no rows and no error.
 * @param {string} type @param {string} bundle @param {number} since
 * @param {{ filter?: Condition[], fields?: string[], named?: string[] | null }} [q] named: uuids, read
 *   instead of what changed since then
 * @returns {Promise<{ rows: any[], newest: number }>}
 */
export async function changedSince(
  type,
  bundle,
  since,
  { filter = [], fields = [], named = null } = {},
) {
  const find = (/** @type {Condition} */ which) =>
    search(type, bundle, {
      filter: [...filter, which],
      fields: { [`${type}--${bundle}`]: ["changed", ...fields] },
      sort: "id",
      limit: 50,
      all: true,
    });
  const rows = named
    ? await inParts(named, (part) => find(["id", "IN", part]))
    : await find(["changed", ">=", since]);
  return { rows, newest: Math.max(since, ...rows.map((r) => seconds(r.changed) ?? 0)) };
}

/** When an entity of a type last changed, in Unix seconds; 0 without one.
 *  @param {string} type @param {string} bundle @param {Condition[]} [filter] */
export async function lastChange(type, bundle, filter = []) {
  const [newest] = await search(type, bundle, {
    filter,
    fields: { [`${type}--${bundle}`]: ["changed"] },
    sort: "-changed",
    limit: 1,
  });
  return seconds(newest?.changed) ?? 0;
}

/** Entities by UUID, asked for 50 at a time. @template T @param {string[]} ids
 *  @param {(ids: string[]) => Promise<T[]>} read @returns {Promise<T[]>} */
export async function inParts(ids, read) {
  const parts = [];
  for (let i = 0; i < ids.length; i += 50) parts.push(ids.slice(i, i + 50));
  return (await Promise.all(parts.map(read))).flat();
}

/** The attributes of a document that is no entity, by its path below /jsonapi; null through dropsh, which
 *  has no such read. @param {string} path @param {Record<string, string>} query */
export async function readAttributes(path, query) {
  /** @type {any} */
  const doc = await get(path, new URLSearchParams(query));
  return doc?.data?.attributes ?? null;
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
