// ticket/components/runs: the ticket's runs one below the other; a click unfolds the facts of one.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { facts as line, listRow, ruled } from "../../ui/components/list-row.js";
import { space } from "../../ui/theme.js";

/** @param {{ key: string, meta: (string | null)[], title: string, facts: [string, string][],
 *   open: boolean, onToggle: (e: any, cx: any) => void }} o */
export const runEntry = ({ key, meta, title, facts, open, onToggle }) =>
  v_flex()
    .min_w(0)
    .child(listRow(`run-${key}`, { meta, title, onClick: onToggle }))
    .when(open, (el) =>
      el.child(
        v_flex()
          .id(`run-facts-${key}`)
          .px(space.inline)
          .pb(space.stack)
          .gap(space.inline_xs)
          .children(
            facts.map(([name, value]) =>
              h_flex()
                .gap(space.inline)
                .child(line([name]).flex_none().w(104))
                .child(div().child(value)),
            ),
          ),
      ),
    );

/** @param {any[]} rows */
export const runList = (rows) => v_flex().id("runs").gap(space.inline_xs).children(ruled(rows));
