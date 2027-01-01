// ticket/view/inspector: the rows of the tab Properties (view/properties.js) as
// presenter/properties.js gives them. One that is chosen opens its picker; below it stands for ten
// seconds whether that was saved.
import { div } from "gpui-kit";
import { openRoute } from "../../core/router.js";
import { runDot } from "../../ui/components/dot.js";
import { aside, chip, part, property, propertyList } from "../../ui/components/property.js";
import { plainMono } from "../../ui/components/text.js";
import { tokens, type } from "../../ui/theme.js";
import { clearNote, fieldNote } from "../fields.js";

/** @typedef {import("../presenter/properties.js").Row} Row */

/** Opens the field's picker on the value shown; the field's note goes: a new change begins.
 *  @param {string} ticket @param {Row} r */
function openPicker(ticket, r) {
  clearNote(ticket, r.field);
  openRoute("ticket.field-picker", { ticket, field: r.field, base: r.base });
}

/** "Saved" (muted) or why not (the server's words). @param {string} ticket @param {string} field */
function note(ticket, field) {
  const n = fieldNote(ticket);
  if (n?.field !== field) return [];
  return [
    div()
      .id(`note-${field}`)
      .map(type.meta)
      .text_color(n.error ? tokens().blocked : tokens().muted)
      .child(n.text),
  ];
}

/** @param {Row} r */
function value(r) {
  if (r.empty) return [String(r.value)];
  if (Array.isArray(r.value)) return r.value.map(chip);
  return [
    ...(r.name ? [plainMono(r.name).text_color(tokens().muted)] : []),
    r.mono ? plainMono(r.value) : r.value,
    ...(r.beside ? [aside(r.beside)] : []),
    ...(r.dot ? [runDot(r.dot.state, { title: r.dot.title })] : []),
  ];
}

/** @param {string} ticket @param {Row} r */
const line = (ticket, r) =>
  property(r.field, r.label, value(r), {
    muted: r.empty,
    tooltip: r.reason,
    onClick: r.pick ? () => openPicker(ticket, r) : null,
    below: [...(r.below ? [aside(r.below)] : []), ...note(ticket, r.field)],
  });

/** @param {string} ticket @param {{ title: string | null, rows: Row[] }[]} parts */
export const properties = (ticket, parts) =>
  propertyList(
    "properties",
    parts.flatMap(({ title, rows }) => [
      ...(title ? [part(title)] : []),
      ...rows.map((r) => line(ticket, r)),
    ]),
  );
