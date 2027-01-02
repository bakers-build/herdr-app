// project/components/description: what a project says of itself.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { muted, title } from "../../ui/components/text.js";
import { space } from "../../ui/theme.js";

/** @param {{ text: string, none: string | null }} o none: what stands there without a text */
export const description = ({ text, none }) =>
  v_flex()
    .id("project-description")
    .px(space.group)
    .gap(space.inline_xs)
    .child(title("Description"))
    .child(none ? muted(none) : div().child(text));
