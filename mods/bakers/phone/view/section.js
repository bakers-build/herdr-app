// phone/view/section: the Bakery settings' Phone page section (route phone.section): its title and Off/On, then
// the state line, the four steps of SET UP and the OPTIONS (the login and Read-only). It asks the helper when the
// dialog opens (unless just asked) and every PHONE_TICK_MS. The settings dialog draws it with its controls.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState } from "gpui-base";
import { flockIcon } from "../../ui/theme.js";
import {
  PHONE_TICK_MS,
  appRel,
  phone,
  phoneBlocked,
  phoneChoose,
  phoneOn,
  phoneTick,
  phoneUser,
  pollPhone,
  setPhoneOption,
} from "../state.js";

const PHONE = { title: "Phone page", about: "Read your agents on your phone, through Tailscale." };
const GUIDE = "https://github.com/minchenlee/flockbook/blob/main/xplat/flockbook-modfeed/SERVE.md";

/** @typedef {import("../state.js").PhoneLine} PhoneLine */
/** @typedef {import("../state.js").PhoneState} PhoneState */
/** What the settings screen gives the body: its Off/On control, its small button, its heading.
 *  @typedef {{
 *    seg: (key: string, choices: [unknown, string, string][], pick: (v: any, cx: import("gpui-kit").Context) => unknown) => import("gpui-kit").Element,
 *    small: (id: string, label: string, act: (cx: import("gpui-kit").Context) => unknown) => import("gpui-kit").Element,
 *    heading: (text: string) => import("gpui-kit").Element,
 *  }} Controls */
/** The screen that shows the body: what it copied, and the login field it keeps.
 *  @typedef {{ copied: string | null, loginInput: () => import("gpui-kit").Element }} PhoneOwner */

// What the status line says, and whether it is a problem.
/** @param {PhoneState | null} p @returns {[string, boolean]} */
function stateText(p) {
  const l = p?.line,
    s = l?.service;
  if (p?.error) return [p.error, true];
  if (!l) return ["Asking the helper…", false];
  if (!s) return ["The helper did not say.", true];
  if (s.state === "running") return ["Running", false];
  if (s.state === "stopped") return [s.message ? `Not running. ${s.message}` : "Not running", true];
  if (s.state === "error") return [s.message ?? "It stopped with an error.", true];
  if (s.state === "by-hand")
    return [s.message ?? "Set up by hand (see SERVE.md); Bakery settings leave it alone.", false];
  return ["Off", false];
}

const GET_TAILSCALE = "https://tailscale.com/download";

