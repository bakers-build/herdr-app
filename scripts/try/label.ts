// Labels a test window: installs the mod bakers-try (label/) and gives it a bar in the bakers
// layout, below everything else, as the head holds the macOS window buttons.
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Label = { branch: string; commit: string };

type Node = { id?: string; children?: Node[]; [field: string]: unknown };

const BAR = "bakers-try";
/** What Herdr reads on a layout's root only. */
const WINDOW = ["titlebar", "traffic_lights", "background", "terminal_padding", "options"];

const without = (children: Node[] = []) => children.filter((c) => c.id !== BAR);

/** The layout with the bar at its foot; an older bar is replaced. */
export function withLabel(layout: Node, label: Label): Node {
  const root = structuredClone(layout);
  const bar: Node = {
    id: BAR,
    type: "block",
    size: { px: 24 },
    resizable: false,
    content: { mod: BAR, props: { ...label } },
  };
  // In `work` where there is one: a new root nests the tree deeper than layout.set may take.
  const column = root.id === `${BAR}-root` ? root : root.children?.find((c) => c.id === "work");
  if (column) {
    column.children = [...without(column.children), bar];
    return root;
  }
  const window: Record<string, unknown> = {};
  for (const field of WINDOW)
    if (field in root) {
      window[field] = root[field];
      delete root[field];
    }
  return {
    id: `${BAR}-root`,
    type: "column",
    resizable: false,
    ...window,
    children: [root, bar],
  };
}

/** Labels the Herdr home, in which the branch's installer has written the bakers layout. */
export async function addLabel(home: string, label: Label): Promise<void> {
  const mod = fileURLToPath(new URL("./label", import.meta.url));
  await cp(mod, join(home, "mods", BAR), { recursive: true, force: true });
  const file = join(home, "layouts", "bakers.json");
  const layout = withLabel(JSON.parse(await readFile(file, "utf8")), label);
  await writeFile(file, `${JSON.stringify(layout, null, 2)}\n`);
}
