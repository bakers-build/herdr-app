// machine/address: the server's address, the ssh line it becomes, and Herdr's name.
import { expect, test } from "bun:test";
import "../harness";

const { herdrName, ownerUuid, parseAddress, viaLine }: any = await import(
  "../../mods/bakers/machine/address.js"
);

const U = "0b7c1f0e-1111-4222-8333-444455556666";
const at = { user: "cw", host: "bb-x", port: null };

test("the server's address is taken apart", () => {
  expect(parseAddress("ssh://cw@bb-cw-framework")).toEqual({
    user: "cw",
    host: "bb-cw-framework",
    port: null,
  });
  expect(parseAddress("ssh://cw@100.64.0.3:2222/")).toEqual({
    user: "cw",
    host: "100.64.0.3",
    port: 2222,
  });
});

test.each([
  "ssh://a;rm@x",
  "ssh://a%3Brm@x",
  "ssh://-oProxyCommand=x@h",
  "ssh://cw@-h",
  "ssh://cw@h$(id)",
  "ssh://cw@h\nid",
  "ssh://cw@h\n",
  "ssh://h",
  "ssh://cw@h:0",
  "ssh://cw@h:70000",
  "ssh://cw@[::1]",
  "ssh://cw@%zz",
  "https://x",
  "",
  null,
  undefined,
])("%p is refused", (v) => expect(parseAddress(v)).toBeNull());

test("AC6: the line accepts a new host key, refuses a changed one, and forwards neither agent nor X11", () => {
  const line = viaLine(U, { user: "cw", host: "bb-x", port: 2222 });
  expect(line).toBe(
    "ssh -T -a -x -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 " +
      "-o ServerAliveCountMax=4 -o StrictHostKeyChecking=accept-new " +
      `-o HostKeyAlias=bakers-${U} -p 2222 -l cw bb-x`,
  );
  expect(ownerUuid({ via: true, target: line })).toBe(U);
  expect(viaLine(U.toUpperCase(), at)).toEndWith(` -o HostKeyAlias=bakers-${U} -l cw bb-x`);
});

test("an id that is none makes no line", () => {
  expect(() => viaLine("x; id", at)).toThrow("This machine has no usable id");
});

test("a hand-added entry has no owner", () => {
  expect(ownerUuid({ via: true, target: "ssh -o ProxyJump=b cw@x" })).toBeNull();
  expect(ownerUuid({ via: false, target: `-o HostKeyAlias=bakers-${U}` })).toBeNull();
  expect(ownerUuid({ via: true, target: `ssh -o HostKeyAlias=bakers-${U}-mine x` })).toBeNull();
  expect(ownerUuid({})).toBeNull();
});

test("names are valid and unique in Herdr", () => {
  const none = () => false;
  expect(herdrName("CW Framework", none)).toBe("cw-framework");
  expect(herdrName("t14", none)).toBe("t14-2");
  expect(herdrName("keytec-prod", (n: string) => n === "keytec-prod")).toBe("keytec-prod-2");
  expect(herdrName("ü", none)).toBe("machine");
  expect(herdrName("a".repeat(40), (n: string) => n === "a".repeat(32))).toBe(
    `${"a".repeat(30)}-2`,
  );
});
