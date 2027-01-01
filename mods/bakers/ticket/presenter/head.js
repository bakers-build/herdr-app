// ticket/presenter/head: the open ticket as the header shows it (shell/view/head.js draws it): its
// project, identifier, dot, title, state, Type, Recipe and links; and its Actions menu.
import { projectOf } from "../../project/state.js";
import { activeRun } from "../../run/model.js";
import { needsYou } from "../needs.js";
import { ticketActions } from "../operations/actions.js";
import { getStore } from "../store.js";
import { runReason, runTerminal } from "../terminal.js";
import { linkKind } from "./context.js";
import { agentLine } from "./field/agent-line.js";

/** The menu's groups: a line stands between them. @type {import("../operations/actions.js").TicketAction["key"][][]} */
const GROUPS = [
  ["edit", "state", "move", "copy"],
  ["agent", "restart", "cancel"],
  ["freeze", "cancelTicket"],
];

/** The Actions menu of a ticket, out of its actions (operations/actions.js); the others stand in cmd-K.
 *  @param {{ ticket: any, runs: any[] }} detail @param {string | null} showReason as ticketActions'
 *  @returns {import("../../core/actions.js").MenuItem[]} */
export function ticketMenu(detail, showReason) {
  const known = ticketActions(detail, showReason);
  return GROUPS.flatMap((keys, group) =>
    keys.flatMap((key, i) => {
      const a = known.find((x) => x.key === key);
      if (!a) return [];
      return [
        {
          label: a.label,
          action: a.action,
          keys: a.keys,
          reason: a.reason ?? null,
          ...(group > 0 && i === 0 ? { separator: true } : {}),
          ...(key === "cancelTicket" ? { danger: true } : {}),
        },
      ];
    }),
  );
}

/** The ticket's menu; none before it was read. @param {string} id */
export function actions(id) {
  const d = getStore().cached(id);
  if (!d?.ticket) return [];
  const runs = { runs: d.runs ?? [], claim_machine: d.ticket.claim_machine ?? null };
  return ticketMenu(d, runReason(runs, runTerminal(id, d.ticket.id)));
}

/** Whether its run needs somebody or goes on; null without one. @param {string} id @param {any} d */
export function dotOf(id, d) {
  const needs = needsYou(id, d.ticket.id);
  const run = activeRun(d.runs ?? []);
  if (!needs && !run) return null;
  const record = { run, runner: d.ticket.runner };
  return {
    state: /** @type {"attention" | "running"} */ (needs ? "attention" : "running"),
    title: agentLine(record, runTerminal(id, d.ticket.id), Date.now(), needs).line,
  };
}

/** The ticket's links, merge requests first. @param {any} tk */
export function linksOf(tk) {
  const links = (tk.links ?? []).map((/** @type {any} */ l) => {
    const url = String(l.uri ?? l.url ?? "");
    return { label: l.title || url, url, mr: linkKind(url, l.options?.bakers?.kind) === "mr" };
  });
  return [
    ...links.filter((/** @type {any} */ l) => l.mr),
    ...links.filter((/** @type {any} */ l) => !l.mr),
  ].map(({ label, url }) => ({ label, url }));
}

/** What the header shows; before the ticket was read, what the list knows of it.
 *  @param {string} id @returns {import("../../core/side.js").Head} */
export function head(id) {
  const store = getStore();
  const full = store.cached(id);
  const d = full ?? store.partial(id);
  if (!d?.ticket)
    return { name: id, dot: null, title: "", state: null, stateAction: null, facts: [], links: [] };
  const tk = d.ticket;
  const facts = [
    { label: "Type", value: tk.type },
    { label: "Recipe", value: tk.recipe },
  ];
  return {
    ...(tk.project
      ? {
          parent: {
            label: projectOf(tk.project)?.name ?? "Project",
            action: ["project.open", tk.project],
          },
        }
      : {}),
    name: id,
    dot: dotOf(id, d),
    title: tk.title ?? "",
    state: tk.state ?? null,
    stateAction: full ? ["ticket.state", id] : null,
    facts: full ? facts.filter((f) => f.value) : [],
    links: full ? linksOf(tk) : [],
  };
}