// The section's body, under its title and Off/On: the state line when there is something to say, then SET UP
// (four steps, each done, the one to do now, or later and dim) and OPTIONS (the login and Read-only).
// `seg(key, choices, pick)`: the screen's two-choice control; `small(id, label, act)`: its small button;
// `heading(text)`: its UPPERCASE heading; `owner.loginInput()`: the login field the screen keeps.
/** @param {import("../../ui/theme.js").Theme} t @param {PhoneOwner} owner @param {Controls} controls */
export function phoneBody(t, owner, { seg, small, heading }) {
  const p = phone(),
    l = p?.line;
  const ts = l?.tailscale ?? null;
  const on = phoneOn();
  const running = l?.service?.state === "running";
  const user = l?.user ?? ts?.login ?? "";
  const [said, bad] = stateText(p);
  /** @param {string} id @param {string} text */
  const mono = (id, text) =>
    div().id(id).text_size(11.5).font_family("Menlo").text_color(t.foreground).child(text);
  /** @param {string} id @param {string} text @param {string} [label] */
  const copy = (id, text, label = "Copy") =>
    small(id, owner.copied === text ? "Copied" : label, (cx) => {
      cx.write_to_clipboard?.(text);
      owner.copied = text;
      cx.notify?.();
    });
  /** @param {string} text */
  const note = (text) => div().text_size(12).text_color(t.muted).child(text);
  /** @param {string} text */
  const line = (text) => div().text_size(12.5).text_color(t.foreground).child(text);
  /** @param {string} id @param {string} text @param {string} [label] */
  const withCopy = (id, text, label) =>
    h_flex()
      .gap(6)
      .items_center()
      .flex_wrap()
      .child(mono(id, text))
      .child(copy(`${id}-copy`, text, label));

  const body = v_flex().w_full().gap(10).pl(2);
  // The state, with a red dot for a problem. Off says nothing here: the switch and step 2 say it.
  if (said !== "Off" || bad) {
    body.child(
      h_flex()
        .id("phone-state")
        .gap(8)
        .items_center()
        .text_size(12.5)
        .child(
          div()
            .size(7)
            .rounded(4)
            .flex_none()
            .bg(said === "Running" ? t.done : bad ? t.blocked : t.dim),
        )
        .child(
          div()
            .text_color(bad ? t.foreground : t.muted)
            .child(said),
        ),
    );
  }

  // One step: a round mark (a check when done, its number otherwise), the title, and what it says.
  /** @param {number} n @param {string} title @param {string} state @param {(import("gpui-kit").Element | null)[]} lines */
  const step = (n, title, state, ...lines) => {
    const mark = div()
      .id(`phone-step-${n}-${state}`)
      .size(20)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(10)
      .border(1)
      .text_size(11)
      .font_semibold()
      .border_color(state === "done" ? t.done : state === "now" ? t.accent : t.border)
      .text_color(state === "done" ? t.done : state === "now" ? t.accent : t.dim)
      .child(state === "done" ? svg(flockIcon("check")).size(11) : String(n));
    return h_flex()
      .id(`phone-step-${n}`)
      .w_full()
      .gap(12)
      .items_start()
      .child(mark)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(6)
          .pt(1)
          .child(
            div()
              .text_size(13)
              .text_color(state === "later" ? t.dim : t.foreground)
              .child(title),
          )
          .when(state !== "later", (el) =>
            el.children(/** @type {import("gpui-kit").Element[]} */ (lines.filter(Boolean))),
          ),
      );
  };
  const s1 = ts ? "done" : "now";
  const s2 = !ts ? "later" : running ? "done" : "now";
  const set = Boolean(l?.serve?.set);
  const s3 = s2 !== "done" ? "later" : set ? "done" : "now";
  const s4 = s3 === "done" ? "now" : "later";

  const steps = v_flex().w_full().gap(14);
  steps.child(
    step(
      1,
      "Tailscale on this computer",
      s1,
      ts ? note(`Signed in as ${ts.login}.`) : null,
      ts ? null : line(l?.tailscale_error ?? "Tailscale is not available."),
      ts
        ? null
        : note(
            "The phone page is reached only through Tailscale. Install it, sign in, and this step is done by itself.",
          ),
      ts
        ? null
        : h_flex()
            .gap(6)
            .child(
              small("phone-get-tailscale", "Get Tailscale", (cx) => cx.open_url?.(GET_TAILSCALE)),
            ),
      ts ? null : note("The setup guide:"),
      ts ? null : withCopy("phone-guide", GUIDE, "Copy link"),
    ),
  );
  const by = l?.service?.state === "by-hand";
  steps.child(
    step(
      2,
      "Phone page on",
      s2,
      running
        ? note("It runs in the background, also after Herdr quits, and starts again at login.")
        : null,
      by ? note(said) : null,
      !running && !by && !on
        ? note(
            "Turn it on with the switch above. It runs in the background, also after Herdr quits.",
          )
        : null,
      !running && on ? note("Not running. To try again, turn it Off, then On.") : null,
      on && l?.service?.kind === "systemd"
        ? note("Linux: it stops when you log out, unless lingering is on (loginctl enable-linger).")
        : null,
    ),
  );
  const command = l?.serve?.command ?? "tailscale serve --bg 8787";
  steps.child(
    step(
      3,
      "Tailscale Serve set",
      s3,
      s3 === "now" ? line("Run this once in a terminal on this computer:") : null,
      s3 === "now"
        ? h_flex()
            .id("phone-serve-step")
            .gap(6)
            .items_center()
            .child(mono("phone-serve-command", command))
            .child(copy("phone-serve-copy", command))
        : null,
      s3 === "now" && l?.serve?.reason
        ? div().id("phone-serve-reason").text_size(12).text_color(t.muted).child(l.serve.reason)
        : null,
      s3 === "now"
        ? note(
            "Tailscale Serve puts the phone page on your tailnet with HTTPS (not tailscale funnel). Bakery never changes your Tailscale settings. This step is done by itself once Serve is set.",
          )
        : null,
    ),
  );
  steps.child(
    step(
      4,
      "Open it on your phone",
      s4,
      line(
        `On your phone: install Tailscale and sign in as ${user}. Then scan this code or open the address.`,
      ),
      set
        ? h_flex()
            .w_full()
            .gap(16)
            .items_center()
            .when(Boolean(appRel(/** @type {PhoneLine} */ (l).qr)), (el) =>
              el.child(
                div()
                  .id("phone-qr")
                  .size(156)
                  .p(8)
                  .rounded(8)
                  .bg("#ffffff")
                  .child(
                    svg(/** @type {string} */ (appRel(/** @type {PhoneLine} */ (l).qr)))
                      .size(140)
                      .text_color("#000000"),
                  ),
              ),
            )
            .child(withCopy("phone-url", /** @type {PhoneLine} */ (l).serve.url))
        : null,
      note(
        `Can't open it? Turn Tailscale on in the phone, and check that it is signed in as ${user}.`,
      ),
    ),
  );
  body.child(heading("SET UP")).child(steps);
  if (!ts) return body;

  // OPTIONS: rows as the settings' own, the title and its line on the left, the control on the right. The
  // login field sits in a frame as Herdr's own (`background`, a `border` line), its text as the line's.
  body.child(heading("OPTIONS"));
  body.child(
    h_flex()
      .id("phone-login-row")
      .w_full()
      .gap(12)
      .items_center()
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(div().text_size(12.5).text_color(t.foreground).child("Tailscale login"))
          .child(note(`Only this account may open the page. Now: ${user}.`)),
      )
      .child(
        h_flex()
          .id("phone-login")
          .w(260)
          .h(30)
          .flex_none()
          .px(10)
          .items_center()
          .rounded(6)
          .bg(t.background)
          .border(1)
          .border_color(t.border)
          .text_size(12)
          .child(owner.loginInput()),
      ),
  );
  body.child(
    h_flex()
      .w_full()
      .gap(12)
      .items_center()
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(div().text_size(12.5).text_color(t.foreground).child("Read-only"))
          .child(note("The page only shows; Approve, Answer and Send are refused.")),
      )
      .child(
        seg(
          "phone_read_only",
          [
            [false, "Off", "off"],
            [true, "On", "on"],
          ],
          (v, cx) =>
            cx.spawn(async (cx) => {
              await setPhoneOption("phone_read_only", v);
              cx.notify();
            }),
        ),
      ),
  );
  return body;
}

