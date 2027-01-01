// project/presenter/overview: the open project's figures and epics in words. What the tickets module adds
// (project.stats) is asked for through the registry: open(project) their number, dot(tickets) the run
// dot of several.
import { all } from "../../core/registry.js";

/** The periods the server answers, in the menu's order. @type {Record<string, string>} */
export const PERIODS = {
  day: "Today",
  week: "This week",
  month: "This month",
  quarter: "This quarter",
  year: "This year",
  all: "All time",
};

const stats = () => all("project.stats")[0];

/** A number with one decimal where it has any; a dash without one. @param {number | null | undefined} n */
const number = (n) => (n == null ? "–" : String(Math.round(n * 10) / 10));

/** What the menu of the periods offers. @param {string} uuid @param {string} chosen */
export const periodItems = (uuid, chosen) =>
  Object.entries(PERIODS).map(([period, label]) => ({
    label,
    current: period === chosen,
    action: ["project.period", uuid, period],
  }));

/**
 * The figures as tiles; null for a reader who may not see them.
 * @param {string} uuid @param {{ of: import("../model.js").Figures | null } | null} read null: not read yet
 * @returns {{ label: string, value: string, unit?: string }[] | null}
 */
export function tiles(uuid, read) {
  if (read && !read.of) return null;
  const figure = (/** @type {"created" | "closed" | "runsPerTicket" | "rating"} */ key) =>
    read ? number(read.of?.[key]) : "…";
  return [
    { label: "Open tickets", value: number(stats()?.open(uuid)) },
    { label: "New", value: figure("created") },
    { label: "Closed", value: figure("closed") },
    { label: "Runs per closed ticket", value: figure("runsPerTicket") },
    {
      label: "Rating",
      value: figure("rating"),
      ...(read?.of?.rating == null ? {} : { unit: read.of.scale }),
    },
  ];
}

/** The epics as rows. @param {import("../model.js").Epic[]} epics */
export const epicRows = (epics) =>
  epics.map((e) => ({
    id: e.id,
    title: e.title,
    dot: /** @type {import("../../core/side.js").RowDot | null} */ (stats()?.dot(e.open) ?? null),
    part: e.total ? e.done / e.total : null,
    progress: e.total ? `${e.done} of ${e.total} done` : "No tickets yet",
    action: ["ticket.open", e.id],
  }));
