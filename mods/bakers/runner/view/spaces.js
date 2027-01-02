// runner/view/spaces (route runner.spaces, a dialog; props.of, props.id): the runners of a project or
// of a ticket, each with its machine and folder and the Herdr space there: Open makes one, Show leads
// to it. Who has rows contributes them as spaces.of, by kind: { title(id), rows(id), empty(id),
// controls, read?(id, first), failed?(id), opening?(id) }; with `controls` a row also starts, stops and
// sets up its runner (view/project.js); read has the object read when what is known of it is old: when
// the modal opens (first), then after every change; failed says why it could not be; opening comes
// before a space is shown or made.
// Nothing here closes a space.
import { closeOverlay, props } from "herdr";
import { perform } from "../../core/actions.js";
import { get } from "../../core/registry.js";
import { finishing, follow, poll } from "../../core/signal.js";
import { muted } from "../../ui/components/text.js";
import { claimLater } from "../../ui/keyboard.js";
import { runnerName } from "../components/runner.js";
import { spaceRow, spacesBody, spacesDialog } from "../components/spaces.js";
import { spaceOf, whyBusy } from "../operations/space.js";
import { runnerStatus } from "../presenter/detail.js";
import { whyUnread } from "../presenter/spaces.js";
import { getRunners } from "../store.js";
import ProjectRunners from "./project.js";

/** @typedef {import("../presenter/spaces.js").SpaceRow} SpaceRow */

export default class Spaces {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  /** @type {any} what spaces.of has of this kind */
  def = null;
  of = "";
  id = "";
  /** Its own id. @type {string | undefined} */
  overlay = undefined;
  closed = false;
  runners = new ProjectRunners();

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const p = props();
    this.of = p?.of;
    this.id = p?.id;
    this.overlay = p?.overlay;
    this.def = get("spaces.of", this.of);
    this.handle = cx.focus_handle();
    this.handle.focus();
    claimLater(cx, () => {
      if (!this.closed) this.handle.focus();
    });
    this.def?.read?.(this.id, true);
    // a Refresh makes what was read old
    follow(cx, () => this.def?.read?.(this.id, false));
    // Herdr tells no change of its spaces and machines, nor of a runner's start or stop to a dialog.
    poll(cx, () => {
      const rows = this.rows();
      if (!rows.length) return this.def?.empty(this.id);
      return [
        whyUnread(),
        ...rows.map((r) => [
          r,
          spaceOf(r)?.id,
          whyBusy(r),
          this.def.controls && runnerStatus(r.runner),
        ]),
      ];
    });
  }

  /** @returns {SpaceRow[]} */
  rows() {
    return this.def?.rows(this.id) ?? [];
  }

  close() {
    this.closed = true;
    closeOverlay(/** @type {string} */ (this.overlay));
  }

  /** Opens or shows the row's space; the modal must not lie over it. Its folder is asked for first,
   *  which outlives the modal. @param {SpaceRow} row @param {any} cx */
  show(row, cx) {
    const { def, id } = this;
    void finishing(cx, () => perform(["space.show", row, () => def.opening?.(id)]));
    this.close();
  }

  /** @param {SpaceRow} r */
  row(r) {
    const runner = this.def.controls ? getRunners().runner(r.runner) : null;
    return spaceRow({
      runner: r.runner,
      label: r.label,
      head: runner ? this.runners.runner(runner) : runnerName(r),
      owner: r.owner,
      machine: r.machine,
      folder: r.folder,
      there: spaceOf(r) !== null,
      reason: r.reason ?? whyBusy(r),
      onShow: (_e, cx) => this.show(r, cx),
    });
  }

  /** @param {SpaceRow[]} rows */
  body(rows) {
    if (!rows.length)
      return muted(this.def ? this.def.empty(this.id) : `bakers: no spaces of ${this.of}`);
    const failed = [getRunners().error ? whyUnread() : null, this.def.failed?.(this.id)];
    return spacesBody({ failed: failed.filter(Boolean), rows: rows.map((r) => this.row(r)) });
  }

  render() {
    this.runners.settle();
    return spacesDialog({
      title: `Spaces: ${this.def?.title(this.id) ?? this.of}`,
      focus: this.handle,
      onKey: (e, cx) => {
        if (e.keystroke !== "escape") return;
        this.close();
        cx.stop_propagation();
      },
      onClose: () => this.close(),
      body: this.body(this.rows()),
    });
  }
}
