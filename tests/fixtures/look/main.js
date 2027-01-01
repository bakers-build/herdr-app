// Fixture for tests/e2e/look.e2e.test.ts: tells what the window looks like, which no command does.
import { div, View } from "gpui-kit";
import { fonts, setShared, settings, theme } from "herdr";

export default class Look extends View {
  /** @param {unknown} _p @param {import("gpui-kit").AsyncContext} cx */
  init(_p, cx) {
    let told = "";
    const tell = () => {
      const look = {
        fonts: fonts(),
        background: theme().background,
        theme: settings().theme,
        dark: settings().dark,
      };
      const text = JSON.stringify(look);
      if (text === told) return;
      told = text;
      setShared("look", look);
    };
    tell();
    cx.timer.every(200, tell);
  }

  render() {
    return div().child("look");
  }
}
