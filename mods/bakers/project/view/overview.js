// project/view/overview: the parts of the open project's overview: its figures in a period and its epics.
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { openMenu } from "../../ui/components/menu.js";
import { failureView } from "../../ui/components/state.js";
import { epics } from "../components/epics.js";
import { figures } from "../components/figures.js";
import { chosenPeriod } from "../detail.js";
import { epicRows, PERIODS, periodItems, tiles } from "../presenter/overview.js";
import { retry } from "./fact.js";

/** @typedef {import("../detail.js").Part} Part */

/** The figures; nothing for a reader who may not see them. @param {string} uuid @param {Part} part */
export function statistics(uuid, part) {
  const shown = tiles(uuid, part.data);
  const failure = classify(part.error);
  if (!shown && !failure) return [];
  const period = chosenPeriod();
  return [
    figures({
      period: PERIODS[period],
      onPeriod: () => openMenu(periodItems(uuid, period)),
      tiles: failure && !part.data ? null : shown,
      failure: failure && failureView(failure, retry(uuid)),
    }),
  ];
}

/** The open epics; nothing without one. @param {string} uuid @param {Part} part */
export function epicList(uuid, part) {
  const failure = classify(part.error);
  const rows = epicRows(part.data ?? []).map(({ action, ...e }) => ({
    ...e,
    open: () => void perform(action),
  }));
  if (!rows.length && !failure) return [];
  return [epics({ rows, failure: failure && failureView(failure, retry(uuid)) })];
}
