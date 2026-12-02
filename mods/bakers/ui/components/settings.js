// ui/components/settings: the drawing of a settings page laid out as Herdr's own Settings: UPPERCASE headings,
// a row's title and line on the left and its control on the right, a few choices side by side, a small button.
// Tab moves through the choices top to bottom; Enter or Space picks one. A true/false setting may be a switch.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";

/** One setting of a few choices: `choices` are [value, label, slug]; `notes`: a line for the chosen one;
 *  `action`: the action run with the value once it is saved; `toggle`: a true/false setting drawn as a switch.
 *  @typedef {{ key: string, title: string, choices: [unknown, string, string][], about: string, notes?: Record<string, string>, action?: string, toggle?: boolean }} Setting */
/** A small button: `act(cx)` runs on a click.
 *  @typedef {(id: string, label: string, act: (cx: import("gpui-kit").Context) => unknown) => import("gpui-kit").Element} Small */
/** The controls of one drawing of the page (`controls`), with the page's theme, its settings by key and the
 *  page itself (what it copied), for a part another view draws on the page.
 *  @typedef {ReturnType<typeof controls> & { t: import("../theme.js").Theme, def: (key: string) => Setting, owner: { copied: string | null } }} Kit */

/** @param {{ key?: string } | null | undefined} e */
export const picks = (e) => e?.key === "enter" || e?.key === "space" || e?.key === " ";

/** @param {import("../theme.js").Theme} t @returns {Small} */
export const smallButton = (t) => (id, label, act) =>
  div()
    .id(id)
    .h(24)
    .px(9)
    .flex()
    .items_center()
    .rounded(6)
    .text_size(12)
    .text_color(t.foreground)
    .bg(t.chrome)
    .border(1)
    .border_color(t.border)
    .hover((s) => s.bg(t.hover))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => act(cx))
    .child(label);

/**
 * The controls of one drawing of the page. `value(key)`: a setting's chosen value; `bad`: nothing can be picked;
 * the tab stops count on from `first` (`next()` takes the next one), in the order the controls are made.
 * @param {import("../theme.js").Theme} t
 * @param {{ value: (key: string) => unknown, bad: boolean, first: number }} page
 */
export function controls(t, { value: chosen, bad, first }) {
  let stop = first;
  const next = () => ++stop;
  // The choices: `current` is the chosen value, `pick(value, cx)` acts, `off`: nothing can be picked.
  /** @param {string} key @param {[unknown, string, string][]} choices @param {(v: any, cx: import("gpui-kit").Context) => unknown} pick @param {unknown} [current] @param {boolean} [off] */
  const seg = (key, choices, pick, current = chosen(key), off = bad) =>
    h_flex()
      .flex_none()
      .p(2)
      .gap(2)
      .rounded(8)
      .bg(t.chrome)
      .border(1)
      .border_color(t.border)
      .children(
        choices.map(([value, label, slug]) => {
          const on = current === value;
          return div()
            .id(`set-${key}-${slug}`)
            .h(26)
            .px(12)
            .flex()
            .items_center()
            .rounded(6)
            .text_size(12.5)
            .tab_index(next())
            .bg(on ? t.selected : t.chrome)
            .text_color(on ? t.foreground : off ? t.dim : t.muted)
            .when(on, (el) => el.font_semibold())
            .when(!off, (el) => el.hover((x) => x.bg(on ? t.selected : t.hover)))
            .focus((x) => x.border(1).border_color(t.accent))
            .on_click((_e, cx) => {
              if (!off) pick(value, cx);
            })
            .on_key_down((e, cx) => {
              if (picks(e) && !off) {
                cx.stop_propagation?.();
                pick(value, cx);
              }
            })
            .child(label);
        }),
      );
  // An on/off switch for a true/false setting: the knob at the right and the track filled while on. A click, Enter
  // or Space flips it; `title` names it for a screen reader.
  /** @param {string} key @param {string} title @param {(v: boolean, cx: import("gpui-kit").Context) => unknown} pick @param {boolean} [on] @param {boolean} [off] */
  const toggle = (key, title, pick, on = chosen(key) === true, off = bad) =>
    div()
      .id(`set-${key}-switch`)
      .flex_none()
      .w(36)
      .h(20)
      .px(2)
      .flex()
      .items_center()
      .when(on, (el) => el.justify_end())
      .rounded(10)
      .tab_index(next())
      .role("switch")
      .accessibility_label(`${title}: ${on ? "on" : "off"}`)
      .bg(on ? t.solid : t.chrome)
      .border(1)
      .border_color(on ? t.solid : t.border)
      .focus((x) => x.border_color(on ? t.foreground : t.accent)) // the track is the accent's color while on
      .on_click((_e, cx) => {
        if (!off) pick(!on, cx);
      })
      .on_key_down((e, cx) => {
        if (picks(e) && !off) {
          cx.stop_propagation?.();
          pick(!on, cx);
        }
      })
      .child(
        div()
          .size(14)
          .rounded(7)
          .bg(on ? t.solid_foreground : off ? t.dim : t.muted),
      );
  /** @param {string} text */
  const heading = (text) => div().pt(18).pb(2).text_size(11.5).text_color(t.muted).child(text);
  // `line`: each "\n" starts a new line of its own.
  /** @param {string} title @param {unknown} line */
  const about = (title, line) =>
    v_flex()
      .flex_1()
      .min_w(0)
      .gap(3)
      .child(div().text_size(13.5).text_color(t.foreground).child(title))
      .children(
        String(line ?? "")
          .split("\n")
          .map((l, i) =>
            div()
              .when(i > 0, (el) => el.pt(3))
              .text_size(12)
              .text_color(t.muted)
              .child(l),
          ),
      );
  /** @param {Setting} s @param {(v: any, cx: import("gpui-kit").Context) => unknown} pick */
  const row = (s, pick) =>
    h_flex()
      .id(`set-${s.key}`)
      .w_full()
      .py(14)
      .gap(24)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .child(about(s.title, s.about))
      .child(s.toggle ? toggle(s.key, s.title, pick) : seg(s.key, s.choices, pick));
  /** @param {string} text */
  const note = (text) => div().text_size(12).text_color(t.muted).child(text);
  // A row with a wide control: the title and its line, then the control under them, then `under`.
  /** @param {string} key @param {string} title @param {string} line @param {import("gpui-kit").Element} control @param {import("gpui-kit").Element[]} [under] */
  const stacked = (key, title, line, control, under = []) =>
    v_flex()
      .id(`set-${key}`)
      .w_full()
      .py(14)
      .gap(10)
      .border_b(1)
      .border_color(t.border)
      .child(about(title, line))
      .child(h_flex().w_full().child(control))
      .children(under);
  return { seg, toggle, heading, about, row, note, stacked, small: smallButton(t), next };
}
