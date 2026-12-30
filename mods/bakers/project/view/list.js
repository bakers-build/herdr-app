// project/view/list (route project.list): the Projects tab, built and used like the Tickets list.
// Every readable project under its workspace, with the numbers other modules count for it
// (project.count). The selection is shared (bakers.project), so the panel's project follows it.
// Keys: Up and Down select, Enter, cmd-Enter or a double click show the project in the panel, / the
// search, Esc clears it, R reads the projects and the numbers again. The projects are also read when
// the tab opens and every minute while it is open, as the tickets are; the known rows stay meanwhile.
import { div } from "gpui-kit";
import { h_flex, Input, InputState, ScrollHandle, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { all } from "../../core/registry.js";
import { follow } from "../../core/signal.js";
import { failureView } from "../../ui/components/state.js";
import { mono } from "../../ui/components/text.js";
import { tokens, UI_FONT } from "../../ui/theme.js";
import { countTexts, KEY_HINT, listItems } from "../presenter/list.js";
import {
  listState,
  openProject,
  projectChoices,
  reloadChoices,
  selectedProject,
  selectProject,
  workspaceGroups,
} from "../state.js";

/** @typedef {import("../presenter/list.js").Row} Row */
/** @typedef {import("../presenter/list.js").Heading} Heading */

const CHECK_MS = 300;
/** How often an open tab lists the projects again, as often as the window reads the tickets. */
const RELOAD_MS = 60000;

export default class ProjectList {
  /** @type {import("gpui-kit").FocusHandle} init sets it before the first render */
  handle = /** @type {any} */ (null);
  /** @type {import("gpui-base").ScrollHandle} init makes it */
  scroll = /** @type {any} */ (null);
  filter = InputState.new({ placeholder: "Search, / focuses" });
  filterFocused = false;
  /** @type {string | null} what the last check saw, to redraw only on a change */
  seen = null;
  /** @type {string | null} the selection, search and place last scrolled to: a wheel scroll is left alone */
  followed = null;
  /** The selection last moved up: onto a group's first row, its heading is shown too. */
  up = false;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.filter.on("change", (_e, cx) => cx.notify());
    this.filter.on("focus", (_e, cx) => {
      this.filterFocused = true;
      cx?.notify?.();
    });
    this.filter.on("blur", (_e, cx) => {
      this.filterFocused = false;
      cx?.notify?.();
    });
    this.read(cx);
    cx.timer.every(RELOAD_MS, (cx) => this.read(cx));
    cx.timer.every(CHECK_MS, (cx) => this.check(cx));
    follow(cx); // the numbers and rows of other modules, as soon as they change
  }

  /** Lists the projects anew: one added or renamed since shows. @param {any} cx */
  read(cx) {
    cx.spawn(async (/** @type {any} */ cx) => {
      await reloadChoices().catch(() => null); // listState() names the failure
      cx.notify();
    });
  }

  /** Redraws when the projects, their numbers or a failure changed, a deadline that passed
   *  included. @param {import("gpui-kit").Context} cx */
  check(cx) {
    const seen = JSON.stringify([this.items(), this.failures(), listState().loaded]);
    if (seen === this.seen) return;
    this.seen = seen;
    cx.notify();
  }

  /** @returns {(Heading | Row)[]} */
  items() {
    return listItems(workspaceGroups(), this.filter.value(), countTexts);
  }

  /** The projects shown. @returns {string[]} */
  shown() {
    return this.items().flatMap((i) => ("project" in i ? [i.project.uuid] : []));
  }

  /** Why the projects or a number could not be read, each reason once.
   *  @returns {import("../../core/errors.js").Failure[]} */
  failures() {
    const errors = [listState().error, ...all("project.count").map((c) => c.state().error)];
    /** @type {Map<string, import("../../core/errors.js").Failure>} */
    const by = new Map();
    for (const e of errors) {
      const f = classify(e);
      if (f && !by.has(f.message)) by.set(f.message, f);
    }
    return [...by.values()];
  }

  /** The first press on a selection the search hides selects the first row shown.
   *  @param {number} delta */
  move(delta) {
    const shown = this.shown();
    if (!shown.length) return;
    const i = shown.indexOf(selectedProject() ?? "");
    const next = i < 0 ? 0 : Math.min(shown.length - 1, Math.max(0, i + delta));
    this.up = delta < 0;
    selectProject(shown[next]);
  }

  /** Shows the selected project in the panel; one the search hides gives way to the first row. */
  open() {
    const shown = this.shown();
    const selected = selectedProject();
    const uuid = selected && shown.includes(selected) ? selected : shown[0];
    if (uuid) openProject(uuid);
  }

  /** Reads the projects and the numbers again. @param {import("gpui-kit").Context} cx */
  refresh(cx) {
    this.read(cx);
    const retries = all("project.count").flatMap((c) => (c.retry ? [JSON.stringify(c.retry)] : []));
    for (const retry of new Set(retries)) void perform(JSON.parse(retry));
  }

  /** @param {any} e @param {any} cx */
  onKey(e, cx) {
    const k = e.keystroke;
    if (k === "down" || k === "up") this.move(k === "down" ? 1 : -1);
    else if (k === "enter" || k === "cmd-enter") this.open();
    else if (k === "escape" && (this.filterFocused || this.filter.value())) {
      this.filter.set_value("");
      this.filterFocused = false;
      this.handle.focus();
    } else if (this.filterFocused) return;
    else if (k === "/") this.filter.focus();
    else if (k === "r") this.refresh(cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** Scrolls the selected row into view when the selection, the search or the row's place changed.
   *  @param {(Heading | Row)[]} items @param {string | null} selected */
  follow(items, selected) {
    const i = items.findIndex((x) => "project" in x && x.project.uuid === selected);
    const key = JSON.stringify([selected, this.filter.value(), i]);
    if (key === this.followed) return;
    this.followed = key;
    if (i >= 0) this.scroll.scroll_to_item(this.up && "heading" in items[i - 1] ? i - 1 : i);
    this.up = false;
  }

  header() {
    const t = tokens();
    return h_flex()
      .id("project-header")
      .px(12)
      .py(10)
      .border_b(1)
      .border_color(t.border)
      .child(
        h_flex()
          .id("project-filter")
          .w(220)
          .h(28)
          .px(8)
          .items_center()
          .rounded(6)
          .border(1)
          .border_color(this.filterFocused ? t.accent : t.border)
          .bg(t.surface)
          .text_color(t.foreground)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Input.new(this.filter).w_full()),
      );
  }

  /** @param {Row} vm @param {boolean} selected */
  row(vm, selected) {
    const t = tokens();
    const { uuid, name, key } = vm.project;
    const muted = (/** @type {string} */ text) =>
      div().flex_none().text_size(12).text_color(t.muted).child(text);
    return v_flex()
      .id(`project-row-${uuid}`)
      .flex_none() // a child of the scrolling flex would shrink instead
      .gap(4)
      .px(12)
      .py(8)
      .rounded(6)
      .border(2)
      .border_color(selected ? t.accent : t.border)
      .when(selected, (el) => el.bg(t.selected))
      .selected(selected)
      .cursor_pointer()
      .hover((s) => (selected ? s : s.bg(t.hover)))
      .on_click((e, cx) => {
        if (e.click_count === 2) openProject(uuid);
        else selectProject(uuid);
        cx.notify();
      })
      .child(
        h_flex()
          .min_w(0)
          .gap(8)
          .items_center()
          .child(div().min_w(0).truncate().font_semibold().child(name))
          .child(mono(key, 11).flex_none().text_color(t.muted)),
      )
      .child(
        h_flex()
          .min_w(0)
          .gap(12)
          .items_center()
          .child(div().min_w(0).truncate().text_size(12).text_color(t.muted).child(vm.workspace))
          .children(vm.counts.map(muted)),
      );
  }

  /** Why no row shows; null while a failure says it. @param {boolean} failed */
  empty(failed) {
    if (projectChoices().length) return `Nothing matches "${this.filter.value().trim()}".`;
    if (failed) return null;
    return listState().loaded ? "No readable projects" : "Loading projects…";
  }

  render() {
    const t = tokens();
    const items = this.items();
    const { error } = listState();
    if (!selectedProject()) {
      const first = this.shown()[0];
      if (first) selectProject(first);
    }
    const selected = selectedProject();
    this.follow(items, selected);
    const empty = items.length ? null : this.empty(Boolean(error));
    return v_flex()
      .id("projects")
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .font_family(UI_FONT)
      .text_size(13)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .child(this.header())
      .children(
        this.failures().map((f, i) =>
          div()
            .id(`project-failure-${i}`)
            .flex_none()
            .child(failureView(f, (_e, cx) => this.refresh(cx))),
        ),
      )
      .child(
        // Headings and rows are its direct children: scroll_to_item counts them.
        v_flex()
          .id("project-rows")
          .flex_1()
          .min_h(0)
          .gap(8)
          .p(12)
          .overflow_y_scrollbar()
          .track_scroll(this.scroll)
          .children(
            items.map((i) =>
              "project" in i
                ? this.row(i, i.project.uuid === selected)
                : div()
                    .id(`project-ws-${i.key}`)
                    .flex_none()
                    .text_size(11)
                    .font_semibold()
                    .text_color(t.muted)
                    .child(i.heading),
            ),
          )
          .when(empty !== null, (el) =>
            el.child(
              div()
                .text_size(12)
                .text_color(t.muted)
                .child(empty ?? ""),
            ),
          )
          .child(div().flex_none().text_size(11).text_color(t.muted).child(KEY_HINT)),
      );
  }

  close() {
    this.scroll?.release();
  }
}
