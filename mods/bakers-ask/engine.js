// engine: finds the agents that wait at a dialog and reads what they ask. Trimmed from
// herdr-agent-ask's mods/tabs-asks/engine.js: only blocked terminals (no finished-turn model pass,
// no classifier), plus the bakers run labels (bakers.ticket, bakers.run) on the card.
import { terminals, agents } from "herdr";
import {
  readState,
  update,
  hash,
  statusOf,
  reportOf,
  msgOf,
  agentName,
  MAX_ASKS,
  KEEP_MS,
} from "./state.js";
import { parseScreen, parseReport, wizardOn } from "./parse.js";
import { shared } from "herdr";
import { isCli, cliAgents, read, screenMsg } from "./io.js";

export class Engine {
  constructor() {
    /** @type {Set<string>} */
    this.enriching = new Set();
  }

  // Called every two seconds and from render.
  /** @param {import("gpui-kit").Context} cx */
  tick(cx) {
    const now = Date.now();
    const live = terminals().filter((t) => t.state === "live");
    const byAddress = new Map(live.map((t) => [t.address, t]));
    const list = agents();
    /** @type {import("./types.js").Ask[]} */
    const fresh = [];
    update((s) => {
      for (const t of live) {
        if (statusOf(t) !== "blocked") continue;
        const msg = msgOf(t);
        const id = `${t.address}:${t.turn ?? 0}:${hash(msg)}`;
        const known = s.asks.find((a) => a.id === id);
        if (known) {
          if (known.state === "stale") {
            known.state = "pending";
            known.note = null;
            delete known.ended_at;
          }
          continue;
        }
        for (const a of s.asks)
          if (a.address === t.address && a.state === "pending") {
            a.state = "stale";
            a.note = "Resolved in terminal";
            a.ended_at = now;
          }
        const agent = list.find((x) => x.address === t.address) ?? null;
        const parsed = parseReport(reportOf(t));
        const ask = {
          id,
          address: t.address,
          pane: agent?.pane ?? null,
          agent: agentName(agent, t),
          program: agent?.program
            ? { name: agent.program.name, icon: agent.program.icon, tint: agent.program.tint }
            : null,
          ticket: t.labels?.["bakers.ticket"] ?? null,
          run: t.labels?.["bakers.run"] ?? null,
          turn: t.turn ?? 0,
          msg,
          detected_at: now,
          state: "pending",
          kind: parsed?.kind ?? "UNCLEAR",
          question: parsed?.question ?? "",
          options: parsed?.options ?? [],
          recommended: parsed?.recommended ?? null,
          context: "",
          source: parsed?.source ?? "none",
          enriched: parsed?.kind === "STOPPED",
          answer: null,
          error: null,
          note: null,
        };
        s.asks.unshift(ask);
        fresh.push(ask);
      }
      // Runs in the herdr CLI (bakers' herdr executor): a blocked agent in a bakers worktree.
      const rows =
        /** @type {import("./types.js").TicketData | undefined} */ (shared("bakers.tickets"))
          ?.rows ?? [];
      for (const c of cliAgents()) {
        if (c.status !== "blocked") continue;
        const row = rows.find((r) => r.branch && c.cwd.endsWith(`/${r.branch}`));
        if (!row) continue;
        const address = `cli:${c.pane}`;
        if (
          s.asks.some(
            (a) =>
              a.address === address &&
              (a.state === "pending" || a.state === "sending" || a.state === "failed"),
          )
        )
          continue;
        const ask = {
          id: `${address}:${now}`,
          address,
          pane: c.pane,
          agent: `${row.identifier} (herdr CLI ${c.pane})`,
          program: null,
          ticket: row.identifier,
          run: row.run?.number ?? null,
          turn: 0,
          msg: "",
          detected_at: now,
          state: "pending",
          kind: "UNCLEAR",
          question: "",
          options: [],
          recommended: null,
          context: "",
          source: "none",
          enriched: false,
          answer: null,
          error: null,
          note: null,
        };
        s.asks.unshift(ask);
        fresh.push(ask);
      }
      // A card goes stale once its dialog has been gone for 3 s; never while nothing is listed (a reload).
      if (live.length)
        for (const a of s.asks) {
          if (a.state !== "pending" && a.state !== "failed") continue;
          if (isCli(a.address)) {
            const st = cliAgents().find((c) => `cli:${c.pane}` === a.address)?.status;
            if (st === "blocked") {
              delete a.gone_since;
              continue;
            }
            a.gone_since ??= now;
            if (now - a.gone_since >= 3000) {
              a.state = a.state === "failed" ? "stale" : "stale";
              a.note = st ? "Resolved in terminal" : "Agent closed";
              a.ended_at = now;
              delete a.gone_since;
            }
            continue;
          }
          const t = byAddress.get(a.address);
          if (a.state === "failed") {
            if (!t) {
              a.state = "stale";
              a.note = "Agent closed";
              a.ended_at = now;
            } else if (a.sent_turn != null && (t.turn ?? 0) > a.sent_turn) {
              a.state = "delivered";
              a.answered_at = now;
              a.error = null;
              a.note = "Picked up late";
            }
            continue;
          }
          const gone = !t
            ? "Agent closed"
            : statusOf(t) !== "blocked" || msgOf(t) !== a.msg
              ? "Resolved in terminal"
              : null;
          if (!gone) {
            delete a.gone_since;
            continue;
          }
          a.gone_since ??= now;
          if (now - a.gone_since >= 3000) {
            a.state = "stale";
            a.note = gone;
            a.ended_at = now;
            delete a.gone_since;
          }
        }
      s.asks = s.asks
        .filter(
          (a) =>
            a.state === "pending" ||
            a.state === "sending" ||
            a.state === "failed" ||
            now - (a.ended_at ?? a.answered_at ?? a.detected_at) < KEEP_MS,
        )
        .slice(0, MAX_ASKS);
    });
    for (const ask of fresh) if (!ask.enriched) this.enrich(ask.id, cx);
  }

