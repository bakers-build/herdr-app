// machine/view/detail (route machine.detail): a machine in the overlay: how Herdr reaches it and
// Connect again, this computer in the private network and the sign-in to it, its load, its fields,
// and the lists other modules add (its runners).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { button } from "../../ui/components/button.js";
import { openMenu } from "../../ui/components/menu.js";
import { related } from "../../ui/components/related.js";
import { Fields } from "../../ui/form/field.js";
import { setField } from "../commands.js";
import { whyLocked } from "../model.js";
import { loadText, readMax, readName, readUser } from "../presenter/detail.js";
import { joinChoices, networkLine } from "../presenter/network.js";
import { connectionTo, getMachines, machineOf } from "../state.js";

/** Asks whose network first, when the workspaces have different ones. */
function join() {
  const choices = joinChoices();
  if (!choices.length) return void perform(["machine.signin", null]);
  openMenu(choices.map((w) => ({ label: w.name, action: ["machine.signin", w.uuid] })));
}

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
    const network = networkLine();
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
        // the reason is mostly part of the text already
        hint: c?.state === "not-set-up" && c.reason && !c.text.includes(c.reason) ? c.reason : null,
      },
      ...(network ? [{ name: "network", label: "This computer", value: network.text }] : []),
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

  /** What connects the machine when it is not. @param {import("../model.js").Machine} m */
  actions(m) {
    const state = connectionTo(m.uuid)?.state;
    const small = { h: 24, size: 11 };
    return [
      ...(state === "unreachable" || state === "not-set-up"
        ? [
            button(
              "machine-connect",
              "Connect again",
              () => void perform(["machine.connect", m.uuid]),
              small,
            ),
          ]
        : []),
      ...(networkLine()?.join ? [button("network-join", "Join private network", join, small)] : []),
    ];
  }

  render() {
    const m = machineOf(this.id);
    if (!m) return div().child("This machine is not known.");
    const actions = this.actions(m);
    return v_flex()
      .gap(14)
      .child(div().text_size(15).font_semibold().child(m.name))
      .children(actions.length ? [h_flex().gap(6).children(actions)] : [])
      .children(this.list(m).map((f) => this.fields.draw(f)))
      .children(related("machines", m.uuid));
  }
}
