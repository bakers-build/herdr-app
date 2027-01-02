// ui/components/panel: the grounds a view stands on.
import { div } from "gpui-kit";
import { tokens } from "../theme.js";

/** An empty surface. */
export const blank = () => div().size_full().bg(tokens().surface);
