// ui/components/related: the lists other modules add to an object's detail (registry type
// manage.related: { of, label, list, rows(id) }); a click opens the row in the overlay.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { all } from "../../core/registry.js";
import { tokens } from "../theme.js";

/** The related lists of an object. @param {string} of the object's list @param {string} id @returns {any[]} */
export function related(of, id) {
  const t = tokens();
  return all("manage.related")
    .filter((r) => r.of === of)
    .map((r) => {
      const rows = r.rows(id);
      return v_flex()
        .id(`related-${r.id}`)
        .gap(2)
        .child(div().text_size(11).text_color(t.muted).child(r.label))
        .when(!rows.length, (el) => el.child(div().text_color(t.muted).child("None")))
        .children(
          rows.map((/** @type {{ id: string, label: string, note: string }} */ row) =>
            h_flex()
              .id(`related-${row.id}`)
              .gap(8)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click(() => void perform(["manage.open", r.list, row.id]))
              .child(div().text_color(t.accent).child(row.label))
              .child(div().text_size(11).text_color(t.muted).child(row.note)),
          ),
        );
    });
}
