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
  "id", // the definitions of front.object: def.id(); with an argument it is an element's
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
    ...src.matchAll(
      /(?:\b(?:import|export)\s+([^"';]*?)\s*from\s*|\bimport\s*\(?\s*)(["'`])(.+?)\2/g,
    ),
  ].map((m) => ({
    names: (m[1] ?? "*")
      .replace(/[{}]/g, " ")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean),
    from: m[3],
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
  for (const m of src.matchAll(/(?<!\bthis)\??\.(\w+)(?:\?\.)?\(/g))
    if (METHODS.has(m[1])) found.push(`.${m[1]}(`);
  for (const _ of src.matchAll(/(?<!\bthis)\??\.id(?:\?\.)?\(\s*[^)\s]/g)) found.push(".id(");
  for (const m of src.matchAll(/(?<!\bthis)\[\s*(["'`])(\w+)\1\s*\](?:\?\.)?\(/g))
    if (METHODS.has(m[2])) found.push(m[0]);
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

const NAMES = "color icon size width height padding margin radius background".split(" ");
/** The names of a look: as they stand, or as the last word of a longer one, such as fontSize. */
const LOOK = [
  ...NAMES,
  "px",
  "gap",
  ...NAMES.map((n) => `\\w*${n[0].toUpperCase()}${n.slice(1)}`),
].join("|");

/** A color or a picture as a value; a look's name given a value, or handed on in an object ({ icon }). */
const LOOKS = new RegExp(
  [
    /["'`]#[\da-fA-F]{3,8}["'`]/.source,
    /\b(?:(?:rgb|hsl)a?|ok(?:lch|lab))\(/.source,
    /[\w./-]*\.(?:svg|png|jpe?g|gif|webp)\b/.source,
    `\\b(?:${LOOK})["']?\\s*(?::|=(?![=>]))`,
    `[{,]\\s*(?:${LOOK})\\s*(?=[,}])`,
  ].join("|"),
  "g",
);

/** What a presenter says of the look: a color, a picture, a measure. It names a tone or a state instead. */
export const looksIn = (source: string): string[] =>
  [...code(source).matchAll(LOOKS)].map((m) => m[0]);
