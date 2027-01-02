// ticket/view/inspector: the rows of the tab Properties (view/properties.js) as
// presenter/properties.js gives them, and the lines among them the keyboard goes through: what one can change.
// One that is chosen opens its picker; below it stands for ten seconds whether that was saved.
import { openRoute } from "../../core/router.js";
import { runDot } from "../../ui/components/dot.js";
import { perform } from "../../core/actions.js";
import { aside, chip, part, property, relatedLine } from "../../ui/components/property.js";
import { note, plainMono } from "../../ui/components/text.js";
import { clearNote, fieldNote } from "../fields.js";

/** @typedef {import("../presenter/properties.js").Row} Row */
/** @typedef {{ title: string | null, rows: Row[] }[]} Parts */
/** @typedef {import("./estimate-field.js").EstimateField} EstimateField */

/** Opens the field's picker on the value shown; the field's note goes: a new change begins.
 *  @param {string} ticket @param {Row} r */
function openPicker(ticket, r) {
  clearNote(ticket, r.field);
  openRoute("ticket.field-picker", { ticket, field: r.field, base: r.base });
}

/** "Saved" (muted) or why not (the server's words). @param {string} ticket @param {string} field */
function saved(ticket, field) {
  const n = fieldNote(ticket);
  if (n?.field !== field) return [];
  return [note(n.text, n.error ? "blocked" : "muted", { id: `note-${field}` })];
}

/** @param {Row} r @param {string | null} at */
function value(r, at) {
  if (r.error) return [];
  if (r.related?.length) return related(r, at);
  if (r.empty) return [String(r.value)];
  if (Array.isArray(r.value)) return r.value.map(chip);
  return [
    ...(r.name ? [plainMono(r.name, { muted: true })] : []),
    r.mono ? plainMono(r.value) : r.value,
    ...(r.beside ? [aside(r.beside)] : []),
    ...(r.dot ? [runDot(r.dot.state, { title: r.dot.title })] : []),
  ];
}

/** What Enter does on a row, and a click on its frame or its +. @param {string} ticket @param {Row} r
 *  @param {EstimateField} estimate @returns {(() => void) | null} null where nothing can be changed */
function change(ticket, r, estimate) {
  if (r.look === "plain") return null;
  return r.look === "typed" ? () => estimate.focus() : () => openPicker(ticket, r);
}

/** The names the keyboard has for a related ticket's line. @param {Row} r @param {{ uuid: string }} line */
const lineKey = (r, line) => `${r.field}-${line.uuid}`;

/** Opens a related ticket; null for one the reader may not see. @param {{ identifier: string | null }} line */
const opens = ({ identifier }) =>
  identifier ? () => void perform(["ticket.open", identifier]) : null;

/** The tickets a row lists, one below the other. @param {Row} r @param {string | null} at */
const related = (r, at) =>
  (r.related ?? []).map((line) =>
    relatedLine({
      id: lineKey(r, line),
      name: line.identifier,
      title: line.title,
      state: line.state,
      muted: line.over,
      on: lineKey(r, line) === at,
      onClick: opens(line),
    }),
  );

/** All of a value that its frame may cut. @param {Row} r */
const whole = (r) =>
  r.look === "select" && !r.empty ? [r.name, r.value].filter(Boolean).join(" ") : null;

/** @param {string} ticket @param {Row} r @param {Shown} o */
const line = (ticket, r, { at, estimate }) =>
  property(r.field, r.label, value(r, at), {
    // chips and lines have sides of their own
    look: r.related?.length && !r.error ? "chips" : r.empty ? "plain" : r.look,
    muted: r.empty,
    tooltip: r.reason ?? whole(r),
    onClick: r.look === "select" ? change(ticket, r, estimate) : null,
    onAdd: r.look === "chips" ? change(ticket, r, estimate) : null,
    typed: r.look === "typed" ? estimate : null,
    addLabel: r.add,
    on: r.field === at,
    below: [
      ...(r.error ? [note(r.error, "blocked")] : []),
      ...(r.below ? [aside(r.below)] : []),
      ...saved(ticket, r.field),
    ],
  });

/** What the keyboard can open or change in a row: the tickets it lists, then the row itself.
 *  @param {string} ticket @param {Row} r @param {EstimateField} estimate */
const openable = (ticket, r, estimate) =>
  [
    ...(r.related ?? []).map((line) => ({ key: lineKey(r, line), press: opens(line) })),
    { key: r.field, press: change(ticket, r, estimate) },
  ].flatMap(({ key, press }) => (press ? [{ key, press }] : []));

/** What the keyboard goes through, each with what Enter does there; index: its place among the rows drawn.
 *  @param {string} ticket @param {Parts} parts @param {EstimateField} estimate
 *  @returns {{ key: string, index: number, press: () => void }[]} */
export const propertyLines = (ticket, parts, estimate) =>
  parts
    .flatMap(({ title, rows }) => [...(title ? [null] : []), ...rows])
    .flatMap((r, index) => (r ? openable(ticket, r, estimate).map((l) => ({ ...l, index })) : []));

/** @typedef {{ at: string | null, estimate: EstimateField }} Shown at: the row the keyboard is on */

/** @param {string} ticket @param {Parts} parts @param {Shown} o */
export const properties = (ticket, parts, o) =>
  parts.flatMap(({ title, rows }) => [
    ...(title ? [part(title)] : []),
    ...rows.map((r) => line(ticket, r, o)),
  ]);
