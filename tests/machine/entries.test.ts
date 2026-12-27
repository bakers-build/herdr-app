// machine/entries: the `hc machine` calls and what herdr-core answers.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const { addEntry, listEntries, removeEntry, renameEntry, wordsOf }: any = await import(
  "../../mods/bakers/machine/entries.js"
);

beforeEach(reset);

const refuse = (kind: string, message: string, hint = "") => ({
  code: 1,
  stdout: "",
  stderr: JSON.stringify({ error: { kind, message, hint } }),
});
const calls = () => env.calls.filter((c) => c.fn === "hc").map((c) => c.args[0]);

test("the entries as herdr-core lists them, bare or under machines", async () => {
  const row = { name: "worker", target: "cw@fw", via: false, id: "core1", state: "connected" };
  for (const answer of [[row], { machines: [row] }]) {
    env.hc = () => ({ code: 0, stdout: JSON.stringify(answer), stderr: "" });
    expect(await listEntries()).toEqual([{ ...row, why: null }]);
  }
});

test("a list that failed or is unreadable throws: nothing may be concluded from it", async () => {
  env.hc = () => ({ code: 1, stdout: "", stderr: "no server" });
  await expect(listEntries()).rejects.toThrow("no server");
  env.hc = () => ({ code: 0, stdout: "{}", stderr: "" });
  await expect(listEntries()).rejects.toThrow();
});

test("an entry is added through the command, without --install", async () => {
  expect(await addEntry("fw", "ssh -T x")).toEqual({ ok: true });
  expect(calls()).toEqual([["machine", "add", "--name", "fw", "--via", "ssh -T x", "--json"]]);
});

test("a core that is already added names its entry", async () => {
  env.hc = () => refuse("already_added", "that core is already added as worker");
  expect(await addEntry("fw", "x")).toMatchObject({
    ok: false,
    kind: "already_added",
    as: "worker",
  });
  env.hc = () =>
    refuse(
      "already_added",
      "ssh -T x answers as worker's core: it looks like a copy of worker",
      "h",
    );
  expect(await addEntry("fw", "x")).toMatchObject({ as: "worker", hint: "h" });
});

test("an answer that is no JSON, or none at all, is a failure in its own words", async () => {
  env.hc = () => ({ code: 1, stdout: "", stderr: "boom\n" });
  expect(await addEntry("fw", "x")).toEqual({
    ok: false,
    kind: "failed",
    message: "boom",
    hint: "",
    as: null,
  });
  env.hc = () => Promise.reject(new Error("hc is gone"));
  expect(await addEntry("fw", "x")).toMatchObject({ kind: "failed", message: "hc is gone" });
});

test("remove and rename say why they failed", async () => {
  await removeEntry("fw");
  await renameEntry("fw", "fw-2");
  expect(calls()).toEqual([
    ["machine", "rm", "fw"],
    ["machine", "rename", "fw", "fw-2"],
  ]);
  env.hc = () => refuse("not_found", "no machine fw");
  await expect(removeEntry("fw")).rejects.toThrow("no machine fw");
});

// The messages and hints are herdr-core 0.1.23's own (machines.rs, api.rs, remote.rs): with --via it
// names the machine by the whole command.
const VIA =
  'ssh -T -o BatchMode=yes -o "UserKnownHostsFile=/h/k" -o HostKeyAlias=bakers-x -l cw bb-x';
const at = { user: "cw", host: "bb-x", port: null };
const adding = async (kind: string, message: string, hint = "", address: any = at) => {
  env.hc = () => refuse(kind, message, hint);
  return wordsOf(await addEntry("fw", VIA), address, null);
};

test("AC10: a machine without herdr-core names the command that installs it", async () => {
  const hint = `in a terminal, \`hc machine add --via '${VIA}' --name <name>\` offers to copy this hc there`;
  const said = `hc is not installed on ${VIA}`;
  expect(await adding("hc_missing", said, hint)).toBe(
    "herdr-core is not installed there. Run: hc machine add cw@bb-x --install",
  );
  expect(await adding("hc_missing", said, hint, { ...at, port: 2222 })).toBe(
    "herdr-core is not installed there. Run: hc machine add cw@bb-x:2222 --install",
  );
});

test("AC10: an hc too old to talk to names the command that updates it", async () => {
  expect(await adding("incompatible", `hc on ${VIA} speaks another protocol generation`)).toBe(
    "Its herdr-core is too old. Run: hc machine add cw@bb-x --install",
  );
});

test("AC10: ssh's own words are the reason, without the command", async () => {
  const cannot = (why: string) => adding("unreachable", `cannot reach ${VIA}: ${why}`);
  expect(await cannot("ssh: connect to host bb-x port 22: Connection refused")).toBe(
    "ssh: connect to host bb-x port 22: Connection refused",
  );
  expect(await cannot("no answer within 20 s")).toBe("no answer within 20 s");
  expect(await cannot("Host key verification failed.")).toBe(
    "Its host key is not the one the private network reports",
  );
  expect(
    await adding("needs_login", `${VIA} wants a login typed by a person (a password or a code)`),
  ).toBe("It does not let you in as cw");
  expect(
    await adding("already_added", `${VIA} answers as w's core: it looks like a copy of w`),
  ).toBe("It answers as w's core: it looks like a copy of w");
});

test("AC10: why an entry is down, as hc machine ls tells it", () => {
  const down = (kind: string, message: string | null, target = VIA, address: any = at) =>
    wordsOf({ kind, message, target }, address, "fw");
  expect(down("unreachable", `hc is not installed on ${VIA}`)).toBe(
    "herdr-core is not installed there. Run: hc machine update fw",
  );
  expect(down("unreachable", "hc is not installed on cw@fw", "cw@fw", null)).toBe(
    "herdr-core is not installed there. Run: hc machine update fw",
  );
  expect(down("unreachable", "cannot reach cw@fw: No route to host", "cw@fw", null)).toBe(
    "No route to host",
  );
  expect(down("needs_update", null)).toBe("Its herdr-core is too old. Run: hc machine update fw");
  expect(down("needs_login", null)).toBe("It does not let you in as cw");
  expect(down("needs_login", null, "cw@fw", null)).toBe("It does not let you in");
  expect(down("unreachable", "")).toBe("Herdr cannot reach it");
});
