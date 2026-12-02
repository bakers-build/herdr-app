// phone/commands: what the phone module writes: the phone page as a user service, on or off, through the
// helper's `phone on|off` (docs/protocol.md, phone). The helper writes and removes the service file.
import { call } from "../core/helper.js";

export const on = () => call("phone", ["on"]);
export const off = () => call("phone", ["off"]);