  // Read the screen for the option numbers, the question line and the context line.
  /** @param {string} id
   *  @param {import("gpui-kit").Context} cx */
  enrich(id, cx) {
    if (this.enriching.has(id)) return;
    this.enriching.add(id);
    cx.spawn(async (cx) => {
      try {
        const ask = readState().asks.find((a) => a.id === id);
        if (!ask) return;
        let text = "";
        try {
          text = await read(ask.address);
        } catch {}
        const parsed = parseScreen(text);
        /** @type {Partial<import("./types.js").Ask>} */
        const patch = { context: parsed.context, enriched: true };
        if (isCli(ask.address)) patch.msg = screenMsg(text);
        const tabs = wizardOn(text);
        if (tabs) {
          Object.assign(patch, {
            kind: "DECISION",
            wizard: true,
            options: [],
            recommended: null,
            question: `${tabs.length} questions in one dialog: ${tabs.join(" · ")}.`,
          });
        } else if (ask.source === "report") {
          // Keep the report's words; take the screen's numbering and details when they line up.
          if (
            ask.options.length &&
            parsed.options.length >= ask.options.length &&
            ask.options.every((o, i) => parsed.options[i].label.startsWith(o.label.slice(0, 12)))
          ) {
            patch.options = ask.options.map((o, i) => ({
              ...o,
              n: parsed.options[i].n,
              detail: parsed.options[i].detail,
            }));
          } else if (!ask.options.length && parsed.options.length) patch.options = parsed.options;
          if (parsed.question && ask.kind === "APPROVAL")
            patch.question = `${parsed.question} ${ask.question}`.trim();
        } else if (parsed.options.length) {
          patch.options = parsed.options;
          patch.source = "screen";
          patch.kind =
            parsed.options.some((o) => /^yes\b/i.test(o.label)) &&
            parsed.options.some((o) => /^no\b/i.test(o.label))
              ? "APPROVAL"
              : "DECISION";
          if (parsed.question) patch.question = parsed.question;
        }
        update((s) => {
          const a = s.asks.find((x) => x.id === id);
          if (a) Object.assign(a, patch);
        });
      } finally {
        this.enriching.delete(id);
        cx.notify();
      }
    });
  }
}
