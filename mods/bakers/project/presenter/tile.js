// project/presenter/tile: a project's row in the tree: the letters of its tile and its badge. Herdr draws
// no picture from outside the app, so an uploaded one cannot stand in the tile.

/** Two letters for a name: of its first two words, else the first two of its only one.
 *  @param {string} name */
export function initials(name) {
  const words = name.split(/[\s\-_./]+/).filter(Boolean);
  const two = words.length > 1 ? words[0].charAt(0) + words[1].charAt(0) : (words[0] ?? "");
  return two.slice(0, 2).toUpperCase();
}

/** @param {number} n @param {string} what */
const some = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;

/**
 * @param {{ name: string, open: number, running: number | null }} o open: its tickets; running: those of
 *   them with an active run of the user, null without a dot
 * @returns {{ initials: string, badge: { open: string, running: string | null, title: string } | null }}
 */
export function projectRow({ name, open, running }) {
  const title = [some(open, "open ticket"), ...(running ? [some(running, "active run")] : [])];
  return {
    initials: initials(name),
    badge:
      open || running !== null
        ? {
            open: String(open),
            running: running === null ? null : String(running),
            title: title.join(", "),
          }
        : null,
  };
}

/** What a click on the dot does. @param {{ running: number | null, mine: boolean }} o mine: whether it is on */
export function dotText({ running, mine }) {
  if (mine) return "Show all tickets";
  return running === 1
    ? "Show only the ticket with your active run"
    : `Show only the ${running} tickets with your active runs`;
}
