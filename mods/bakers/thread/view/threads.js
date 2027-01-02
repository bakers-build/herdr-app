// thread/view/threads (route thread.list): the tab Threads beside the open project: its threads in two
// groups, but for the conversation, which has a tab in the middle. A click on a running one opens its
// terminal in the overlay. Clicked into, the tab takes the keyboard: Up and Down move through headings and
// rows, Enter opens or closes a group or opens a terminal, Left and Right close and open a group, "." opens
// the row's menu, and the project's own keys work too. After a thread's overlay it has the keyboard again.
import { ScrollHandle } from "gpui-base";
import { perform } from "../../core/actions.js";
import { front } from "../../core/front.js";
import { get } from "../../core/registry.js";
import { chosenTab, tabShows } from "../../core/side.js";
import { follow, poll } from "../../core/signal.js";
import { selectedProject } from "../../project/state.js";
import {
  belowCursor,
  relatedLines,
  relatedList,
  relatedPage,
  relatedSeen,
} from "../../ui/components/related.js";
import { Cursor } from "../../ui/cursor.js";
import { Hover } from "../../ui/hover.js";
import { keyboardHolder } from "../../ui/keyboard.js";
import { Places } from "../../ui/places.js";
import { threadGroups } from "../presenter/groups.js";
import { whyNoNew } from "../rules.js";
import { stateOf } from "../store.js";

const THREADS = {
  groups: threadGroups,
  state: stateOf,
  add: (/** @type {string} */ project) => ({
    label: "New thread",
    action: ["thread.new", project],
    reason: whyNoNew(project),
  }),
  retry: ["thread.refresh"],
};

/** What a key does on a line: an action to perform, null for nothing; undefined: it is not the list's key.
 *  @param {string} key @param {import("../../ui/components/related.js").Line | null} line
 *  @returns {any[] | null | undefined} */
function actionOf(key, line) {
  if (key === "enter") {
    if (line?.kind === "group") return line.group.toggle;
    return line?.row.open ?? null;
  }
  if (key === "left" || key === "right")
    return line?.kind === "group" && line.group.open === (key === "left")
      ? line.group.toggle
      : null;
  if (key !== ".") return undefined;
  return line?.kind === "row"
    ? (line.row.tools?.find((tool) => tool.id === "menu")?.action ?? null)
    : null;
}

/** The popup menu's (ui/register.js). */
const MENU_WIDTH = 220;

export default class Threads {
  hover = new Hover();
  /** @type {Cursor<import("../../ui/components/related.js").Line>} */
  cursor = new Cursor();
  places = new Places();
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  /** @type {import("gpui-base").ScrollHandle} init sets it */
  scroll = /** @type {any} */ (null);
  /** @type {string | null} the project whose threads are on screen */
  drawn = null;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    follow(
      cx,
      keyboardHolder("threads", this.handle, () => tabShows("project", "threads")),
    );
    poll(cx, () => {
      const project = front() === "project" ? selectedProject() : null;
      // the view stays while it is not drawn, and hears nothing of the pointer that left
      const drawn = project && chosenTab("project", project)?.id === "threads" ? project : null;
      if (drawn !== this.drawn) this.hover.at = this.cursor.at = null;
      this.drawn = drawn;
      return project ? relatedSeen(THREADS, project) : null;
    });
  }

  /** @param {any} e @param {import("gpui-kit").Context} cx */
  onKey(e, cx) {
    const project = selectedProject();
    if (!project) return;
    const key = e.keystroke;
    const lines = relatedLines(THREADS, project);
    if (key === "down" || key === "up") this.cursor.move(lines, key === "down" ? 1 : -1);
    else {
      const action = actionOf(key, this.cursor.line(lines));
      if (action) void perform(key === "." ? [...action, belowCursor(this, MENU_WIDTH)] : action);
      else if (action === undefined && !get("front.object", "project").keys(project, key, cx))
        return;
    }
    cx.stop_propagation();
    cx.notify();
  }

  render() {
    const project = selectedProject();
    return relatedPage(project ? relatedList(THREADS, project, this) : null, { scrolls: false })
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => this.onKey(e, cx));
  }
}
