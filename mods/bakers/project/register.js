// project/register: what the project module contributes to the registry: the Projects filter's
// popup, opened from its control in the Tickets list's filter bar.
import { define } from "../core/registry.js";
import Filter from "./view/filter.js";

export function register() {
  define("route", "project.filter", { view: Filter, open: { kind: "popup", width: 260 } });
}
