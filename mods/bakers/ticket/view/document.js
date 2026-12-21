// ticket/view/document: one ticket's document in the panel (view/context.js): the header (ID, state
// pill and its menu, Frozen, the agent line, Edit..., ...; cmd-K opens the actions palette), the
// title or the edit form (a click on the title), the Needs-you card, the comments and the active
// document tab. Comments are neither written nor edited from here. Keys: A acts on the card, D
// shows the next document, T the next tab (Overview, Testing while offered, Runs), and
// the ticket's action keys (operations/actions.js: E Edit..., X Cancel ticket..., F Freeze...,
// Y copies the identifier, G shows the agent, R moves the run); cmd-Enter and Esc belong to the
// edit form while it is open (other keys too). It never takes the focus on its own.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { notify } from "herdr";
import { runReason, runTerminal, showAgent } from "../terminal.js";
import { ticketActions } from "../operations/actions.js";
import { testing } from "../presenter/context.js";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { formKey } from "../../form/keys.js";
import { FormState } from "../../form/state.js";
import { submit } from "../../form/submit.js";
import { button } from "../../ui/components/button.js";
import { callout } from "../../ui/components/callout.js";
import { entry } from "../../ui/components/entry.js";
import { openForm } from "../../ui/form/dialog.js";
import { inlineForm } from "../../ui/form/inline.js";
import { FormInputs } from "../../ui/form/inputs.js";
import { openMenu } from "../../ui/components/menu.js";
import { pill } from "../../ui/components/pill.js";
import { failureView } from "../../ui/components/state.js";
import { statusLine } from "../../ui/components/status-line.js";
import { heading, mono } from "../../ui/components/text.js";
import { commentBody } from "../repository.js";
import { getStore, ready } from "../store.js";
import { editForm } from "../form/edit.js";
import { DOCUMENT_KINDS } from "../presenter/context.js";
import { moreItems } from "../operations/more.js";
import { STATE_MENU_FOOTER, stateItems } from "../operations/state.js";

/** A form in place: its definition, state and inputs. */
class Inline {
  /** @param {any} def */
  constructor(def) {
    this.def = def;
    this.state = new FormState(def);
    this.inputs = new FormInputs(def, this.state);
  }
}

/** One ticket's document: its detail, the open edit form and the keys. The panel
 *  (view/context.js) makes one per followed ticket and draws its parts. */
export class TicketDocument {
  /** @type {any} */
  detail = null;
  /** @type {import("../../core/errors.js").Failure | null} */
  failure = null;
  /** @type {Set<string>} the expanded entries */
  open = new Set();
  /** @type {import("../../core/errors.js").Failure | null} why the last body could not be read */
  bodyFailure = null;
  /** @type {Inline | null} the open edit form */
  editor = null;
  /** @type {string | null} the document tab chosen (a comment type); null: the first present */
  docKind = null;
  /** @type {Set<string>} the long sections shown whole (More) */
  sectionsOpen = new Set();
  /** @type {Set<string>} the inspector's collapsed groups shown open (relations, code) */
  disclosed = new Set();
  /** @type {"overview" | "testing" | "runs"} the ticket's tab chosen; Testing shows only while offered */
  tab = "overview";

  /** @param {string} id @param {() => Promise<void> | void} [reload] the panel's reload after a send */
  constructor(id, reload) {
    this.id = id;
    this.reload = reload ?? (() => this.load());
    this.seed();
  }

  /** Starts from what the store has: the ticket read before, else the list's row (partial). */
  seed() {
    const store = getStore();
    this.detail ??= store.cached(this.id) ?? store.partial(this.id);
  }

  /** The detail is the list's row only: nothing edits or moves the ticket yet. */
  get partial() {
    return Boolean(this.detail?.partial);
  }

  async load() {
    try {
      await ready();
      this.seed();
      this.detail = await getStore().ticket(this.id);
      this.failure = null;
    } catch (e) {
      this.failure = classify(e);
    }
  }

