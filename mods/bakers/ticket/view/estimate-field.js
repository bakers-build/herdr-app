// ticket/view/estimate-field: the estimate typed in the tab Properties: its text, the ticket it belongs to and
// its save. Enter and leaving the field save, Esc drops what was typed. While somebody types, no change of the
// ticket touches the text.
import { InputState } from "gpui-base";
import { finishing, signal } from "../../core/signal.js";
import { ESTIMATE_HELP, estimateText, parseEstimate } from "../estimate.js";
import { clearNote, refuse, saveField } from "../fields.js";
import { getStore } from "../store.js";

const FIELD = "time_estimate";
/** The Enter that ends the typing also reaches the tab, this soon. */
const SAME_KEY_MS = 100;

/** @typedef {{ identifier: string, time_estimate?: number | null }} Ticket */

export class EstimateField {
  input = InputState.new({ placeholder: "Set estimate" });
  /** Whether the field has the keyboard for typing. */
  editing = false;
  /** @type {Ticket | null} the ticket shown, as last read */
  ticket = null;
  /** @type {number | null} what the ticket had when the typing began: what a save compares */
  base = null;
  /** What was sent and is not read back yet: it stands until a read that began after the save has answered.
   *  saved: the newest read begun when it was saved; null before.
   *  @type {{ seconds: number | null, saved: number | null } | null} */
  sent = null;
  /** @type {Promise<unknown>} the saves under way, one after the other */
  saving = Promise.resolve();
  enteredAt = 0;

  /** @param {() => void} leave gives the keyboard back to the tab */
  constructor(leave) {
    this.leave = leave;
    this.input.on("focus", (_e, cx) => {
      if (this.editing || !this.ticket) return;
      this.editing = true;
      this.base = this.seconds();
      clearNote(this.ticket.identifier, FIELD);
      cx?.notify?.();
    });
    this.input.on("submit", (_e, cx) => {
      this.enteredAt = Date.now();
      this.commit(cx, { leaving: false });
    });
    this.input.on("blur", (_e, cx) => this.commit(cx, { leaving: true }));
  }

  /** Whether the Enter just heard is the one that ended the typing. */
  get entered() {
    return Date.now() - this.enteredAt < SAME_KEY_MS;
  }

  /** The estimate as far as it is known. */
  seconds() {
    return (this.sent ? this.sent.seconds : this.ticket?.time_estimate) || null;
  }

  show() {
    const text = estimateText(this.seconds());
    if (this.input.value() !== text) this.input.set_value(text);
  }

  /** Takes the ticket as last read; what is being typed for another one is saved to that.
   *  @param {any} cx @param {Ticket | null} ticket */
  follow(cx, ticket) {
    const other = ticket?.identifier !== this.ticket?.identifier;
    if (other) this.commit(cx, { leaving: true });
    if (other || this.readBack()) this.sent = null;
    this.ticket = ticket;
    if (!this.editing) this.show();
  }

  /** Whether the ticket was read since the save. */
  readBack() {
    const saved = this.sent?.saved ?? null;
    return saved !== null && getStore().readOf(this.ticket?.identifier) > saved;
  }

  focus() {
    this.input.focus();
  }

  /** Ends the typing without a save. */
  drop() {
    this.editing = false; // before the keyboard leaves: that would save
    if (this.ticket) clearNote(this.ticket.identifier, FIELD); // it was about the text
    this.show();
    this.leave();
  }

  /** Saves what was typed. @param {any} cx @param {{ leaving: boolean }} o leaving: the keyboard left already;
   *  else a text that is no time stays, to be corrected */
  commit(cx, { leaving }) {
    const { ticket, base } = this;
    if (!this.editing || !ticket) return;
    const text = this.input.value().trim();
    const seconds = parseEstimate(text);
    if (seconds === null) refuse(ticket.identifier, FIELD, ESTIMATE_HELP);
    if (seconds === null && !leaving) return;
    this.editing = false;
    if (!leaving) this.leave();
    const same = text === estimateText(base) || seconds === (base ?? 0);
    if (seconds !== null && !same) this.save(cx, ticket, base, seconds);
    this.show();
    cx?.notify?.();
  }

  /** @param {any} cx @param {Ticket} ticket @param {number | null} base @param {number} seconds */
  save(cx, ticket, base, seconds) {
    const sent = { seconds, saved: /** @type {number | null} */ (null) };
    this.sent = sent;
    const before = this.saving;
    this.saving = finishing(cx, async () => {
      await before;
      const outcome = await saveField(ticket.identifier, FIELD, base, { value: seconds }, () => {
        sent.saved = getStore().newestRead();
      });
      if (outcome === "saved" || this.sent !== sent) return;
      this.sent = null;
      signal(); // the value it had stands again
    });
  }
}