export class PhoneSection {
  /** @param {unknown} _props @param {import("gpui-kit").Context} cx */
  init(_props, cx) {
    // The Phone page's login: saved on Enter or when the field loses the keys.
    /** @type {InputState} */
    this.login = InputState.new({ placeholder: "Default: this machine's Tailscale login" });
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const save = (_e, cx) => {
      const v = this.login.value().trim();
      if (v === phoneUser()) return;
      cx.spawn(async (cx) => {
        await setPhoneOption("phone_user", v);
        cx.notify();
      });
    };
    this.login.on("submit", save);
    this.login.on("blur", save);
    cx?.spawn?.(async (cx) => {
      await pollPhone(false);
      cx.notify();
    });
    // Every 10 s; every 3 s while On waits for Serve (state.js).
    cx?.timer?.every(PHONE_TICK_MS, (cx) =>
      cx.spawn(async (cx) => {
        await phoneTick();
        cx.notify();
      }),
    );
  }

  // The dialog read the file: the field shows the saved login.
  loaded() {
    this.login.set_value(phoneUser());
  }

  loginInput() {
    return Input.new(this.login).w_full();
  }

  // The heading, the title with Off/On, and the body. Only the settings dialog draws it, with its controls; alone
  // it draws nothing.
  /** @param {import("gpui-kit").Context} _cx @param {import("../../ui/components/settings.js").Kit} [kit] */
  render(_cx, kit) {
    if (!kit) return [];
    const { t, heading, about, seg, owner } = kit;
    // What was copied is the dialog's, so one Copied shows at a time (its update line has one too).
    /** @type {PhoneOwner} */
    const screen = {
      get copied() {
        return owner.copied;
      },
      set copied(v) {
        owner.copied = v;
      },
      loginInput: () => this.loginInput(),
    };
    return [
      heading("PHONE PAGE"),
      v_flex()
        .id("set-phone")
        .w_full()
        .py(14)
        .gap(12)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .w_full()
            .gap(24)
            .items_center()
            .child(about(PHONE.title, PHONE.about))
            .child(
              seg(
                "phone",
                [
                  [false, "Off", "off"],
                  [true, "On", "on"],
                ],
                (v, cx) => phoneChoose(v, cx),
                phoneOn(),
                phoneBlocked(),
              ),
            ),
        )
        .child(phoneBody(t, screen, kit)),
    ];
  }
}