  /**
   * Opens or folds a comment. The first opening of one read without its body (an older plan, spec
   * or summary) reads that body, once; if it fails the entry stays unread and folded.
   * @param {string} key @param {import("gpui-kit").Context} cx
   */
  toggle(key, cx) {
    if (this.open.has(key)) {
      this.open.delete(key);
      cx.notify();
      return;
    }
    this.open.add(key);
    this.readBody(key, cx);
    cx.notify();
  }

  /**
   * Reads the body of a comment read without it (an older plan, spec or summary), once; if it
   * fails the entry folds again and bodyFailure says why. @param {string} key @param {import("gpui-kit").Context} cx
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
        this.open.delete(key);
        this.bodyFailure = classify(e);
      }
      cx.notify();
    });
  }

  /** The document kinds this ticket has, in the web's order. */
  docKinds() {
    const present = new Set((this.detail?.comments ?? []).map((/** @type {any} */ c) => c.type));
    return DOCUMENT_KINDS.map(([type]) => type).filter((type) => present.has(type));
  }

  /** The active document tab: the chosen kind while present, else the first present. @param {{ type: string }[]} [docs] */
  docTab(docs) {
    const kinds = docs ? docs.map((d) => d.type) : this.docKinds();
    return this.docKind && kinds.includes(this.docKind) ? this.docKind : (kinds[0] ?? null);
  }

  /** D: the next document tab, wrapping; false when the ticket has none. */
  nextDoc() {
    const kinds = this.docKinds();
    if (!kinds.length) return false;
    const at = kinds.indexOf(/** @type {string} */ (this.docTab()));
    this.docKind = kinds[(at + 1) % kinds.length];
    return true;
  }

  terminal() {
    return runTerminal(this.id, this.detail?.ticket?.id);
  }

  runInfo() {
    return { runs: this.detail?.runs ?? [], claim_machine: this.detail?.ticket?.claim_machine };
  }

  showAgent() {
    if (this.terminal()) showAgent(this.id);
  }

  /** The tabs offered, in order: Overview, Testing (while ready-to-test), Runs. @returns {("overview" | "testing" | "runs")[]} */
  tabs() {
    return this.detail && testing(this.detail).available
      ? ["overview", "testing", "runs"]
      : ["overview", "runs"];
  }

  /** The tab shown: the chosen one while offered, else Overview, which then stays chosen, so a
   *  Testing tab that comes back is not shown again until it is chosen. */
  shownTab() {
    if (!this.tabs().includes(this.tab)) this.tab = "overview";
    return this.tab;
  }

  /** T: the next tab offered, wrapping; false before the ticket is loaded. */
  nextTab() {
    if (!this.detail) return false;
    const tabs = this.tabs();
    this.tab = tabs[(tabs.indexOf(this.shownTab()) + 1) % tabs.length];
    return true;
  }

  /** The ticket action a single key (E, X, F, Y, G, R) runs, from the one list of actions. @param {string} k */
  keyAction(k) {
    if (!this.detail || this.partial) return null;
    const reason = runReason(this.runInfo(), this.terminal());
    return ticketActions(this.detail, reason).find((a) => a.keys?.toLowerCase() === k) ?? null;
  }

  edit() {
    if (this.detail && !this.partial && !this.editor) {
      this.editor = new Inline(editForm(this.detail.ticket));
      this.editor.inputs.focus("title");
    }
  }

  /** A: a question is answered in the run (shown when it is live here); a plan is approved. */
  act() {
    const d = this.detail;
    if (this.partial) return;
    if (d?.why === "Asked a question") this.showAgent();
    else if (d?.why === "Plan ready for approval")
      openForm("state", { ticket: this.id, from: d.ticket.state, to: "working" });
  }

  /** Sends the edit form with a variant, then closes it. @param {Inline} f @param {string} variant @param {import("gpui-kit").Context} cx */
  send(f, variant, cx) {
    f.state.values.variant = variant;
    cx.spawn(async (cx) => {
      const r = await submit(f.def, f.state);
      if (r.ok) {
        if (r.success) notify({ title: r.success, level: "success" });
        if (f === this.editor) this.editor = null;
        await this.reload();
      }
      cx.notify();
    });
  }

