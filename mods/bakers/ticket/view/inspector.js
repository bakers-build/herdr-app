// ticket/view/inspector: the groups of the tab Properties (view/properties.js draws them in the order of
// ticket/placement.js):
// Properties (one field per line; Type and Recipe menus, label × and +), Relations and Code
// (collapsed, with their summary), then the panel's own
// Links, Status (Frozen) and Agent and runner. Each group is `group-<slug>`.
import { div } from "gpui-kit";
import { h_flex, Input, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { openRoute } from "../../core/router.js";
import { PANEL_PLACEMENT, slug } from "../placement.js";
import { CONNECTING } from "../../machine/presenter/add.js";
import { clearNote, fieldNote, PICKS, saveField } from "../fields.js";
import { runnerLine } from "../presenter/runner.js";
import { openableProject } from "../../runner/presenter/project.js";
import { enqueue, getRunners } from "../../runner/store.js";
import { getStore, serveRequested } from "../store.js";
import { runTerminal, showAgent } from "../terminal.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";
import { button } from "../../ui/components/button.js";
import { openForm } from "../../ui/form/dialog.js";
import { openUrl } from "../../ui/open-url.js";
import { dot } from "../../ui/components/dot.js";
import { statusLine } from "../../ui/components/status-line.js";
import { heading, mono } from "../../ui/components/text.js";

/** @typedef {(panel: any, vm: any) => any} Renderer */

/** A group of the inspector, `group-<slug>`, ruled off above. @param {string} item @param {any} content */
const group = (item, content) =>
  v_flex()
    .id(`group-${slug(item)}`)
    .pt(space.inline)
    .border_t(1)
    .border_color(tokens().border)
    .child(content);

const label = (/** @type {string} */ text) =>
  div().map(type.label).text_color(tokens().muted).child(text);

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

/** The labels, each with × while the ticket is open, then +. @param {any} panel @param {any} vm @param {any} p */
function labels(panel, vm, p) {
  const t = tokens();
  return h_flex()
    .id("value-labels")
    .gap(space.inline_xs)
    .mt(space.hair)
    .flex_wrap()
    .when(Boolean(p.reason), (el) => el.tooltip(p.reason))
    .children(
      p.value.map((/** @type {string} */ name) =>
        h_flex()
          .h(row.tag)
          .px(space.inline)
          .gap(space.inline_xs)
          .items_center()
          .rounded_full()
          .border(1)
          .border_color(t.border)
          .bg(t.raised)
          .map(type.badge)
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
                      // the next removal starts from the list the read after the save brings,
                      // whichever copy began it
                      await serveRequested();
                      await getStore().readsOver(vm.id);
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
          .h(row.tag)
          .px(space.inline)
          .items_center()
          .rounded_full()
          .border(1)
          .border_dashed()
          .border_color(t.muted)
          .bg(t.surface)
          .map(type.badge)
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
    .map(type.meta)
    .text_color(n.error ? tokens().blocked : tokens().muted)
    .child(n.text);
}

/** One field, full width: its label above its value, `prop-<field>`, and its note. @param {any} vm @param {any} p @param {any} content */
const field = (vm, p, content) => {
  const n = note(vm, p.field);
  return v_flex()
    .id(`prop-${p.field}`)
    .w_full()
    .min_w(0)
    .gap(space.hair)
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
    const project =
      p.field === "conductor_id" ? openableProject(getRunners().runner(p.base)) : null;
    if (!project) return field(vm, p, picked);
    const open = div()
      .id("runner-open")
      .map(type.meta)
      .text_color(tokens().accent)
      .cursor_pointer()
      .on_click(() => openProject(project))
      .child("Open");
    return field(vm, p, h_flex().gap(space.inline).min_w(0).child(picked).child(open));
  }
  return field(vm, p, value(p));
}

/** Shows a runner's project in the panel, where the runner is operated. @param {string} uuid */
const openProject = (uuid) => void perform(["project.open", uuid]);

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
      .gap(space.hair)
      .child(
        div()
          .id(`inline-${p.field}`)
          .h(row.control_sm)
          .px(space.inline)
          .flex()
          .items_center()
          .rounded(radius.xs)
          .border(1)
          .border_color(t.accent)
          .bg(t.surface)
          .child(Input.new(editor.input).w_full()),
      )
      .when(Boolean(error), (el) =>
        el.child(
          div().id(`inline-error-${p.field}`).map(type.meta).text_color(t.blocked).child(error),
        ),
      );
  }
  return h_flex()
    .gap(space.inline)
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
          .map(type.meta)
          .text_color(t.accent)
          .cursor_pointer()
          .on_click(() => openUrl(p.url))
          .child("Open"),
      ),
    );
}

/** The placement's properties, one per line, no headings between them.
 *  @param {any} panel @param {any} vm */
