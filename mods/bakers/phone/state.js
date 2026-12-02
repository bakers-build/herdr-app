// phone/state: the Phone page (the helper's `serve`) as a user service, through the helper's `phone status|on|off`
// (docs/protocol.md, phone). The helper writes and removes the service file and reads Tailscale; the mod never
// changes Tailscale settings. On or off is the service file itself; the login and Read-only are in config.json
// (phone_user, phone_read_only; phone_port is not on screen).
import { shared, setShared, appHome } from "herdr";
import { setSetting, configBad, KEY_CONFIG } from "../shell/store.js";
import * as commands from "./commands.js";
import * as repository from "./repository.js";

export const KEY_PHONE = "bakery.phone"; // { line, error, at }: the helper's last phone line, and an error
const FRESH_MS = 10_000;

/** The helper's phone line (docs/protocol.md): a JSON line, so its fields are read as they come.
 *  @typedef {Record<string, any>} PhoneLine */
/** @typedef {{ line: PhoneLine | null, error: string | null, at: number }} PhoneState */

/** @returns {PhoneState | null} */
export const phone = () => /** @type {PhoneState | null | undefined} */ (shared(KEY_PHONE)) ?? null;
// On: the service file is the settings' own (running, stopped or failed).
export const phoneOn = () =>
  ["running", "stopped", "error"].includes(phone()?.line?.service?.state);

const HELPER = { status: repository.status, on: commands.on, off: commands.off };
/** @param {keyof typeof HELPER} what */
async function ask(what) {
  const r = await HELPER[what]();
  const line = r.lines.find((l) => l.type === "phone") ?? phone()?.line ?? null;
  setShared(KEY_PHONE, { line, error: r.error?.message ?? null, at: Date.now() });
  return r;
}

// The helper's picture: on the screen's start (unless just asked) and every 10 s while it shows.
/** @param {boolean} [force] */
export async function pollPhone(force = true) {
  const p = phone();
  if (!force && p && Date.now() - p.at < FRESH_MS) return p;
  return ask("status");
}

// On and Serve not set yet: the settings ask every 3 s, so the address shows once the command has run.
export const phoneWaitsForServe = () =>
  phoneOn() && !phone()?.line?.serve?.set && Boolean(phone()?.line?.tailscale);
export const PHONE_TICK_MS = 3_000;
export const phoneTick = () => pollPhone(phoneWaitsForServe());

/** @param {boolean} on */
export const setPhone = (on) => ask(on ? "on" : "off");

// A login or Read-only change: saved, and while on the service is written again with it.
/** @param {string} key @param {unknown} value */
export async function setPhoneOption(key, value) {
  if (!(await setSetting(key, value))) return false;
  await ask(phoneOn() ? "on" : "status");
  return true;
}

// svg() reads a path under the app root, which is the app home (the icons are "mods/bakers/…"), not an
// absolute one. The helper writes the QR in <app home>/flockbook (the mod passes --home): the path from there.
// Null when it is not under the app home.
/** @param {unknown} path */
export function appRel(path) {
  const root = `${appHome().replace(/\/+$/, "")}/`;
  return typeof path === "string" && path.startsWith(root) && path.length > root.length
    ? path.slice(root.length)
    : null;
}

// Off or On can be chosen: Tailscale is there, the service is not one set up by hand, config.json reads.
export function phoneBlocked() {
  const l = phone()?.line;
  return !l?.tailscale || l?.service?.state === "by-hand" || configBad();
}

/** @param {boolean} want @param {import("gpui-kit").Context} cx */
export function phoneChoose(want, cx) {
  if (phoneBlocked() || want === phoneOn()) return;
  cx.spawn(async (cx) => {
    await setPhone(want);
    cx.notify();
  });
}

// The login in config.json; empty: the one Tailscale says.
export function phoneUser() {
  const v = /** @type {import("../shell/store.js").ConfigState | undefined} */ (shared(KEY_CONFIG))
    ?.file?.phone_user;
  return typeof v === "string" ? v : "";
}
