// Typedefs (JSDoc only, no runtime code) for the Asks screen and its engine. The shapes of the shared bakers
// data are copied from the Bakery mod's types.js: mods cannot import each other.

/** An agent the herdr CLI lists (the Bakery mod publishes them as shared("bakers.cli")).
 *  @typedef {{ pane: string, status: string, cwd: string }} CliAgent */

/** A ticket row of shared("bakers.tickets"), the fields this mod reads.
 *  @typedef {{
 *    identifier: string, title: string, state: string, branch: string | null,
 *    project: { id: string | null, name: string } | null, attention: string | null,
 *    changed: number | null,
 *    run: { number: number | null, state: string } | null,
 *  }} Row */

/** What shared("bakers.tickets") holds.
 *  @typedef {{ rows: Row[], error: string | null }} TicketData */

/** What shared("bakers.detail") holds while the ticket page shows a ticket.
 *  @typedef {{ project: string | null }} Detail */

/** A choice the dialog offers: its number, text and the line under it.
 *  @typedef {{ n: number, label: string, detail: string }} Option */

/** What parseReport reads from a status report.
 *  @typedef {{ kind: string, question: string, options: Option[], recommended: number | null, source: string }} Report */

/** One card of an agent that waits at a dialog (shared("bakers-ask.state").asks).
 *  @typedef {{
 *    id: string, address: string, pane: string | null, agent: string,
 *    program: { name: string, icon: string | null, tint: boolean } | null,
 *    ticket: string | null, run: string | number | null, turn: number, msg: string, detected_at: number,
 *    state: string, kind: string, question: string, options: Option[], recommended: number | null,
 *    context: string, source: string, enriched: boolean, answer: string | null, error: string | null,
 *    note: string | null, ended_at?: number, answered_at?: number, gone_since?: number,
 *    sent_turn?: number, sent_at?: number, wizard?: boolean, chosen?: Partial<Option> & { text?: string } | null,
 *  }} Ask */

/** shared("bakers-ask.state").
 *  @typedef {{ schema: number, asks: Ask[], answered: { id: string, at: number }[] }} State */

/** A comment of a ticket, as comment_read returns it.
 *  @typedef {{ body: string }} Comment */

/** One question of a "# Question" comment, with its choices.
 *  @typedef {{ n: number, title: string, text: string,
 *    options: { key: string, label: string, detail: string, recommended: boolean }[] }} Question */

/** A terminal's state as io.js probe reads it.
 *  @typedef {{ state: string | null, msg: string, turn: number }} Probe */

/** Herdr's theme colors, as gpui-kit's style methods take them (see tokens() in the Bakery mod).
 *  @typedef {Record<string, import("gpui-kit").Color>} Theme */

export {};