  /** The panel's keys; true when one acted. @param {any} e @param {any} cx @returns {boolean} */
  onKey(e, cx) {
    const k = e.keystroke;
    if (this.partial) return false;
    const active = this.editor;
    if (active) {
      const what = formKey(k, "inline");
      if (what === "submit") this.send(active, active.def.defaultVariant, cx);
      else if (what === "cancel") this.editor = null;
      else return false;
    } else if (k === "a") this.act();
    else if (k === "d") return this.nextDoc();
    else if (k === "t") return this.nextTab();
    else {
      const op = this.keyAction(k);
      if (!op) return false;
      if (!op.reason && op.action) void perform(op.action, cx);
    }
    return true;
  }

  /** @param {any} vm */
  header(vm) {
    const wait = this.partial;
    return h_flex()
      .id("doc-header")
      .items_center()
      .gap(8)
      .flex_wrap()
      .child(mono(vm.id, 12).font_semibold())
      .child(
        pill(vm.state, {
          id: "state-pill",
          chevron: true,
          size: 11,
          onClick: () =>
            wait ||
            openMenu(stateItems(vm.id, vm.state), { footer: STATE_MENU_FOOTER, footerApi: true }),
        }),
      )
      .when(vm.frozen, (el) => el.child(pill("Frozen", { strong: true, size: 11 })))
      .child(
        statusLine("agent-line", {
          tone: vm.agent.tone,
          ring: vm.agent.ring,
          text: vm.agent.line,
          size: 12,
        }),
      )
      .child(div().flex_1())
      .child(this.editButton(wait))
      .child(
        button("more", "...", wait ? null : () => openMenu(moreItems(this.detail)), {
          h: 24,
          px: 0,
          disabled: wait,
        })
          .w(24)
          .justify_center(),
      );
  }

  /** The header's Edit..., the ticket's Edit action: disabled with its reason when it cannot run.
   *  @param {boolean} wait the detail is the list's row only */
  editButton(wait) {
    const op = wait ? null : this.keyAction("e");
    const reason = op?.reason ?? null;
    const action = reason ? null : op?.action;
    return button("edit", "Edit...", action ? (_e, cx) => void perform(action, cx) : null, {
      h: 24,
      size: 12,
      disabled: wait || Boolean(reason),
      ...(reason ? { reason } : {}),
    });
  }

  /** @param {any} card */
  card(card) {
    if (!card) return null;
    const why = runReason(this.runInfo(), this.terminal());
    const buttons =
      card.kind === "question"
        ? [
            button(
              "answer-in-run",
              "Answer in the run",
              why ? null : () => this.showAgent(),
              why ? { primary: true, disabled: true, reason: why } : { primary: true },
            ),
          ]
        : card.kind === "plan"
          ? [button("approve-plan", "Approve plan...", () => this.act(), { primary: true })]
          : [];
    return callout("needs-card", card, buttons);
  }

  /** The title, or the edit form in its place while editing. @param {any} vm */
  title(vm) {
    const editor = this.editor;
    if (editor) return inlineForm("editor", editor.def, editor.inputs);
    return div()
      .id("title")
      .text_size(18)
      .font_semibold()
      .line_height("23px")
      .on_click((_e, cx) => {
        this.edit();
        cx.notify();
      })
      .child(vm.title);
  }

  /** @param {any} vm */
  comments(vm) {
    return v_flex()
      .id("comments")
      .gap(10)
      .child(heading(vm.commentsHeading))
      .when(Boolean(this.bodyFailure), (el) =>
        el.child(failureView(/** @type {any} */ (this.bodyFailure), null)),
      )
      .children(
        vm.comments.map((/** @type {any} */ c) =>
          entry(c, this.open.has(c.key), (cx) => this.toggle(c.key, cx)),
        ),
      );
  }
}
