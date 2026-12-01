// Shared typedefs (JSDoc only, no runtime code): the views import these instead of declaring their own.

/** The live terminal of a ticket's run (bk/data.js runTerminalOf).
 *  @typedef {{ address: string, status: string | null, run: string | null }} RunTerminal */

/** A run of the ticket's, as the server reports it.
 *  @typedef {{ number: number | null, state: string, started: number | null, agent: string | null }} RunInfo */

/** An agent the herdr CLI lists (bk/data.js loadCli).
 *  @typedef {{ pane: string, status: string, cwd: string }} CliAgent */

/** A ticket row of bk/data.js rows(): the fields load() builds, plus the live `terminal` and `cli`.
 *  @typedef {{
 *    identifier: string, uuid: string, title: string, state: string, type: string | null,
 *    project: { id: string | null, name: string }, labels: string[], frozen: boolean,
 *    changed: number | null, assignee: string | null, branch: string | null,
 *    attention: string | null, run: RunInfo | null, terminal: RunTerminal | null, cli: CliAgent | null,
 *  }} Row */

/** What shared("bakers.tickets") holds: one load.
 *  @typedef {{ at: number, me?: { uuid: string | null }, scope?: string, rows: Row[], error: string | null }} TicketData */

/** What shared("bakers.detail") holds while the ticket page shows a ticket (bk/data.js openDetail; `note`: why its run has no
 *  chat; state.js leaveDetail sets the value to null, so a read is `Detail | null | undefined`).
 *  @typedef {{ identifier: string, project: string | null, tab: string, at: number, note?: string }} Detail */

/** Herdr's theme colors, as gpui-kit's style methods take them (state.js tokens()).
 *  @typedef {Record<string, import("gpui-kit").Color>} Theme */

export {};
