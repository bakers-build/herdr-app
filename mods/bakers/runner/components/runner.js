// runner/components/runner: a runner in the modal Spaces: its name and state, and where it can be started,
// stopped and set up, the button, what it says, the question before a stop and its settings.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { button } from "../../ui/components/button.js";
import { dot } from "../../ui/components/dot.js";
import { note } from "../../ui/components/text.js";
import { icons, radius, row, space, tokens } from "../../ui/theme.js";

/** @typedef {(e: any, cx: any) => void} Press */
/** @typedef {{ text: string, ready: boolean, onStop: Press, onKeep: Press }} Question
 *   ready: whether it is known what the stop ends */
/**
 * @typedef {{ uuid: string, label: string, online: boolean, open: boolean, onFold: Press, onButton: Press,
 *   status: { tone: string, text: string, kind: string, label: string, reason: string | null },
 *   lines: { text: string, tone?: string }[], question: Question | null, settings: any[] }} Card
 *   status: its state, and the button's id, label and why it is off; settings: shown while it is open
 */

const SMALL = { h: row.control_sm };

/** The name and the state of a runner without controls. @param {{ label: string, online: boolean }} o */
export const runnerName = ({ label, online }) =>
  h_flex()
    .min_w(0)
    .gap(space.inline_xs)
    .items_center()
    .child(dot(online ? "working" : "muted", !online))
    .child(div().min_w(0).truncate().child(label))
    .child(note(online ? "online" : "offline").flex_none());

/** @param {Card} o */
function head({ uuid, label, online, status, open, onFold, onButton }) {
  const t = tokens();
  return h_flex()
    .min_w(0)
    .gap(space.inline)
    .items_center()
    .child(
      h_flex()
        .id(`runner-${uuid}-name`)
        .flex_1()
        .min_w(0)
        .gap(space.inline_xs)
        .items_center()
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(onFold)
        .child(
          svg(open ? icons.down : icons.right)
            .size(10)
            .flex_none(),
        )
        .child(dot(status.tone, !online))
        .child(div().min_w(0).truncate().child(label))
        .child(note(status.text).flex_none()),
    )
    .child(
      button(`runner-${uuid}-${status.kind}`, status.label, onButton, {
        ...SMALL,
        ...(status.reason ? { disabled: true, reason: status.reason } : {}),
      }),
    );
}

/** @param {string} id @param {Question} o */
const question = (id, { text, ready, onStop, onKeep }) =>
  v_flex()
    .id(id)
    .gap(space.inline)
    .p(space.inline)
    .rounded(radius.sm)
    .border(1)
    .border_color(tokens().blocked)
    .child(div().child(text))
    .child(
      h_flex()
        .gap(space.inline)
        .child(button(`${id}-yes`, "Stop runner", onStop, { ...SMALL, disabled: !ready }))
        .child(button(`${id}-no`, "Keep running", onKeep, SMALL)),
    );

/** @param {Card} o */
export const runnerCard = (o) =>
  v_flex()
    .id(`runner-${o.uuid}`)
    .gap(space.inline_xs)
    .child(head(o))
    .children(o.lines.map(({ text, tone }) => note(text, tone)))
    .children(o.question ? [question(`runner-${o.uuid}-ask`, o.question)] : [])
    .children(
      o.open
        ? [v_flex().pl(space.group).pb(space.inline_xs).gap(space.inline).children(o.settings)]
        : [],
    );
