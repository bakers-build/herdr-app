// run/repository: reading what a run has beside its fields, the only place in the module that reads.
import { readText } from "../core/api.js";

/** A run's error log, "" without one; null where the CLI hands out no token. JSON:API gives only its size.
 *  @param {string} uuid */
export const errorLog = (uuid) => readText(`_bakers-api/run/${uuid}/log/error_log`);
