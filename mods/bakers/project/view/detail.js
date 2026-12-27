// project/view/detail (route project.detail): a project in the overlay, read only: its name,
// workspace, the lists other modules add (its runners) and its page on the web.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { button } from "../../ui/components/button.js";
import { related } from "../../ui/components/related.js";
import { Fields } from "../../ui/form/field.js";
import { openUrl } from "../../ui/open-url.js";
import { projectUrl } from "../presenter/detail.js";
import { projectChoices, serverUrl } from "../state.js";

export default class ProjectDetail {
  /** @param {{ id: string | null }} p */
  constructor(p) {
    this.id = p.id;
    this.fields = new Fields();
  }

  /** @param {string | null} id */
  show(id) {
    this.id = id;
  }

  typing() {
    return false;
  }

  escape() {
    return false;
  }

  render() {
    const p = projectChoices().find((x) => x.uuid === this.id);
    if (!p) return div().child("This project is not known.");
    const url = projectUrl(p, serverUrl());
    return v_flex()
      .gap(14)
      .child(div().text_size(15).font_semibold().child(p.name))
      .child(this.fields.draw({ name: "name", label: "Name", value: p.name }))
      .child(
        this.fields.draw({
          name: "workspace",
          label: "Workspace",
          value: p.workspace?.name ?? null,
        }),
      )
      .children(related("projects", p.uuid))
      .child(
        h_flex().child(
          button(
            "project-web",
            "Open on the web",
            url ? () => openUrl(url) : null,
            url ? {} : { disabled: true, reason: "Its web address is not known" },
          ),
        ),
      );
  }
}
