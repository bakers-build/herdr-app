// machine/address: the server's address, the checked ssh line it becomes, and Herdr's name.
import { expect, test } from "bun:test";
import "../harness";

const { herdrName, ownerUuid, parseAddress, sameWay, viaLine }: any = await import(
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

test("the line checks the host key against the mod's own file, under the machine's alias", () => {
  const line = viaLine(
    U,
    { user: "cw", host: "bb-x", port: 2222 },
    "/Users/c w/herdr/bakers-known-hosts",
  );
  expect(line).toBe(
    "ssh -T -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 " +
      "-a -x -o VerifyHostKeyDNS=no -o ControlMaster=no -o ControlPath=none -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o GlobalKnownHostsFile=/dev/null " +
      `-o "UserKnownHostsFile=\\"/Users/c w/herdr/bakers-known-hosts\\"" -o HostKeyAlias=bakers-${U} -p 2222 -l cw bb-x`,
  );
  expect(ownerUuid({ via: true, target: line })).toBe(U);
});

test("the user's own ssh config cannot forward the agent or X11, nor bring in host keys", () => {
  const plain = viaLine(U, at, "/k");
  for (const option of [" -a ", " -x ", " -o VerifyHostKeyDNS=no "])
    expect(plain).toContain(option);
  // an ssh before 8.5 ends at an option it does not know
  expect(plain).not.toContain("KnownHostsCommand");
  const line = viaLine(U, at, "/k", true);
  expect(line).toContain(" -o KnownHostsCommand=none ");
  expect(ownerUuid({ via: true, target: line })).toBe(U);
  expect(sameWay(plain, line)).toBe(true);
  expect(sameWay(plain, line.replace("bb-x", "bb-y"))).toBe(false);
});

test("a path with a single quote is refused: ssh would take it for one of its own", () => {
  expect(() => viaLine(U, at, "/home/o'brien/k")).toThrow("cannot be used in a command");
});

test("a path without a space needs no inner quotes; Windows' backslashes become slashes", () => {
  expect(viaLine(U, at, "C:\\herdr\\k")).toContain('-o "UserKnownHostsFile=C:/herdr/k" ');
  expect(viaLine(U, at, "/k")).toEndWith(`-o HostKeyAlias=bakers-${U} -l cw bb-x`);
});

test("a path the shell or ssh would read, or an id that is none, makes no line", () => {
  for (const path of ['/a"b', "/a$b", "/a`b", "/a\nb", "/a%hb"])
    expect(() => viaLine(U, at, path)).toThrow(
      "The Herdr folder's path cannot be used in a command",
    );
  expect(() => viaLine("x; id", at, "/k")).toThrow();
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
