// machine/repository: every bakers machine the user sees, with or without a runner.
import { beforeEach, expect, test } from "bun:test";
import { backend, resetMod } from "../fixtures/shop";
import { fetched, reset } from "../harness";

const repository: any = await import("../../mods/bakers/machine/repository.js");
const model: any = await import("../../mods/bakers/machine/model.js");

beforeEach(() => {
  reset();
  resetMod();
});

test("every page is read, and a machine without a runner is listed", async () => {
  const machines = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, name: `box-${i}` }));
  backend({ jsonapi: { machines } });
  expect((await repository.listMachines()).length).toBe(60);
  expect(fetched().filter((u) => u.includes("/bb_machine/")).length).toBe(2);
});

test("a machine's fields, its owner by name", async () => {
  backend({
    jsonapi: {
      machines: [
        {
          id: "m1",
          name: "cw-framework",
          host_key: "cw-framework",
          address: "ssh://box",
          max: 20,
          taken: 7,
          ssh_user: "dev",
          vpn_opt_in: true,
          owner: "u-me",
        },
        { id: "m2", name: "vps", address: undefined },
      ],
    },
  });
  const [a, b] = await repository.listMachines();
  expect(a).toEqual({
    uuid: "m1",
    hostKey: "cw-framework",
    name: "cw-framework",
    max: 20,
    taken: 7,
    owner: { uuid: "u-me", name: "Pascal Glass" },
    address: "ssh://box",
    sshUser: "dev",
    privateNetwork: true,
  });
  expect(b).toMatchObject({ address: undefined, owner: null, max: null, privateNetwork: null });
});

test("whyLocked: another's machine names its owner; a field the server does not tell is for the web", () => {
  const m = { name: "box", owner: { uuid: "u2", name: "pg" } };
  expect(model.whyLocked("name", m, { uuid: "u-me" })).toBe("Only pg can change it");
  const mine = { name: "box", sshUser: null, privateNetwork: false, owner: { uuid: "u-me" } };
  expect(model.whyLocked("name", mine, { uuid: "u-me" })).toBeNull();
  expect(model.whyLocked("privateNetwork", mine, { uuid: "u-me" })).toBeNull();
  expect(model.whyLocked("sshUser", mine, { uuid: "u-me" })).toBe("Can only be changed on the web");
});
