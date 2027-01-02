// project/components/environments: a project's environments, each with its address.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { ruled } from "../../ui/components/list-row.js";
import { radius, space, tokens, type } from "../../ui/theme.js";

/** @typedef {{ uuid: string, line: string, url: string, open: (() => void) | null }} Environment
 *   open: null for an address that cannot be opened */

/** @param {Environment} e */
function environment({ uuid, line, url, open }) {
  const t = tokens();
  return v_flex()
    .id(`environment-${uuid}`)
    .min_w(0)
    .px(space.inline)
    .py(space.stack)
    .gap(space.inline_sm)
    .rounded(radius.sm)
    .child(div().map(type.label).text_color(t.muted).child(line))
    .when(Boolean(url), (el) => el.child(div().min_w(0).truncate().child(url)))
    .when(Boolean(open), (el) =>
      el
        .cursor_pointer()
        .tooltip(url)
        .hover((s) => s.bg(t.hover))
        .on_click(() => open?.()),
    );
}

/** @param {{ rows: Environment[], none: string, failure: any }} o none: what stands there without a row */
export const environments = ({ rows, none, failure }) =>
  v_flex()
    .id("project-environments")
    .gap(space.inline_xs)
    .children(failure ? [failure] : [])
    .children(
      rows.length || failure
        ? ruled(rows.map(environment))
        : [
            div()
              .px(space.inline)
              .py(space.inline_xs)
              .map(type.label)
              .text_color(tokens().muted)
              .child(none),
          ],
    );
