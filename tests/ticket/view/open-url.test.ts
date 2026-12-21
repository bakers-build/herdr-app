// openUrl: a ticket's link opens with the system opener, web addresses only (review F7).
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../../fixtures/shop";
import { env, reset } from "../../harness";

const { openUrl }: any = await import("../../../mods/bakers/ticket/view/inspector.js");
const execs = () => env.calls.filter((c) => c.fn === "exec").map((c: any) => c.args.slice(0, 2));

beforeEach(() => {
  reset();
  resetMod();
});

test("an http or https link opens with the platform's opener", () => {
  openUrl("https://shop.example/cart?a=1&b=2");
  env.platform = "linux";
  openUrl("http://shop.example/");
  expect(execs()).toEqual([
    ["open", ["https://shop.example/cart?a=1&b=2"]],
    ["xdg-open", ["http://shop.example/"]],
  ]);
});

test("on Windows the link does not pass through cmd, so & stays part of it", () => {
  env.platform = "windows";
  openUrl("https://shop.example/cart?a=1&b=2");
  expect(execs()).toEqual([
    ["rundll32", ["url.dll,FileProtocolHandler", "https://shop.example/cart?a=1&b=2"]],
  ]);
});

test("a link of another scheme opens nothing", () => {
  for (const url of ["file:///etc/passwd", "javascript:alert(1)", "smb://host/share", "not a url"])
    openUrl(url);
  expect(execs()).toEqual([]);
});
