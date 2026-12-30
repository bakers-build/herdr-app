// machine/address: the server's address, the ssh host it becomes, and its name.
import { expect, test } from "bun:test";
import "../harness";

const { herdrName, parseAddress, sshHosts }: any = await import(
  "../../mods/bakers/machine/address.js"
);

const U = "0b7c1f0e-1111-4222-8333-444455556666";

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

const m = (uuid: string, name: string, address: string | null | undefined) => ({
  uuid,
  name,
  address,
});

test("a machine's block: its address, its own key name, a first key accepted, nothing forwarded", () => {
  const hosts = sshHosts([m(U.toUpperCase(), "CW Framework", "ssh://cw@bb-x:2222")]);
  expect(hosts.get(U.toUpperCase())).toEqual({
    name: "bb-cw-framework",
    block: [
      "Host bb-cw-framework",
      "  HostName bb-x",
      "  User cw",
      "  Port 2222",
      `  HostKeyAlias bakers-${U}`,
      "  StrictHostKeyChecking accept-new",
      "  ForwardAgent no",
      "  ForwardX11 no",
      "",
    ].join("\n"),
  });
});

test("without a port none is said, and a second machine of a name gets -2", () => {
  const V = U.replace("1111", "2222");
  const hosts = sshHosts([m(U, "vps", "ssh://a@x"), m(V, "vps", "ssh://a@y")]);
  expect(hosts.get(U).block).not.toContain("Port");
  expect(hosts.get(U).name).toBe("bb-vps");
  expect(hosts.get(V).name).toBe("bb-vps-2");
});

test("a machine without a usable address or id has no block", () => {
  const list = [
    m(U, "a", null),
    m(U, "b", undefined),
    m(U, "c", "ssh://cw@h\nProxyCommand x"),
    m("x\n  ProxyCommand id", "d", "ssh://cw@h"),
  ];
  expect(sshHosts(list).size).toBe(0);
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
