// The way from the ticket to its shots: the runner's config, the script of the ticket's link and
// the rule in WORKFLOW.md. Each is read elsewhere (by bakers, by an agent), so nothing else fails
// when one is dropped.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const config = async () => (await import(join(ROOT, ".bakers/project.config.js"))).default;

/** The sections of WORKFLOW.md by their `## ` heading. */
const sections = new Map(
  readFileSync(join(ROOT, "WORKFLOW.md"), "utf8")
    .split(/^## /m)
    .map((s) => [s.split("\n")[0].trim(), s]),
);

test("bakers shares the server of the shots", async () => {
  const { addons } = await config();
  const ports = addons.find((a: any) => a.use === "@bakers-build/addon-ports");
  expect(ports.with.services).toContainEqual({ key: "shots", match: "scripts/shots/serve.js" });
});

test("the ticket's link only prints the address the server uses", async () => {
  const { hooks } = await config();
  expect(Object.keys(hooks)).toEqual(["links"]);
  expect(hooks.links.shots.command).toBe("sh .bakers/links/shots.sh");
  const r = Bun.spawnSync(["sh", ".bakers/links/shots.sh"], { cwd: ROOT });
  expect(r.stdout.toString()).toBe("http://127.0.0.1:18090/\n");
  expect(readFileSync(join(ROOT, "scripts/shots/serve.js"), "utf8")).toContain("PORT = 18090;");
});

test("WORKFLOW.md asks every ticket type for the shots, their link and the clean-up", () => {
  const section = (name: string) => sections.get(name) ?? "";
  expect(section("bb-phase-validate")).toContain("npm run shots");
  // The server may have ended with the VM since the run that took the shots.
  const review = section("bb-phase-validate").split("- In `review`:")[1]?.split("\n- ")[0] ?? "";
  expect(review).toContain("npm run shots:serve");
  expect(review).toContain("`ports_up`");
  expect(review).toMatch(/directly before the handoff run both again/i);
  expect(section("bb-phase-outtake")).toContain("/link/shots");
  expect(section("bb-phase-outtake")).toContain("no visible change");
  expect(section("bb-phase-transition")).toContain("ports_down");
  for (const name of ["bb-phase-validate", "bb-phase-outtake", "bb-phase-transition"])
    expect(section(name)).toContain("for every ticket type");
});
