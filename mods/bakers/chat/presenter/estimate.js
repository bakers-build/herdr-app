// Row heights for the virtual list: a row's text guessed by core/markdown/measure.js, plus the drawing's sizes
// (metrics.js).
import { markdownHeight } from "../../core/markdown/measure.js";
import {
  ROW_PAD_Y,
  BUBBLE_PAD_Y,
  bubbleTextWidth,
  BUBBLE_GAP,
  IMAGES_LINE_H,
  CHIP_ROW,
  CHIP_GAP,
  OPEN_INDENT,
  CALL_H,
  CALLS_PAD,
  SEP_H,
  FOOTER_H,
  STATUS_H,
  CARD_ROW_H,
  OTHER_H,
} from "./metrics.js";

// The height of a row. `open`: its tool chip shows the calls, or its note from another agent the whole text.
// The sizes are the drawing's (metrics.js).
/**
 * @param {import("../model.js").ChatRow} row
 * @param {number} width
 */
export function rowHeight(row, width, open = false, k = 1, zoom = 1) {
  switch (row.k) {
    case "user":
      if (row.from != null)
        return (
          CHIP_ROW +
          (open ? markdownHeight(row.text || "", width - OPEN_INDENT, null, k, zoom) + CHIP_GAP : 0)
        );
      return (
        markdownHeight(row.text || "", bubbleTextWidth(width), null, k, zoom) +
        (row.images ? BUBBLE_GAP + IMAGES_LINE_H : 0) +
        2 * BUBBLE_PAD_Y +
        2 * ROW_PAD_Y
      );
    case "assistant":
      return markdownHeight(row.text || "", width, null, k, zoom) + 2 * ROW_PAD_Y;
    case "tools": {
      const calls = (row.chips || []).reduce(
        (/** @type {number} */ n, /** @type {any} */ c) => n + (c.calls || []).length,
        0,
      );
      return CHIP_ROW + (open ? calls * CALL_H + CALLS_PAD : 0);
    }
    case "sep":
      return SEP_H;
    case "footer":
      return FOOTER_H;
    case "status":
      return STATUS_H;
    case "perm":
    case "question":
      return CARD_ROW_H;
    default:
      return OTHER_H;
  }
}

/**
 * @param {import("../model.js").ChatRow[]} rows
 * @param {number} width
 * @param {Set<unknown>} [open]
 */
export function sizes(rows, width, open = new Set(), k = 1, zoom = 1) {
  return rows.map((r) => rowHeight(r, width, open.has(r.id), k, zoom));
}
