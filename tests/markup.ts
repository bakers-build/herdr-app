// What counts as markup, what a module's component may import and what a presenter may not say
// (docs/architecture.md, The rules). tests/architecture.test.ts runs these over the mod and over samples.
import { readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

/** What a view may take from gpui: it holds the state of a field and of a scrolled list. */
const STATE = ["InputState", "ScrollHandle"];

/** Methods of elements whose names our data and handles have too. */
const ALSO_OURS = [
  "map", // arrays
  "focus", // InputState and focus handles
  "value", // InputState
  "id", // the definitions of front.object: def.id()
];

/** Every method of an element, as Herdr's own types list them. */
const METHODS = new Set(
  [
    ...readFileSync(join(import.meta.dir, "../types/gpui-kit.d.ts"), "utf8").matchAll(
      /^\s*(\w+)<Self extends Element>\(/gm,
    ),
  ]
    .map((m) => m[1])
    .filter((name) => !ALSO_OURS.includes(name)),
);

/** A source without its comments; strings stay: "https://…" is none. */
export const code = (source: string) =>
  source.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (_all, text) => text ?? "",
  );

/** What a source imports or hands on: the names, as written, and the file or package. */
const imports = (src: string) =>
  [
    ...src.matchAll(/(?:\b(?:import|export)\s+([^"';]*?)\s*from\s*|\bimport\s*\(?\s*)"([^"]+)"/g),
  ].map((m) => ({
    names: (m[1] ?? "*")
      .replace(/[{}]/g, " ")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean),
    from: m[2],
  }));

/** The markup in a view, a register.js or main.js: what draws instead of putting components together.
 *  `also`: a further name it may take from gpui. */
export function markupIn(source: string, also: string[] = []): string[] {
  const src = code(source);
  const found: string[] = [];
  for (const { names, from } of imports(src)) {
    if (/^gpui/.test(from))
      for (const name of names)
        if (![...STATE, ...also].includes(name)) found.push(`${name} from ${from}`);
    if (/\bui\/(?:theme|tokens)\.js$/.test(from)) found.push(from);
  }
  // a call on `this` itself is the view's own method
  for (const m of src.matchAll(/(?<!\bthis)\??\.(\w+)\(/g))
    if (METHODS.has(m[1])) found.push(`.${m[1]}(`);
  return found;
}

/** What a module's component imports but may not: it draws what it is given. `file`: below the mod's root. */
export function componentBreaks(file: string, source: string): string[] {
  const own = dirname(file);
  return imports(code(source))
    .map(({ from }) => from)
    .filter((from) => {
      if (!from.startsWith(".")) return !/^gpui/.test(from);
      const to = normalize(join(own, from));
      return !to.startsWith("ui/") && !to.startsWith(`${own}/`);
    });
}

/** What a presenter says of the look: a color, a picture, a measure. It names a tone or a state instead. */
export const looksIn = (source: string): string[] =>
  [
    ...code(source).matchAll(
      /["'`]#[\da-f]{3,8}["'`]|\brgba?\(|[\w./-]*\.svg\b|\b(?:color|icon|size|width|height|px|gap)["']?\s*:/gi,
    ),
  ].map((m) => m[0]);
