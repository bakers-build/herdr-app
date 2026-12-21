// ticket/view/inspector: the Ticket panel's inspector groups (view/context.js draws them beside
// the canvas, or below it in a narrow panel, in the order of ticket/placement.js): Reviews,
// Properties (the web's order; Type and Recipe menus, label × and +), Code, then the panel's own
// Links, Status (Frozen) and Agent and conductor. Each group is `group-<slug>`.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, window } from "herdr";
import { perform } from "../../core/actions.js";
import { openRoute } from "../../core/router.js";
import { slug } from "../placement.js";
import { RECIPES, TYPES } from "../rules.js";
import { runTerminal, showAgent } from "../terminal.js";
import { tokens } from "../../ui/theme.js";
import { button } from "../../ui/components/button.js";
import { entry } from "../../ui/components/entry.js";
import { openForm } from "../../ui/form/dialog.js";
import { openMenu } from "../../ui/components/menu.js";
import { statusLine } from "../../ui/components/status-line.js";
import { heading, mono } from "../../ui/components/text.js";

/** @typedef {(panel: any, vm: any, page: any) => any} Renderer */

/** Opens a web link (http or https) with the system's opener (Herdr has no URL command); any
 *  other scheme, such as file: or a script, opens nothing. On Windows the link goes to the URL
 *  handler directly, since cmd would read & in it as a command separator. @param {string} url */
export function openUrl(url) {
  if (!/^https?:\/\/[^\s]+$/i.test(String(url ?? ""))) return;
  const platform = window()?.platform;
  if (platform === "macos") exec("open", [url]);
  else if (platform === "windows") exec("rundll32", ["url.dll,FileProtocolHandler", url]);
  else exec("xdg-open", [url]);
}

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
    .gap(4)
    .mt(2)
    .flex_wrap()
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
                .on_click((_e, cx) =>
                  cx.spawn(async (cx) => {
                    await perform(["ticket.labels", vm.id, { labels_remove: [name] }]);
                    await panel.load(vm.id);
                    cx.notify();
                  }),
                )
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
          .on_click(() => openRoute("ticket.label-picker", { ticket: vm.id }))
          .child("+"),
      ),
    );
}

/** @param {any} panel @param {any} vm */
function properties(panel, vm) {
  const t = tokens();
  const pick =
    (/** @type {string} */ field, /** @type {string[]} */ values, /** @type {string} */ current) =>
    () =>
      openMenu(
        values.map((v) => ({
          label: v,
          current: current === v,
          action: ["ticket.classify", vm.id, { [field]: v }],
        })),
      );
  /** @type {Record<string, (p: any) => any>} */
  const special = {
    labels: (p) => cell(label(p.label), labels(panel, vm, p), true),
    ticket_type: (p) =>
      cell(
        label(p.label),
        div()
          .id("prop-type")
          .cursor_pointer()
          .on_click(pick("type", TYPES, p.value))
          .child(p.value),
      ),
    recipe: (p) =>
      cell(
        label(p.label),
        div()
          .id("prop-recipe")
          .cursor_pointer()
          .on_click(pick("recipe", RECIPES, p.value))
          .child(p.value),
      ),
    origin: (p) =>
      cell(
        label(p.label),
        p.url
          ? div()
              .id("prop-origin")
              .text_color(t.accent)
              .cursor_pointer()
              .on_click(() => openUrl(p.url))
              .child(p.value)
          : plain(p.value),
        true,
      ),
  };
  return h_flex()
    .id("properties")
    .flex_wrap()
    .gap(12)
    .child(div().w_full().child(heading("Properties")))
    .children(
      vm.properties.map((/** @type {any} */ p) =>
        (special[p.field] ?? ((p) => cell(label(p.label), plain(p.value))))(p),
      ),
    );
}

/** @param {any} vm */
function code(vm) {
  return h_flex()
    .id("code")
    .flex_wrap()
    .gap(12)
    .child(div().w_full().child(heading("Code")))
    .children(
      vm.code.map((/** @type {any} */ p) =>
        cell(label(p.label), p.value === "-" ? plain("-") : mono(p.value, 11), true),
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

/** @param {any} panel @param {any} vm */
function agent(panel, vm) {
  const t = tokens();
  const small = { h: 24, size: 11 };
  const term = runTerminal(vm.id, panel.doc?.detail?.ticket?.id);
  return v_flex()
    .id("agent-section")
    .gap(6)
    .child(heading("Agent and conductor"))
    .child(
      statusLine(null, {
        tone: vm.agent.tone,
        ring: vm.agent.ring,
        text: vm.agent.text,
        rest: vm.agent.rest,
        colored: true,
      }),
    )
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
  Code: (_panel, vm) => group("Code", code(vm)),
  Links: (_panel, vm) => group("Links", links(vm)),
  Status: (_panel, vm) => group("Status", status(vm)),
  "Agent and conductor": (panel, vm) => group("Agent and conductor", agent(panel, vm)),
};
