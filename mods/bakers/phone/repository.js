// phone/repository: what the phone module reads: the phone page's service and Tailscale, through the helper's
// `phone status` (docs/protocol.md, phone).
import { call } from "../core/helper.js";

export const status = () => call("phone", ["status"]);
