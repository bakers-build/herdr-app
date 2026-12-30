// bakers-try: the bar that tells a test window from the everyday Herdr. `bun run try` installs it
// from the checkout that runs it, so branches older than the command are labelled, too.
import { h_flex } from "gpui-base";
import { div, View } from "gpui-kit";
import { setWindowTitle } from "herdr";

/** Dark enough for white text, and in no Herdr theme's chrome. */
const AMBER = "#b45309";

export default class Label extends View {
  /** @param {any} props the branch and the short commit */
  init(props) {
    this.label = props;
    setWindowTitle(`Herdr try: ${props.branch} @ ${props.commit}`);
  }

  render() {
    const { branch, commit } = this.label;
    return h_flex()
      .size_full()
      .items_center()
      .gap(12)
      .px(12)
      .bg(AMBER)
      .text_color("#ffffff")
      .text_size(12)
      .child(div().flex_none().font_semibold().child("TEST WINDOW"))
      .child(div().min_w(0).truncate().child(branch))
      .child(div().flex_none().child(commit))
      .child(div().flex_none().child("real tickets: changes are real"));
  }
}
