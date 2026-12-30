// ticket/view/place: draws a region of the ticket from its placement (ticket/placement.js).

/**
 * The region's items drawn by their renderers, in the placement's order; one with nothing to show is
 * left out. An item without a renderer is a mistake in the placement: it throws.
 * @param {string[]} items @param {Record<string, (panel: any, vm: any) => any>} renderers
 * @param {any} panel the view that draws them @param {any} vm
 */
export function place(items, renderers, panel, vm) {
  return items.flatMap((item) => {
    const draw = renderers[item];
    if (!draw) throw new Error(`No renderer for the ticket's ${item}`);
    const el = draw(panel, vm);
    return el ? [el] : [];
  });
}
