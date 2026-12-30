// bakers-try: the bar that tells a test window from the everyday Herdr. `bun run try` installs it
// from the checkout that runs it, so branches older than the command are labelled, too.
import { h_flex } from "gpui-base";
import { div, View } from "gpui-kit";
import { props, setWindowTitle } from "herdr";

/** Dark enough for white text, and in no Herdr theme's chrome. */
const AMBER = "#b45309";

export default class Label extends View {
  branch = "";
  commit = "";

  init() {
    // Herdr also starts a mod outside a layout, to look at it: then there are no props.
    const { branch = "", commit = "" } = props() ?? {};
    this.branch = String(branch);
    this.commit = String(commit);
    if (this.branch) setWindowTitle(`Herdr try: ${this.branch} @ ${this.commit}`);
  }

  render() {
    return h_flex()
      .size_full()
      .items_center()
      .gap(12)
      .px(12)
      .bg(AMBER)
      .text_color("#ffffff")
      .text_size(12)
      .child(div().flex_none().font_semibold().child("TEST WINDOW"))
      .child(div().min_w(0).truncate().child(this.branch))
      .child(div().flex_none().child(this.commit))
      .child(div().flex_none().child("real tickets: changes are real"));
  }
}
