// machine/commands: writing a machine's fields. No bakers tool does it, so this goes through
// `bakers dropsh update`, the one deviation from "writes use bakers tools" (docs/architecture.md).
import { run } from "../core/cli.js";

/** The server's name of each field. @type {Record<string, string>} */
const FIELDS = {
  name: "name",
  max: "max_parallel",
  sshUser: "ssh_user",
  privateNetwork: "private_network",
};

/** @param {string} uuid @param {string} field one of WRITABLE (model.js) @param {unknown} value */
export const setField = (uuid, field, value) =>
  run(
    [
      "dropsh",
      "update",
      `bb_machine/bb_machine/${uuid}`,
      "--json",
      `${FIELDS[field]}=${JSON.stringify(value)}`,
    ],
    `machine ${field}`,
  );
