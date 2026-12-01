// A bakers for the reads: `bakers auth token` hands out a token, and fetch answers a JSON:API document from
// `route(decoded url)`. Every file that reads through an api.js copy calls `world()` and `unworld()` in
// beforeEach/afterEach, so none depends on another file's token or fetch.
import { fake } from "./stub/herdr.mjs";
import * as askApi from "../mods/bakers-ask/api.js";
import * as bakeryApi from "../mods/bakery/bk/api.js";

const realFetch = globalThis.fetch;
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
export const decoded = (u) => decodeURIComponent(String(u).replace(/\+/g, " "));
/** A JSON:API resource. */
export const res = (type, id, attributes = {}, relationships = {}) => ({
  id,
  type,
  attributes,
  relationships,
});

/** What a route returns for a refused request: the status and the error's detail, as the server sends them. */
export const refused = (status, detail) => ({
  refused: { status, body: { errors: [{ detail }] } },
});

/**
 * @param {(url: string) => any} route the document for a request (the decoded URL), or `refused(...)`
 * @param {(cmd: string, args: string[]) => any} [other] the rest of the CLI (the writes)
 */
export function world(route, other = () => ({ code: 1, stdout: "", stderr: "unexpected" })) {
  bakeryApi._resetForTests();
  askApi._resetForTests();
  /** @type {{ url: string, headers: any }[]} */
  const seen = [];
  fake.exec = (cmd, args, opts) =>
    cmd === "bakers" && args[0] === "auth"
      ? ok(JSON.stringify({ base_url: "https://b.test", token: "tk" }))
      : other(cmd, args, opts);
  globalThis.fetch = /** @type {any} */ (
    async (/** @type {any} */ url, /** @type {any} */ init) => {
      const u = decoded(url);
      seen.push({ url: u, headers: init?.headers });
      const r = route(u);
      if (r?.refused)
        return { ok: false, status: r.refused.status, json: async () => r.refused.body };
      return { ok: true, status: 200, json: async () => r };
    }
  );
  return seen;
}

export function unworld() {
  globalThis.fetch = realFetch;
}
