// ticket/view/canvas: the ticket's canvas zones in the middle (view/context.js draws them in the order of
// ticket/placement.js): Description, Acceptance criteria, Documents (one tab per present kind, D
// moves to the next), then the mod's own Summary and Activity.
// Each zone is `zone-<slug>`; a zone with nothing to show (Documents without documents) is null.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { slug } from "../placement.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";
import { button } from "../../ui/components/button.js";
import { chip } from "../../ui/components/chip.js";
import { openForm } from "../../ui/form/dialog.js";
import { markdown } from "../../ui/components/markdown.js";
import { failureView } from "../../ui/components/state.js";
import { heading } from "../../ui/components/text.js";

/** @typedef {(panel: any, vm: any) => any} Renderer */

/** A zone of the canvas, `zone-<slug>`. @param {string} item @param {any} content */
const zone = (item, content) =>
  v_flex()
    .id(`zone-${slug(item)}`)
    .child(content);

/**
 * One Markdown section: heading, Edit... (a popup) when it is editable, and its text; a long one
 * shows its start and More, which shows all (Less folds it again; the document keeps which).
 * @param {any} panel @param {any} vm @param {string} key
 */
function section(panel, vm, key) {
  const t = tokens();
  const s = vm.sections.find((/** @type {any} */ x) => x.key === key);
  /** @type {Set<string>} */
  const open = panel.doc?.sectionsOpen ?? new Set();
  const whole = !s.short || open.has(s.key);
  const head = h_flex()
    .gap(space.inline)
    .items_center()
    .child(div().flex_1().child(heading(s.title)));
  return v_flex()
    .id(`section-${s.key}`)
    .gap(space.inline_xs)
    .child(
      s.editable
        ? head.child(
            button(
              `edit-${s.key}`,
              "Edit...",
              s.reason
                ? null
                : () => openForm("section", { ticket: vm.id, section: s.key }, { width: 640 }),
              s.reason ? { h: row.tag, disabled: true, reason: s.reason } : { h: row.tag },
            ).rounded(radius.xs),
          )
        : head,
    )
    .child(
      s.empty
        ? div().text_color(t.muted).child(s.empty)
        : markdown(`section-md-${s.key}`, whole ? s.body : s.short),
    )
    .when(Boolean(s.short), (el) =>
      el.child(
        div()
          .id(`more-${s.key}`)
          .text_color(t.accent)
          .cursor_pointer()
          .on_click((_e, cx) => {
            if (open.has(s.key)) open.delete(s.key);
            else open.add(s.key);
            cx.notify();
          })
          .child(open.has(s.key) ? "Less" : "More"),
      ),
    );
}

/** The document tabs and the active document's newest comment. @param {any} panel @param {any} vm */
function documents(panel, vm) {
  const t = tokens();
  const doc = panel.doc;
  const active = doc.docTab(vm.documents);
  const current = vm.documents.find((/** @type {any} */ d) => d.type === active);
  if (!current) return null;
  const c = current.comment;
  return v_flex()
    .id("documents")
    .gap(space.inline)
    .child(heading("Documents"))
    .child(
      h_flex()
        .id("doc-tabs")
        .gap(space.stack)
        .border_b(1)
        .border_color(t.border)
        .children(
          vm.documents.map((/** @type {any} */ d) =>
            div()
              .id(`doc-tab-${d.type}`)
              .pb(space.inline_xs)
              .cursor_pointer()
              .when(d.type === active, (el) =>
                el.border_b_2().border_color(t.accent).text_color(t.foreground),
              )
              .when(d.type !== active, (el) => el.text_color(t.muted))
              .on_click((_e, cx) => {
                doc.chooseDoc(d.type);
                cx.notify();
              })
              .child(d.label),
          ),
        ),
    )
    .child(
      h_flex()
        .gap(space.inline)
        .map(type.meta)
        .text_color(t.muted)
        .children(c.meta.map((/** @type {string} */ m) => div().child(m))),
    )
    .when(Boolean(doc.bodyFailure), (el) => el.child(failureView(doc.bodyFailure, null)))
    .child(
      v_flex()
        .id("doc-body")
        .child(
          c.loaded
            ? markdown(`doc-md-${current.type}`, c.body)
            : div()
                .id("doc-read")
                .text_color(t.muted)
                .cursor_pointer()
                .on_click((_e, cx) => doc.readBody(c.key, cx))
                .child("Click to read"),
        ),
    )
    .child(div().map(type.meta).text_color(t.muted).child("D shows the next document."));
}

/** @param {any} vm */
function activity(vm) {
  const t = tokens();
  return v_flex()
    .id("activity")
    .gap(space.inline_xs)
    .child(
      h_flex()
        .gap(space.inline)
        .items_center()
        .child(heading("Activity"))
        .when(vm.activity.api, (el) => el.child(chip())),
    )
    .children(
      vm.activity.items.map((/** @type {any} */ a) =>
        h_flex()
          .gap(space.inline)
          .child(div().flex_1().child(a.text))
          .child(div().text_color(t.muted).child(a.age)),
      ),
    );
}

/** @type {Record<string, Renderer>} */
export const CANVAS = {
  Description: (panel, vm) => zone("Description", section(panel, vm, "description")),
  "Acceptance criteria": (panel, vm) =>
    zone("Acceptance criteria", section(panel, vm, "acceptance")),
  Documents: (panel, vm) => {
    const content = vm.documents.length ? documents(panel, vm) : null;
    return content ? zone("Documents", content) : null;
  },
  Summary: (panel, vm) => zone("Summary", section(panel, vm, "summary")),
  Activity: (_panel, vm) => zone("Activity", activity(vm)),
};
