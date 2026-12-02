// phone/register: what the phone module contributes to the registry: the Bakery settings' Phone page section.
import { define } from "../core/registry.js";
import { PhoneSection } from "./view/section.js";

export function register() {
  define("route", "phone.section", { view: PhoneSection }); // the settings dialog's section "phone"
}
