// The bakers mod's architecture (docs/architecture.md):
//   framework  core/ form/ list/ — logic: technique, form handling, list engine;
//              ui/ — drawing: components, form drawing, theme, icons; knows no module
//   modules    ticket/ project/ shell/ — each with model, repository (reads), commands
//              (writes), store, state, presenter/, list/, form/, operations/, view/,
//              register.js (the module's routes and contributions)
// Module logic draws nothing; views compose and draw; modules meet through each other's
// public parts (model, state, store, presenter, list) and through route names.
import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import "./harness";

const ROOT = resolve(import.meta.dir, "../mods/bakers");
const FRAMEWORK = ["core", "form", "list", "ui"];
// The Bakery's modules that do not exist yet: the framework must not name them either.
const PLANNED = ["ask", "chat", "phone", "resources"];
// Modules that exist before their first route: the task that creates one adds it, the task that
// registers its first route removes it (chat 8 -> 13, ask 9 -> 12, resources 11 -> 15).
const UNREGISTERED: string[] = ["chat", "resources"];
// A bakers tool name, plain or with the CLI's prefix; a setting such as "bakers_scope" is not one.
const WRITE = /"(?:tool_api__)?bakers_[a-z]+_[a-z_]+"/;
// A tool name built in parts: a string that ends, or interpolates, right after "bakers_" or
// "bakers_<entity>_", as in "bakers_ticket_" + verb.
const COMPOSED = /["'`](?:tool_api__)?bakers_(?:[a-z]+_)?(?:["'`]|\$\{)/;
const writes = (src: string) => WRITE.test(src) || COMPOSED.test(src);
const PUBLIC = ["model.js", "state.js", "store.js", "presenter", "list"];

// The generic part is the framework; every other top-level folder is a domain module.
async function domain() {
  const tops = await readdir(ROOT, { withFileTypes: true });
  return tops
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !FRAMEWORK.includes(e.name))
    .map((e) => e.name)
    .sort();
}
const MODULES = await domain();

async function files(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await files(p)));
    else if (e.name.endsWith(".js")) out.push(p);
  }
  return out;
}

const rel = (p: string) => relative(ROOT, p);
const parts = (p: string) => rel(p).split("/");
// register.js assembles the views, so it may import them.
const isView = (p: string) => parts(p)[1] === "view" || parts(p)[1] === "register.js";

async function edges() {
  const list: { from: string; to: string }[] = [];
  for (const f of await files(ROOT)) {
    const src = await readFile(f, "utf8");
    // Every reference form, anywhere in the source: `import … from "x"`, `import "x"`,
    // `export … from "x"`, `import("x")`; multi-line statements end in `from "x"`.
    for (const m of src.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*"(\.[^"]+)"/g))
      list.push({ from: f, to: resolve(f, "..", m[1]) });
  }
  return list;
}

const show = (bad: { from: string; to: string }[]) =>
  bad.map((e) => `${rel(e.from)} -> ${rel(e.to)}`);

test("the mod is main.js, the framework and the modules", async () => {
  const tops = (await readdir(ROOT)).filter((n) => !n.startsWith(".")).sort();
  expect(tops).toEqual([
    "LICENSE-flockbook",
    "ask",
    "chat",
    "core",
    "form",
    "list",
    "main.js",
    "mod.json",
    "project",
    "resources",
    "shell",
    "ticket",
    "ui",
  ]);
});

test("the framework never imports a module, and its layers point down", async () => {
  const allowed: Record<string, string[]> = {
    core: ["core"],
    form: ["core", "form"],
    list: ["core", "list"],
    ui: ["core", "form", "ui"],
  };
  const bad = (await edges()).filter(
    (e) =>
      FRAMEWORK.includes(parts(e.from)[0]) && !allowed[parts(e.from)[0]].includes(parts(e.to)[0]),
  );
  expect(show(bad)).toEqual([]);
});