function properties(panel, vm) {
  const byField = new Map(vm.properties.map((/** @type {any} */ p) => [p.field, p]));
  return v_flex()
    .id("properties")
    .gap(space.inline)
    .child(heading("Properties"))
    .children(PANEL_PLACEMENT.properties.map((f) => drawField(panel, vm, byField.get(f))));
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
    .gap(space.inline)
    .child(
      h_flex()
        .id(`${key}-toggle`)
        .gap(space.inline)
        .justify_between()
        .cursor_pointer()
        .on_click((_e, cx) => {
          if (open) doc.disclosed.delete(key);
          else doc.disclosed.add(key);
          cx.notify();
        })
        .child(heading(title))
        .child(div().map(type.meta).text_color(tokens().muted).child(summary)),
    )
    .when(open, (el) => el.child(content()));
}

/** Parent, Blocked by and Origin, collapsed. @param {any} panel @param {any} vm */
function relations(panel, vm) {
  const r = vm.relations;
  return disclosure(panel, "relations", "Relations", r.summary, () =>
    v_flex()
      .gap(space.inline)
      .children(r.fields.map((/** @type {any} */ p) => drawField(panel, vm, p))),
  );
}

/** Branch and base branch, read-only and collapsed; empty rows are left out. @param {any} panel @param {any} vm */
function code(panel, vm) {
  const c = vm.code;
  return disclosure(panel, "code", "Code", c.summary, () =>
    v_flex()
      .gap(space.inline)
      .children(
        c.rows.map((/** @type {any} */ p) =>
          v_flex().id(`code-${p.field}`).gap(space.hair).child(label(p.label)).child(mono(p.value)),
        ),
      ),
  );
}

/** @param {any} vm */
function links(vm) {
  const t = tokens();
  return v_flex()
    .id("links")
    .gap(space.inline_xs)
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
    .gap(space.inline_xs)
    .child(heading("Status"))
    .child(
      cell(
        label("Frozen"),
        h_flex()
          .gap(space.inline_xs)
          .items_center()
          .child(s.text)
          .child(
            button(s.form, s.label, () => openForm(s.form, { ticket: vm.id }), {
              h: row.tag,
            }).rounded(radius.xs),
          ),
      ),
    );
}

/** The ticket's runner: its name (opens its project), online or offline, and while offline whether the
 *  ticket waits for it and Start runner; a button when Herdr does not have its machine. @param {NonNullable<ReturnType<typeof runnerLine>>} r */
function runner(r) {
  const t = tokens();
  const s = r.status;
  const { add, project } = r;
  const small = (/** @type {string} */ text, color = t.muted) =>
    div().map(type.meta).text_color(color).child(text);
  return v_flex()
    .id("ticket-runner")
    .gap(space.inline_xs)
    .child(
      h_flex()
        .gap(space.inline_xs)
        .items_center()
        .child(dot(r.online ? "working" : "muted", !r.online))
        .child(
          div()
            .id("ticket-runner-name")
            .child(r.name)
            .when(project !== null, (el) =>
              el
                .cursor_pointer()
                .text_color(t.accent)
                .on_click(() => openProject(project ?? "")),
            ),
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
                  { h: row.control_sm, ...(s.reason ? { disabled: true, reason: s.reason } : {}) },
                ),
              ),
            )
            .children(s.reason ? [small(s.reason)] : [])
            .children(s.error ? [small(s.error, t.blocked)] : [])
        : el,
    )
    .when(Boolean(add), (el) =>
      add
        ? el
            .child(
              h_flex().child(
                button(
                  "ticket-machine-add",
                  add.label,
                  () => void perform(["machine.add", add.uuid]),
                  { h: row.control_sm, disabled: add.busy },
                ),
              ),
            )
            .children(add.busy ? [small(CONNECTING)] : [])
            .children(add.error ? [small(add.error, t.blocked)] : [])
        : el,
    );
}

/** @param {any} panel @param {any} vm */
function agent(panel, vm) {
  const line = runnerLine(panel.doc.detail.ticket);
  const t = tokens();
  const small = { h: row.control_sm };
  const term = runTerminal(vm.id, panel.doc?.detail?.ticket?.id);
  return v_flex()
    .id("agent-section")
    .gap(space.inline_xs)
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
    .children(line ? [runner(line)] : [])
    .child(
      h_flex()
        .gap(space.inline)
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
    .child(div().map(type.meta).text_color(t.muted).child(vm.agent.hint));
}

/** @type {Record<string, Renderer>} */
export const INSPECTOR = {
  Properties: (panel, vm) => group("Properties", properties(panel, vm)),
  Relations: (panel, vm) => group("Relations", relations(panel, vm)),
  Code: (panel, vm) => group("Code", code(panel, vm)),
  Links: (_panel, vm) => group("Links", links(vm)),
  Status: (_panel, vm) => group("Status", status(vm)),
  "Agent and runner": (panel, vm) => group("Agent and runner", agent(panel, vm)),
};
