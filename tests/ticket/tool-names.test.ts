// The tool names mods/bakers sends are the server's: a renamed or removed tool fails here, not in
// front of a user, and a test mock cannot answer for a tool the server lacks.
import { expect, test } from "bun:test";
import { Glob } from "bun";
import { cli } from "../harness";
import { SERVER_TOOLS } from "../fixtures/bakers-tools";

const ROOT = `${import.meta.dir}/../../mods/bakers`;

test("every bakers tool mods/bakers sends is one the server defines", async () => {
  const sent = new Set<string>();
  for await (const file of new Glob("**/commands.js").scan(ROOT)) {
    const src = await Bun.file(`${ROOT}/${file}`).text();
    for (const m of src.matchAll(/"(?:tool_api__)?(bakers_[a-z_]+)"/g)) sent.add(m[1]);
  }
  expect(sent.size).toBeGreaterThan(0);
  expect([...sent].filter((t) => !SERVER_TOOLS.includes(t))).toEqual([]);
});

test("cli() refuses a reply for a tool the server lacks", () => {
  expect(() => cli({ bakers_comment_publish: {} })).toThrow(
    "cli(): bakers_comment_publish is not a bakers server tool",
  );
  expect(() => cli({ tool_api__bakers_nope: {} })).toThrow(
    "cli(): tool_api__bakers_nope is not a bakers server tool",
  );
  expect(() =>
    cli({ bakers_comment_create: {}, tool_api__bakers_ticket_update: {} }),
  ).not.toThrow();
});
