// machine/view/detail (route machine.detail): a machine in the overlay: how Herdr reaches it, its
// load, its fields, and the lists other modules add (its runners).
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { related } from "../../ui/components/related.js";
import { Fields } from "../../ui/form/field.js";
import { setField } from "../commands.js";
import { whyLocked } from "../model.js";
import { loadText, readMax, readName, readUser } from "../presenter/detail.js";
import { connectionTo, getMachines, machineOf } from "../state.js";

export default class MachineDetail {
  /** @param {{ id: string | null, focus?: () => void }} p */
  constructor(p) {
    this.id = p.id;
    this.fields = new Fields({
      focus: p.focus,
      after: () => void perform(["manage.refresh"]),
    });
  }

  /** @param {string | null} id */
  show(id) {
    if (id === this.id) return;
    this.id = id;
    this.fields.reset();
  }

  typing() {
    return this.fields.open !== null;
  }

  escape() {
    return this.fields.cancel();
  }

  /** @param {import("../model.js").Machine} m @returns {import("../../ui/form/field.js").Field[]} */
  list(m) {
    const { me } = getMachines();
    const c = connectionTo(m.uuid);
    /** @param {string} name */
    const own = (name) => ({
      name,
      locked: whyLocked(name, m, me),
      save: (/** @type {any} */ v) => setField(m.uuid, name, v),
    });
    return [
      {
        name: "connection",
        label: "Connection in Herdr",
        value: c?.text ?? null,
        // why it is unreachable is part of the text already
        hint: c?.state === "not-set-up" ? c.reason : null,
      },
      { name: "load", label: "Load", value: loadText(m) },
      { ...own("name"), label: "Name", value: m.name, read: readName },
      { ...own("max"), label: "Parallel runs", value: m.max, read: readMax },
      {
        ...own("privateNetwork"),
        label: "Private network",
        value: m.privateNetwork,
        text: m.privateNetwork === null ? null : m.privateNetwork ? "Yes" : "No",
        options: [
          { key: "yes", label: "Yes", value: true },
          { key: "no", label: "No", value: false },
        ],
      },
      { ...own("sshUser"), label: "SSH user", value: m.sshUser, read: readUser },
      { name: "owner", label: "Owner", value: m.owner?.name ?? null },
    ];
  }

  render() {
    const m = machineOf(this.id);
    if (!m) return div().child("This machine is not known.");
    return v_flex()
      .gap(14)
      .child(div().text_size(15).font_semibold().child(m.name))
      .children(this.list(m).map((f) => this.fields.draw(f)))
      .children(related("machines", m.uuid));
  }
}
