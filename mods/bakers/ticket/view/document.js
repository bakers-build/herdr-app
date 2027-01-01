// ticket/view/document: one ticket as the views of the open ticket hold it (view/follower.js): its detail,
// why it could not be read, and its keys: D shows the next tab of its text, T the next one beside it, A
// opens its Actions menu, and the actions' own keys (operations/actions.js: E Edit..., X Cancel ticket...,
// F Freeze..., Y copies the identifier, G shows the agent, R moves the run).
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { nextLeft } from "../../core/left.js";
import { nextSideTab } from "../../core/side.js";
import { ticketActions } from "../operations/actions.js";
import { commentBody } from "../repository.js";
import { getStore } from "../store.js";
import { runReason, runTerminal } from "../terminal.js";

export class TicketDocument {
  /** @type {any} */
  detail = null;
  /** @type {import("../../core/errors.js").Failure | null} */
  failure = null;
  /** @type {import("../../core/errors.js").Failure | null} why the last body could not be read */
  bodyFailure = null;
  /** @type {Set<string>} the inspector's collapsed groups shown open (relations, code) */
  disclosed = new Set();

  /** @param {string} id */
  constructor(id) {
    this.id = id;
    this.take();
  }

  /** Takes what the store has: the ticket as last read, else the list's row (partial), and why its
   *  last read failed. */
  take() {
    const store = getStore();
    this.detail = store.cached(this.id) ?? store.partial(this.id) ?? this.detail;
    this.failure = classify(store.failureOf(this.id));
  }

  /**
   * Reads the body of a comment read without it (an older plan, spec or summary), once; when it
   * fails bodyFailure says why. @param {string} key @param {import("gpui-kit").AsyncContext} cx
   */
  readBody(key, cx) {
    this.bodyFailure = null;
    const comment = this.detail?.comments?.find((/** @type {any} */ c) => c.id === key);
    if (comment?.loaded !== false) return;
    cx.spawn(async (cx) => {
      try {
        const body = await commentBody(key);
        // A refresh may have replaced the detail meanwhile: write to what is current too.
        const current = [
          comment,
          this.detail?.comments?.find((/** @type {any} */ c) => c.id === key),
          getStore()
            .cached(this.id)
            ?.comments?.find((/** @type {any} */ c) => c.id === key),
        ];
        for (const c of current) if (c) Object.assign(c, { body, loaded: true });
      } catch (e) {
        this.bodyFailure = classify(e);
      }
      cx.notify();
    });
  }

  /** The ticket action a single key runs, from the one list of actions. @param {string} k */
  keyAction(k) {
    const { ticket, runs } = this.detail;
    const terminal = runTerminal(this.id, ticket.id);
    const reason = runReason({ runs: runs ?? [], claim_machine: ticket.claim_machine }, terminal);
    return ticketActions(this.detail, reason).find((a) => a.keys?.toLowerCase() === k) ?? null;
  }

  /** The ticket's keys; true when one acted. None while only the list's row is there.
   *  @param {any} e @param {any} cx @returns {boolean} */
  onKey(e, cx) {
    const k = e.keystroke;
    if (!this.detail || this.detail.partial) return false;
    if (k === "d") nextLeft("ticket", this.id);
    else if (k === "t") nextSideTab("ticket", this.id);
    else if (k === "a") void perform(["object.actions"]);
    else {
      const op = this.keyAction(k);
      if (!op) return false;
      if (!op.reason && op.action) void perform(op.action, cx);
    }
    return true;
  }
}
