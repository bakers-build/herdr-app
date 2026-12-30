// Which branch `bun run try` means: a branch by its exact name, or the one that carries a ticket.

const TICKET = /^[a-z][a-z0-9_]*-\d+$/i;

/** The branch of `branches` that `wanted` names; throws, with the message for the user, when that
 *  is none or not clear. */
export function pickBranch(wanted: string, branches: string[]): string {
  if (branches.includes(wanted)) return wanted;
  if (!TICKET.test(wanted)) throw new Error(`no branch ${wanted}`);
  // No letter or digit directly beside it: HERDRAPP-6 is not HERDRAPP-66.
  const carries = new RegExp(`(?<![a-z0-9])${wanted}(?![a-z0-9])`, "i");
  const found = branches.filter((b) => carries.test(b));
  if (found.length === 0) throw new Error(`no branch carries ${wanted}`);
  if (found.length > 1)
    throw new Error(
      `${wanted} has several branches; name one of them:\n${found.map((b) => `  ${b}`).join("\n")}`,
    );
  return found[0];
}
