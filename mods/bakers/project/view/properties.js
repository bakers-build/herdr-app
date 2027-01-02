// project/view/properties (route project.properties): the tab Properties beside the open project: its
// repository, default branch and environments, which the middle has read (project/detail.js). Each part
// fails on its own; R reads all of it again.
import { classify } from "../../core/errors.js";
import { get } from "../../core/registry.js";
import { tabShows } from "../../core/side.js";
import { follow } from "../../core/signal.js";
import { panel, scrolled } from "../../ui/components/panel.js";
import { part, property } from "../../ui/components/property.js";
import { failureView, loading } from "../../ui/components/state.js";
import { plainMono } from "../../ui/components/text.js";
import { keyboardHolder } from "../../ui/keyboard.js";
import { canOpen, openUrl } from "../../ui/open-url.js";
import { environments } from "../components/environments.js";
import { getDetails } from "../detail.js";
import { environmentLine, LOADING, missing, NO_ENVIRONMENT } from "../presenter/detail.js";
import { selectedProject } from "../state.js";
import { projectFailure, retry } from "./fact.js";

/** The environments; an address opens when it can.
 *  @param {import("../detail.js").Part} part @param {string} uuid */
function environmentList(part, uuid) {
  const failure = classify(part.error);
  const its = /** @type {import("../model.js").Environment[]} */ (part.data ?? []);
  return environments({
    rows: its.map((e) => {
      const url = e.url ?? "";
      return {
        uuid: e.uuid,
        line: environmentLine(e),
        url,
        open: canOpen(url) ? () => openUrl(url) : null,
      };
    }),
    none: part.data ? NO_ENVIRONMENT : LOADING,
    failure: failure && failureView(failure, retry(uuid)),
  });
}

/** @param {import("../detail.js").Part} part */
function repository({ data }) {
  const none = missing(data, "repository");
  const row = (
    /** @type {string} */ id,
    /** @type {string} */ label,
    /** @type {string} */ field,
  ) => property(id, label, [none ?? plainMono(data.repository[field])], { muted: Boolean(none) });
  return [row("repository", "Repository", "url"), row("branch", "Default branch", "branch")];
}

export default class ProjectProperties {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    const shown = () => tabShows("project", "project-properties");
    follow(cx, keyboardHolder("project-properties", this.handle, shown));
  }

  /** @param {string} uuid */
  parts(uuid) {
    const { project, environments: its } = getDetails().get(uuid);
    const failure = projectFailure(project, uuid);
    const rows = [
      ...(failure ? [failure] : []),
      ...(failure && !project.data ? [] : repository(project)),
      part("Environments"),
      environmentList(its, uuid),
    ];
    return [scrolled("project-properties", rows, "list")];
  }

  render() {
    const uuid = selectedProject();
    return panel("project-properties", {
      focus: this.handle,
      onKey: (e, cx) => {
        if (!uuid || !get("front.object", "project").keys(uuid, e.keystroke, cx)) return;
        cx.stop_propagation();
      },
      children: uuid ? this.parts(uuid) : [loading("No project selected")],
    });
  }
}