test("module logic draws nothing: no gpui, no ui, no views", async () => {
  const bad: string[] = [];
  for (const f of await files(ROOT)) {
    if (!MODULES.includes(parts(f)[0]) || isView(f)) continue;
    if (/from "gpui-(kit|base)"/.test(await readFile(f, "utf8"))) bad.push(`${rel(f)} draws`);
  }
  const imports = (await edges()).filter(
    (e) =>
      MODULES.includes(parts(e.from)[0]) &&
      !isView(e.from) &&
      (parts(e.to)[0] === "ui" || isView(e.to)),
  );
  expect([...bad, ...show(imports)]).toEqual([]);
});

test("a module uses another module only through its public parts, never its views", async () => {
  const bad = (await edges()).filter((e) => {
    const [a] = parts(e.from);
    const [b, second] = parts(e.to);
    return MODULES.includes(a) && MODULES.includes(b) && a !== b && !PUBLIC.includes(second);
  });
  expect(show(bad)).toEqual([]);
});

test("reads only in repository.js (JSON:API), writes only in commands.js (bakers tools)", async () => {
  const bad: string[] = [];
  for (const f of await files(ROOT)) {
    const r = rel(f);
    if (r.startsWith("core/")) continue;
    const src = await readFile(f, "utf8");
    if (/from "[^"]*core\/api\.js"/.test(src) && !/\/repository\.js$/.test(r))
      bad.push(`${r} reads`);
    if ((/from "[^"]*core\/cli\.js"/.test(src) || writes(src)) && !/\/commands\.js$/.test(r))
      bad.push(`${r} writes`);
  }
  expect(bad).toEqual([]);
});

test("a bakers tool name outside commands.js is a write; the setting bakers_scope is not", () => {
  expect(WRITE.test('"tool_api__bakers_ticket_update"')).toBe(true);
  expect(WRITE.test('"bakers_comment_create"')).toBe(true);
  expect(WRITE.test('"bakers_scope"')).toBe(false);
  expect(writes('exec("bakers", ["tools", "bakers_ticket_" + "update"])')).toBe(true);
  expect(writes('"bakers_" + entity + "_update"')).toBe(true);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: source text of a template literal under test
  expect(writes("`tool_api__bakers_ticket_${verb}`")).toBe(true);
  expect(writes('"bakers_scope"')).toBe(false);
  expect(writes('setting("bakers_scope", "all")')).toBe(false);
});

/** What breaks the route rule: a module outside `unregistered` without register.js or a route, a
 *  route not named `<module>.` or not reaching the router, a listed module that has a route. */
async function routeProblems(unregistered: string[]) {
  const { viewOf } = await import("../mods/bakers/core/router.js");
  const { registerAll } = await import("../mods/bakers/main.js");
  registerAll();
  const bad: string[] = [];
  for (const m of MODULES) {
    const src = await readFile(join(ROOT, m, "register.js"), "utf8").catch(() => "");
    const names = [...src.matchAll(/define\("route", "([^"]+)"/g)].map((x) => x[1]);
    if (unregistered.includes(m)) {
      if (names.length > 0) bad.push(`${m} has a route: remove it from UNREGISTERED`);
      continue;
    }
    if (names.length === 0) bad.push(`${m} has no register.js with a route`);
    for (const name of names) {
      if (!name.startsWith(`${m}.`)) bad.push(`${m}/register.js defines route ${name}`);
      if (typeof viewOf(name) !== "function") bad.push(`${m}: ${name} has no view`);
    }
  }
  return bad;
}

test("every module but those in UNREGISTERED has register.js with a route", async () => {
  expect(await routeProblems(UNREGISTERED)).toEqual([]);
  expect(await routeProblems(["ticket"])).toContain(
    "ticket has a route: remove it from UNREGISTERED",
  );
});

test("every route is menu, dialog or named after a domain module", async () => {
  const { all, _resetForTests } = await import("../mods/bakers/core/registry.js");
  const { registerAll } = await import("../mods/bakers/main.js");
  // only the mod's own routes: another file's test routes may still be registered
  _resetForTests();
  registerAll();
  const mods = (await readdir(ROOT, { withFileTypes: true }))
    .filter((e) => e.isDirectory() && !FRAMEWORK.includes(e.name))
    .map((e) => e.name);
  // The reset also drops a route a register.js defines while it loads, outside register(): every
  // route declared in a register.js, the framework's included, meets the rule too.
  const ids: string[] = all("route").map((r: any) => r.id as string);
  const computed: string[] = [];
  for (const f of await files(ROOT)) {
    if (!f.endsWith("/register.js")) continue;
    for (const m of (await readFile(f, "utf8")).matchAll(
      /define\(\s*"route"\s*,\s*("([^"]*)"|[^,)]*)/g,
    ))
      if (m[2] === undefined)
        computed.push(`${rel(f)} defines a route with a computed name: ${m[1]}`);
      else ids.push(m[2]);
  }
  const bad = [...new Set(ids)].filter(
    (id) => id !== "menu" && id !== "dialog" && !mods.some((m) => id.startsWith(`${m}.`)),
  );
  expect([...computed, ...bad]).toEqual([]);
});

test("only core/router.js opens a bakers overlay", async () => {
  const bad: string[] = [];
  for (const f of await files(ROOT)) {
    if (rel(f) === "core/router.js") continue;
    const src = await readFile(f, "utf8");
    // the call's argument: from `openOverlay(` to its balanced closing parenthesis
    for (const m of src.matchAll(/\bopenOverlay\(/g)) {
      let depth = 1;
      let i = m.index + m[0].length;
      for (; i < src.length && depth > 0; i++) {
        if (src[i] === "(") depth++;
        else if (src[i] === ")") depth--;
      }
      if (/\bmod:\s*"bakers"/.test(src.slice(m.index, i))) bad.push(rel(f));
    }
  }
  expect(bad).toEqual([]);
});

test("no routes.js exists: routes are defined in register.js", async () => {
  expect((await files(ROOT)).filter((f) => f.endsWith("/routes.js")).map(rel)).toEqual([]);
});

test("the framework names no module, not even planned ones", async () => {
  const names = [...new Set([...(await domain()), ...PLANNED])];
  const bad: string[] = [];
  for (const f of await files(ROOT)) {
    if (!FRAMEWORK.includes(parts(f)[0])) continue;
    const src = await readFile(f, "utf8");
    src.split("\n").forEach((line, i) => {
      for (const m of names)
        if (new RegExp(`\\b(${m}s?|${m}\\.)\\b`, "i").test(line))
          bad.push(`${rel(f)}:${i + 1} names ${m}: ${line.trim()}`);
    });
  }
  expect(bad).toEqual([]);
});

test("shell imports no other module", async () => {
  const names = (await domain()).filter((m) => m !== "shell");
  const bad = (await edges()).filter(
    (e) => parts(e.from)[0] === "shell" && names.includes(parts(e.to)[0]),
  );
  expect(show(bad)).toEqual([]);
});

test("one registry: no other define/register exports, define( only in register.js, old registries gone", async () => {
  const bad: string[] = [];
  for (const f of await files(ROOT)) {
    const r = rel(f);
    const src = await readFile(f, "utf8");
    const isRegister = /^[^/]+\/register\.js$/.test(r);
    if (r !== "core/registry.js") {
      // each register.js exports its own register; main.js exports registerAll, which calls them.
      for (const m of src.matchAll(
        /^export\s+(?:async\s+)?(?:function|const|let)\s+(define\w*|register\w*)/gm,
      ))
        if (!(isRegister && m[1] === "register") && !(r === "main.js" && m[1] === "registerAll"))
          bad.push(`${r} exports ${m[1]}`);
      for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gms))
        for (const n of m[1].split(",").map(
          (x) =>
            x
              .trim()
              .split(/\s+as\s+/)
              .pop() as string,
        ))
          if (/^(define|register)/.test(n)) bad.push(`${r} exports ${n}`);
    }
    if (!isRegister && r !== "core/registry.js" && /(^|[^\w.])define\(/.test(src))
      bad.push(`${r} calls define(`);
  }
  for (const old of ["list/registry.js", "form/registry.js"])
    if ((await files(ROOT)).some((f) => rel(f) === old)) bad.push(`${old} exists`);
  expect(bad).toEqual([]);
});

test("the mods are bakers and the Bakery layout's three", async () => {
  expect((await readdir(resolve(import.meta.dir, "../mods"))).sort()).toEqual([
    "bakers",
    "bakers-ask",
    "bakers-switcher",
    "bakery",
  ]);
});
