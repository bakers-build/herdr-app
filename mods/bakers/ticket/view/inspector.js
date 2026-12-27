// ticket/view/inspector: the Ticket panel's inspector groups (view/context.js draws them beside
// the canvas, or below it in a narrow panel, in the order of ticket/placement.js): Reviews,
// Properties (the placement's rows; Type and Recipe menus, label × and +), Relations and Code
// (collapsed, with their summary), then the panel's own
// Links, Status (Frozen) and Agent and runner. Each group is `group-<slug>`.
import { div } from "gpui-kit";
import { h_flex, Input, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { openRoute } from "../../core/router.js";
import { PANEL_PLACEMENT, slug } from "../placement.js";
import { clearNote, fieldNote, PICKS, saveField } from "../fields.js";
import { machineLine } from "../presenter/machine.js";
import { runnerLine } from "../presenter/runner.js";
import { enqueue } from "../../runner/store.js";
import { runTerminal, showAgent } from "../terminal.js";
import { tokens } from "../../ui/theme.js";
import { button } from "../../ui/components/button.js";
import { entry } from "../../ui/components/entry.js";
import { openForm } from "../../ui/form/dialog.js";
import { openUrl } from "../../ui/open-url.js";
import { dot } from "../../ui/components/dot.js";
import { statusLine } from "../../ui/components/status-line.js";
import { heading, mono } from "../../ui/components/text.js";

/** @typedef {(panel: any, vm: any, page: any) => any} Renderer */

/** A group of the inspector, `group-<slug>`, ruled off above. @param {string} item @param {any} content */
const group = (item, content) =>
  v_flex()
    .id(`group-${slug(item)}`)
    .pt(10)
    .border_t(1)
    .border_color(tokens().border)
    .child(content);

const label = (/** @type {string} */ text) =>
  div().text_size(11).text_color(tokens().muted).child(text);

/** A name and its value; span takes the whole row. @param {any} name @param {any} value */
const cell = (name, value, span = false) =>
  v_flex()
    .when(span, (el) => el.w_full())
    .when(!span, (el) => el.w(160))
    .child(name)
    .child(value);

/** A plain value, muted when it is "-". @param {string} value */
const plain = (value) =>
  div()
    .when(value === "-", (el) => el.text_color(tokens().muted))
    .child(value);

/** @param {any} panel @param {any} vm */
function reviews(panel, vm) {
  const doc = panel.doc;
  return v_flex()
    .id("reviews")
    .gap(10)
    .child(heading("Reviews"))
    .when(!vm.reviews.length, (el) => el.child(div().text_color(tokens().muted).child("None yet.")))
    .children(
      vm.reviews.map((/** @type {any} */ c) =>
        entry(c, doc.open.has(c.key), (cx) => doc.toggle(c.key, cx)),
      ),
    );
}

/** The labels, each with × while the ticket is open, then +. @param {any} panel @param {any} vm @param {any} p */
function labels(panel, vm, p) {
  const t = tokens();
  return h_flex()
    .id("value-labels")
    .gap(4)
    .mt(2)
    .flex_wrap()
    .when(Boolean(p.reason), (el) => el.tooltip(p.reason))
    .children(
      p.value.map((/** @type {string} */ name) =>
        h_flex()
          .h(20)
          .px(8)
          .gap(4)
          .items_center()
          .rounded(10)
          .border(1)
          .border_color(t.border)
          .bg(t.raised)
          .text_size(11)
          .child(name)
          .when(!p.locked, (el) =>
            el.child(
              div()
                .id(`label-x-${name}`)
                .text_color(t.muted)
                .cursor_pointer()
                .on_click((_e, cx) => {
                  // one removal at a time: the next one's base is the list after this one
                  if (panel.saving.has("labels")) return;
                  panel.saving.add("labels");
                  cx.spawn(async (cx) => {
                    try {
                      await saveField(vm.id, "labels", p.base, { remove: [name] });
                      await panel.load(vm.id);
                    } finally {
                      panel.saving.delete("labels");
                    }
                    cx.notify();
                  });
                })
                .child("×"),
            ),
          ),
      ),
    )
    .when(!p.locked, (el) =>
      el.child(
        h_flex()
          .id("label-add")
          .h(20)
          .px(8)
          .items_center()
          .rounded(10)
          .border(1)
          .border_dashed()
          .border_color(t.muted)
          .bg(t.surface)
          .text_size(11)
          .text_color(t.muted)
          .cursor_pointer()
          .on_click(() => openPicker(vm, p))
          .child("+"),
      ),
    );
}

/** Opens the field's picker on the value shown; the field's note goes: a new change begins.
 *  @param {any} vm @param {any} p */
const openPicker = (vm, p) => {
  clearNote(vm.id, p.field);
  openRoute("ticket.field-picker", { ticket: vm.id, field: p.field, base: p.base });
};

/** A field's value: the text, a muted "None" when empty. @param {any} p */
const value = (p) =>
  div()
    .id(`value-${p.field}`)
    .when(p.empty, (el) => el.text_color(tokens().muted))
    .child(p.value);

/** "Saved" (muted) or why not (the server's words) under the field, for ten seconds or until
 *  the next change.
 *  @param {any} vm @param {string} name */
function note(vm, name) {
  const n = fieldNote(vm.id);
  if (n?.field !== name) return null;
  return div()
    .id(`note-${name}`)
    .text_size(11)
    .text_color(n.error ? tokens().blocked : tokens().muted)
    .child(n.text);
}

/** One field: its label above its value, `prop-<field>`, and its note. @param {any} vm @param {any} p @param {any} content */
const field = (vm, p, content) => {
  const n = note(vm, p.field);
  return v_flex()
    .id(`prop-${p.field}`)
    .when(Boolean(PICKS[p.field]?.multi), (el) => el.w_full())
    .flex_1()
    .min_w(0)
    .gap(2)
    .child(label(p.label))
    .child(content)
    .when(Boolean(n), (el) => el.child(/** @type {any} */ (n)));
};

/**
 * A field as drawn: labels as chips, origin as a link, a picked field opens its picker, the
 * others as text. @param {any} panel @param {any} vm @param {any} p
 */
function drawField(panel, vm, p) {
  if (p.field === "labels") return field(vm, p, labels(panel, vm, p));
  if (INLINE.includes(p.field) && !p.reason) return field(vm, p, inline(panel, vm, p));
  if (p.reason) return field(vm, p, value(p).tooltip(p.reason));
  if (PICKS[p.field]) {
    const picked = value(p)
      .cursor_pointer()
      .on_click(() => openPicker(vm, p));
    if (p.field !== "conductor_id" || !p.base) return field(vm, p, picked);
    const open = div()
      .id("runner-open")
      .text_size(11)
      .text_color(tokens().accent)
      .cursor_pointer()
      .on_click(() => openRunner(p.base))
      .child("Open");
    return field(vm, p, h_flex().gap(6).min_w(0).child(picked).child(open));
  }
  return field(vm, p, value(p));
}

/** Shows a runner in the overlay Manage bakers. @param {string} uuid */
const openRunner = (uuid) => void perform(["manage.open", "runners", uuid]);

/** The fields edited in place. */
const INLINE = ["time_estimate", "origin"];

/**
 * Estimate or Origin: the value, which a click turns into an input (view/inline-field.js), and
 * for an origin with a web address the link that opens it.
 * @param {any} panel @param {any} vm @param {any} p
 */
function inline(panel, vm, p) {
  const t = tokens();
  const editor = panel.inline;
  if (editor?.editing(p.field)) {
    const error = editor.open.error;
    return v_flex()
      .gap(2)
      .child(
        div()
          .id(`inline-${p.field}`)
          .h(24)
          .px(6)
          .flex()
          .items_center()
          .rounded(4)
          .border(1)
          .border_color(t.accent)
          .bg(t.surface)
          .child(Input.new(editor.input).w_full()),
      )
      .when(Boolean(error), (el) =>
        el.child(
          div().id(`inline-error-${p.field}`).text_size(11).text_color(t.blocked).child(error),
        ),
      );
  }
  return h_flex()
    .gap(6)
    .min_w(0)
    .child(
      value(p)
        .cursor_pointer()
        .on_click((_e, cx) => {
          editor?.start(vm.id, p.field, p.base, cx);
          cx.notify();
        }),
    )
    .when(Boolean(p.url), (el) =>
      el.child(
        div()
          .id("origin-open")
          .text_size(11)
          .text_color(t.accent)
          .cursor_pointer()
          .on_click(() => openUrl(p.url))
          .child("Open"),
      ),
    );
}

/** A placement row's fields as lines: single-value fields side by side, each multi-value field
 *  (reviewers, labels: chips that wrap) on a line of its own, full width.
 *  @param {string[]} fields @returns {string[][]} */
function lines(fields) {
  /** @type {string[][]} */
  const out = [];
  for (const f of fields) {
    const last = out.at(-1);
    if (PICKS[f]?.multi) out.push([f]);
    else if (last && !PICKS[last[0]]?.multi) last.push(f);
    else out.push([f]);
  }
  return out;
}

/** The property rows of the placement (fields joined by a space), no headings between them.
 *  @param {any} panel @param {any} vm */
function properties(panel, vm) {
  const byField = new Map(vm.properties.map((/** @type {any} */ p) => [p.field, p]));
  return v_flex()
    .id("properties")
    .gap(10)
    .child(heading("Properties"))
    .children(
      PANEL_PLACEMENT["property-rows"].map((row, i) =>
        v_flex()
          .id(`prop-row-${i}`)
          .gap(10)
          .children(
            lines(row.split(" ")).map((fields, j) =>
              h_flex()
                .id(`prop-line-${i}-${j}`)
                .items_start()
                .gap(12)
                .children(fields.map((f) => drawField(panel, vm, byField.get(f)))),
            ),
          ),
      ),
    );
}

/**
 * A collapsed group: its heading and summary on a row that opens and closes it, then its
 * content while open. @param {any} panel @param {string} key @param {string} title
 * @param {string} summary @param {() => any} content
 */
function disclosure(panel, key, title, summary, content) {
  const doc = panel.doc;
  const open = Boolean(doc?.disclosed.has(key));
  return v_flex()
    .id(key)
    .gap(10)
    .child(
      h_flex()
        .id(`${key}-toggle`)
        .gap(8)
        .justify_between()
        .cursor_pointer()
        .on_click((_e, cx) => {
          if (open) doc.disclosed.delete(key);
          else doc.disclosed.add(key);
          cx.notify();
        })
        .child(heading(title))
        .child(div().text_size(11).text_color(tokens().muted).child(summary)),
    )
    .when(open, (el) => el.child(content()));
}

/** Parent, Blocked by and Origin, collapsed. @param {any} panel @param {any} vm */
function relations(panel, vm) {
  const r = vm.relations;
  return disclosure(panel, "relations", "Relations", r.summary, () =>
    v_flex()
      .gap(10)
      .children(r.fields.map((/** @type {any} */ p) => drawField(panel, vm, p))),
  );
}

/** Branch and base branch, read-only and collapsed; empty rows are left out. @param {any} panel @param {any} vm */
function code(panel, vm) {
  const c = vm.code;
  return disclosure(panel, "code", "Code", c.summary, () =>
    v_flex()
      .gap(10)
      .children(
        c.rows.map((/** @type {any} */ p) =>
          v_flex().id(`code-${p.field}`).gap(2).child(label(p.label)).child(mono(p.value, 11)),
        ),
      ),
  );
}

/** @param {any} vm */
function links(vm) {
  const t = tokens();
  return v_flex()
    .id("links")
    .gap(4)
    .child(heading("Links"))
    .when(!vm.links.length, (el) => el.child(plain("-")))
    .children(
      vm.links.map((/** @type {any} */ l, /** @type {number} */ i) =>
        div()
          .id(`link-${i}`)
          .text_color(t.accent)
          .cursor_pointer()
          .on_click(() => openUrl(l.uri))
          .child(l.title),
      ),
    );
}

/** @param {any} vm */
function status(vm) {
  const s = vm.status;
  return v_flex()
    .id("status")
    .gap(6)
    .child(heading("Status"))
    .child(
      cell(
        label("Frozen"),
        h_flex()
          .gap(4)
          .items_center()
          .child(s.text)
          .child(
            button(s.form, s.label, () => openForm(s.form, { ticket: vm.id }), {
              h: 20,
              px: 6,
              size: 11,
            }).rounded(4),
          ),
      ),
    );
}

/** The ticket's runner: its name (opens it), online or offline, and while offline whether the
 *  ticket waits for it and Start runner. @param {NonNullable<ReturnType<typeof runnerLine>>} r */
function runner(r) {
  const t = tokens();
  const s = r.status;
  const small = (/** @type {string} */ text, color = t.muted) =>
    div().text_size(11).text_color(color).child(text);
  return v_flex()
    .id("ticket-runner")
    .gap(4)
    .child(
      h_flex()
        .gap(6)
        .items_center()
        .child(dot(r.online ? "done" : "muted", !r.online))
        .child(
          div()
            .id("ticket-runner-name")
            .cursor_pointer()
            .text_color(t.accent)
            .on_click(() => openRunner(r.uuid))
            .child(r.name),
        )
        .child(small(r.text)),
    )
    .when(r.waits, (el) => el.child(small("The ticket waits until it runs.")))
    .when(Boolean(s), (el) =>
      s
        ? el
            .child(
              h_flex().child(
                button(
                  "ticket-runner-start",
                  s.label,
                  (_e, cx) => {
                    enqueue("start", r.uuid);
                    cx.notify();
                  },
                  { h: 24, size: 11, ...(s.reason ? { disabled: true, reason: s.reason } : {}) },
                ),
              ),
            )
            .children(s.reason ? [small(s.reason)] : [])
            .children(s.error ? [small(s.error, t.blocked)] : [])
        : el,
    );
}

/** The run's machine while Herdr does not reach it: why, and the sign-in to the private network
 *  where that helps. @param {NonNullable<ReturnType<typeof machineLine>>} m */
function machine(m) {
  const t = tokens();
  return v_flex()
    .id("ticket-machine")
    .gap(4)
    .child(m.text)
    .when(Boolean(m.reason), (el) =>
      el.child(div().text_size(11).text_color(t.muted).child(m.reason)),
    )
    .when(m.join, (el) =>
      el.child(
        h_flex().child(
          button(
            "ticket-join",
            "Join private network",
            () => void perform(["machine.signin", m.workspace]),
            { h: 24, size: 11 },
          ),
        ),
      ),
    );
}

/** @param {any} panel @param {any} vm */
function agent(panel, vm) {
  const detail = panel.doc.detail;
  const line = runnerLine(detail.ticket);
  const t = tokens();
  const small = { h: 24, size: 11 };
  const term = runTerminal(vm.id, detail.ticket.id);
  const { claim_machine, project } = detail.ticket;
  const where = machineLine({ runs: detail.runs, claim_machine, project }, term);
  return v_flex()
    .id("agent-section")
    .gap(6)
    .child(heading("Agent and runner"))
    .child(
      statusLine(null, {
        tone: vm.agent.tone,
        ring: vm.agent.ring,
        text: vm.agent.text,
        rest: vm.agent.rest,
        colored: true,
      }),
    )
    .children(where ? [machine(where)] : [])
    .children(line ? [runner(line)] : [])
    .child(
      h_flex()
        .gap(6)
        .flex_wrap()
        .child(
          button(
            "show-agent",
            "Show agent",
            term ? () => showAgent(vm.id) : null,
            vm.agent.show ? { ...small, disabled: true, reason: vm.agent.show } : small,
          ),
        )
        .child(button("move-to", "Move to...", () => void perform(["ticket.move", vm.id]), small))
        .child(
          button(
            "cancel-run",
            "Cancel run...",
            vm.agent.cancel ? null : () => openForm("cancel", { ticket: vm.id }),
            vm.agent.cancel ? { ...small, disabled: true, reason: vm.agent.cancel } : small,
          ),
        ),
    )
    .child(div().text_size(11).text_color(t.muted).child(vm.agent.hint));
}

/** @type {Record<string, Renderer>} */
export const INSPECTOR = {
  Reviews: (panel, vm) => group("Reviews", reviews(panel, vm)),
  Properties: (panel, vm) => group("Properties", properties(panel, vm)),
  Relations: (panel, vm) => group("Relations", relations(panel, vm)),
  Code: (panel, vm) => group("Code", code(panel, vm)),
  Links: (_panel, vm) => group("Links", links(vm)),
  Status: (_panel, vm) => group("Status", status(vm)),
  "Agent and runner": (panel, vm) => group("Agent and runner", agent(panel, vm)),
};
