// ui/components/related: the lists other modules add to an object's detail, in their order
// (registry type manage.related: { of, label, order?, rows(id), list?, open?(id), state?(), retry? }).
// A click performs open(row id), else opens the row in the overlay's list `list`. `state` is
// { loaded, error }: with it a list still loading or failed says so, never "None"; Retry performs
// `retry`, and rows read before stay below the error.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { all } from "../../core/registry.js";
import { tokens } from "../theme.js";
import { failureView } from "./state.js";

/** The related lists of an object. @param {string} of the object's list @param {string} id @returns {any[]} */
export function related(of, id) {
  const t = tokens();
  const muted = (/** @type {string} */ text) => div().text_color(t.muted).child(text);
  return all("manage.related")
    .filter((r) => r.of === of)
    .map((r) => {
      const { loaded, error } = r.state?.() ?? { loaded: true, error: null };
      const failure = classify(error);
      const rows = r.rows(id);
      const el = v_flex()
        .id(`related-${r.id}`)
        .gap(2)
        .child(div().text_size(11).text_color(t.muted).child(r.label));
      if (failure) el.child(failureView(failure, r.retry ? () => void perform(r.retry) : null));
      else if (!loaded) el.child(muted("Loading…"));
      else if (!rows.length) el.child(muted("None"));
      return el.children(
        rows.map((/** @type {{ id: string, label: string, note: string }} */ row) =>
          h_flex()
            .id(`related-${row.id}`)
            .min_w(0)
            .gap(8)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click(() => void perform(r.open?.(row.id) ?? ["manage.open", r.list, row.id]))
            .child(div().min_w(0).truncate().text_color(t.accent).child(row.label))
            .child(div().flex_none().text_size(11).text_color(t.muted).child(row.note)),
        ),
      );
    });
}
