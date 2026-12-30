// machine/form/include: may the mod put its line into the user's ssh config? It shows the line and
// the file, and nothing is written before Add the line. Then the machine whose button was clicked is
// added; opened from cmd-K, Herdr's own list shows.
import { run } from "herdr";
import { LINE } from "../ssh.js";
import { allow, request } from "../store.js";

/** @param {{ machine?: string }} p */
export const includeForm = ({ machine }) => ({
  kind: "dialog",
  title: "Show your bakers machines to ssh and Herdr?",
  size: 15,
  text:
    `This puts one line at the top of ~/.ssh/config: "${LINE}". It names ~/.ssh/bakers-machines, ` +
    "where the mod keeps the addresses of your bakers machines. Nothing else in your file changes.",
  fields: [],
  keep: "Cancel",
  submit: "Add the line",
  steps: [{ run: allow, failed: "Not added" }],
  after: () => (machine ? request(machine) : run("mod.open", { name: "machine-add" })),
});
