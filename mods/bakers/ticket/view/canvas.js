// ticket/view/canvas: the Ticket panel's canvas zones (view/context.js draws them in the order of
// ticket/placement.js): Description, Acceptance criteria, Runs (the trail), Documents (one tab
// per present kind, D moves to the next), then the panel's own Summary, Comments and Activity.
// Each zone is `zone-<slug>`; a zone with nothing to show (Documents without documents) is null.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { slug } from "../placement.js";
import { tokens } from "../../ui/theme.js";
import { button } from "../../ui/components/button.js";
import { chip } from "../../ui/components/chip.js";
import { chevron, chevronRight } from "../../ui/components/icon.js";
import { openForm } from "../../ui/form/dialog.js";
import { markdown } from "../../ui/components/markdown.js";
import { heading } from "../../ui/components/text.js";

/** @typedef {(panel: any, vm: any, page: any) => any} Renderer */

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
    .gap(8)
    .items_center()
    .child(div().flex_1().child(heading(s.title)));
  return v_flex()
    .id(`section-${s.key}`)
    .gap(6)
    .child(
      s.editable
        ? head.child(
            button(
              `edit-${s.key}`,
              "Edit...",
              s.reason
                ? null
                : () => openForm("section", { ticket: vm.id, section: s.key }, { width: 640 }),
              s.reason
                ? { h: 20, px: 6, size: 11, disabled: true, reason: s.reason }
                : { h: 20, px: 6, size: 11 },
            ).rounded(4),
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

/** A run of the trail: state, agent, age. @param {any} r */
function runRow(r) {
  const t = tokens();
  return h_flex()
    .gap(8)
    .child(div().w(70).child(r.state))
    .child(div().flex_1().text_color(t.muted).child(r.agent))
    .child(div().text_color(t.muted).child(r.age));
}

/** The run trail: "+N earlier" (a click lists them all), then the newest two runs. @param {any} panel @param {any} vm */
function runs(panel, vm) {
  const t = tokens();
  const trail = vm.runs;
  const shown = panel.runsOpen ? trail.all : trail.steps;
  return v_flex()
    .id("runs")
    .gap(6)
    .child(heading("Runs"))
    .when(Boolean(trail.empty), (el) => el.child(div().text_color(t.muted).child(trail.empty)))
    .when(trail.earlier > 0, (el) =>
      el.child(
        h_flex()
          .id("runs-earlier")
          .gap(6)
          .items_center()
          .text_color(t.muted)
          .cursor_pointer()
          .on_click((_e, cx) => {
            panel.runsOpen = !panel.runsOpen;
            cx.notify();
          })
          .child(panel.runsOpen ? chevron(12) : chevronRight(12))
          .child(panel.runsOpen ? "Newest two only" : `+${trail.earlier} earlier`),
      ),
    )
    .children(shown.map(runRow));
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
    .gap(8)
    .child(heading("Documents"))
    .child(
      h_flex()
        .id("doc-tabs")
        .gap(12)
        .border_b(1)
        .border_color(t.border)
        .children(
          vm.documents.map((/** @type {any} */ d) =>
            div()
              .id(`doc-tab-${d.type}`)
              .pb(4)
              .cursor_pointer()
              .when(d.type === active, (el) =>
                el.border_b_2().border_color(t.accent).text_color(t.foreground),
              )
              .when(d.type !== active, (el) => el.text_color(t.muted))
              .on_click((_e, cx) => {
                doc.docKind = d.type;
                cx.notify();
              })
              .child(d.label),
          ),
        ),
    )
    .child(
      h_flex()
        .gap(6)
        .text_size(11)
        .text_color(t.muted)
        .children(c.meta.map((/** @type {string} */ m) => div().child(m))),
    )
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
    .child(div().text_size(11).text_color(t.muted).child("D shows the next document."));
}

/** @param {any} vm */
function activity(vm) {
  const t = tokens();
  return v_flex()
    .id("activity")
    .gap(6)
    .child(
      h_flex()
        .gap(6)
        .items_center()
        .child(heading("Activity"))
        .when(vm.activity.api, (el) => el.child(chip())),
    )
    .children(
      vm.activity.items.map((/** @type {any} */ a) =>
        h_flex()
          .gap(8)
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
  Runs: (panel, vm) => zone("Runs", runs(panel, vm)),
  Documents: (panel, vm) => {
    const content = vm.documents.length ? documents(panel, vm) : null;
    return content ? zone("Documents", content) : null;
  },
  Summary: (panel, vm) => zone("Summary", section(panel, vm, "summary")),
  Comments: (panel, _vm, page) => zone("Comments", panel.doc.comments(page)),
  Activity: (_panel, vm) => zone("Activity", activity(vm)),
};
