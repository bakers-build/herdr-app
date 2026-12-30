// runner/operations/space: opening a project as a Herdr space: the space of its checkout is shown,
// or made when there is none. Several checkouts are asked about in a menu.
import { notify, run, spaces } from "herdr";
import { isDetail, showTerminals } from "../../core/front.js";
import { openRoute } from "../../core/router.js";
import { checkoutsOf, chosen, normalized, whyNoCheckout } from "../checkout.js";

/** @typedef {import("../checkout.js").Checkout} Checkout */

/** Wide enough for a path. */
const MENU_W = 420;

/** Opens the project's checkout. Worked out again here: since the button was drawn its machine may
 *  have gone. @param {string} project */
export function openSpace(project) {
  const checkouts = checkoutsOf(project);
  if (!checkouts.length)
    return void notify({
      title: "No space opened",
      body: whyNoCheckout(project) ?? "",
      level: "warning",
    });
  const one = chosen(checkouts);
  if (one) return showSpace(one);
  const items = checkouts.flatMap((c, i) => [
    ...(i > 0 && checkouts[i - 1].herdr === c.herdr
      ? []
      : [{ label: c.machine, heading: true, disabled: true }]),
    { label: c.folder, sub: true, action: ["space.show", c] },
  ]);
  openRoute("menu", { width: MENU_W, items }, { width: MENU_W });
}

/** Shows the checkout's space: the one with its machine and folder, whatever its name; the active
 *  one of several. Without one it is made. @param {Checkout} checkout */
export function showSpace({ folder, herdr, name }) {
  // a space without a folder starts in its machine's home
  const found = spaces().filter(
    (s) => s.machine === herdr && normalized(s.folder || "~", s.machine) === folder,
  );
  const space = found.find((s) => s.active) ?? found[0];
  // Herdr tells no change when the space is the active one already.
  if (isDetail()) showTerminals();
  // run() answers nothing: a refusal (a deleted folder) is shown by Herdr itself, as a toast.
  if (space) run("space.select", { id: space.id });
  // Always with the machine, "" for this computer: without it Herdr takes the active space's.
  else run("space.new", { name, folder, machine: herdr ?? "" });
}
