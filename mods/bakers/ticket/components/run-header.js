// ticket/components/run-header: the bar above a run's terminal: a tab for the run and for each shell beside
// it, where the shown one runs, and the buttons.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { button } from "../../ui/components/button.js";
import { mono } from "../../ui/components/text.js";
import { row, space, strong, tokens, type } from "../../ui/theme.js";

/** @typedef {{ id: string, label: string, on: boolean, choose: () => void,
 *   close?: { id: string, onClose: () => void } }} Tab close: its ×, for what can be ended here */

const SMALL = { h: row.control_sm };

/** @param {Tab} o */
function tab({ id, label, on, choose, close }) {
  const head = button(id, label, () => choose(), SMALL);
  const el = on ? head.bg(tokens().selected).map(strong) : head;
  if (!close) return el;
  return h_flex()
    .flex_none()
    .gap(space.hair)
    .items_center()
    .child(el)
    .child(button(close.id, "×", () => close.onClose(), SMALL));
}

/**
 * @param {{ tabs: Tab[], address: string | null, machine: string, onExecute: (() => void) | null,
 *   onLarge: (() => void) | null }} o address: null without a terminal; a null callback has no button
 */
export function runHeader({ tabs, address, machine, onExecute, onLarge }) {
  const t = tokens();
  return h_flex()
    .id("run-header")
    .size_full()
    .h(row.bar_sm)
    .min_w(0)
    .px(space.inline)
    .gap(space.inline)
    .items_center()
    .map(type.body)
    .text_color(t.foreground)
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .children(tabs.map(tab))
    .child(div().flex_1())
    .when(address !== null, (el) =>
      el
        .child(
          mono(address ?? "")
            .flex_none()
            .text_color(t.muted),
        )
        .child(div().flex_none().text_color(t.muted).child(machine)),
    )
    .children(onExecute ? [button("run-execute", "Execute", () => onExecute(), SMALL)] : [])
    .children(onLarge ? [button("run-large", "Large", () => onLarge(), SMALL)] : []);
}
