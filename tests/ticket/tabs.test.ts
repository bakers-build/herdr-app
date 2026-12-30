import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { env, reset, runs } from "../harness";

const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const ticketTabs: any = await import("../../mods/bakers/ticket/tabs.js");
const opened: any = await import("../../mods/bakers/core/opened.js");
const { registerAll }: any = await import("../../mods/bakers/main.js");

const tab = (id: string, name: string, index: number, extra: any = {}) => ({
  id,
  name,
  index,
  named: true,
  active: false,
  status: null,
  panes: 1,
  zoomed: false,
  settled: false,
  ...extra,
});

const modPane = (tabId: string) => ({
  pane: `p-${tabId}`,
  terminal: null,
  mod: "bakers",
  tab: tabId,
  title: "bakers",
});

function space(...list: any[]) {
  env.spaces = [{ id: "s1", name: "acme-shop", active: true, tabs: list }];
}

beforeEach(() => {
  reset();
  resetMod();
  registerAll();
});

test("openTicket selects the ticket and shows it in the middle, never a tab", () => {
  space(tab("t0", "Tickets", 1));
  ticketTabs.openTicket("SHOP-41");
  expect(env.shared["bakers.selected"]).toBe("SHOP-41");
  expect(ticketTabs.selectedTicket()).toBe("SHOP-41");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
  expect(runs().filter(([c]) => String(c).startsWith("tab."))).toEqual([]);
});

test("openTicket gives the ticket a tab of the bar: lasting, or the preview", () => {
  const { openTabs } = opened;
  ticketTabs.openTicket("SHOP-41");
  ticketTabs.openTicket("SHOP-56", { as: "preview" });
  ticketTabs.openTicket("SHOP-57", { as: "preview" });
  expect(openTabs().map((t: any) => [t.kind, t.id, t.label, t.preview])).toEqual([
    ["ticket", "SHOP-41", "SHOP-41", false],
    ["ticket", "SHOP-57", "SHOP-57", true],
  ]);
  opened.showObject("ticket", "SHOP-41");
  expect(ticketTabs.selectedTicket()).toBe("SHOP-41");
  opened.closeObject("ticket", "SHOP-41");
  expect(ticketTabs.selectedTicket()).toBe("SHOP-57");
  opened.closeObject("ticket", "SHOP-57");
  expect(ticketTabs.selectedTicket()).toBe(null);
});

test("the closer closes every leftover ticket tab", () => {
  space(
    tab("t0", "Tickets", 1),
    tab("t5", "SHOP-41 working", 2),
    tab("t6", "SHOP-49 closed", 3),
    tab("t8", "1", 4),
  );
  env.panes = ["t0", "t5", "t6", "t8"].map((t) => modPane(t));
  ticketTabs.leftoverCloser()();
  expect(runs()).toEqual([
    ["tab.close", { id: "t0" }], // the old list's own tab
    ["tab.close", { id: "t5" }],
    ["tab.close", { id: "t6" }],
  ]);
});

test("the closer keeps a ticket-named tab with a terminal and closes the bakers mod tab", () => {
  space(
    tab("t0", "Tickets", 1),
    tab("t5", "ABC-12 notes", 2),
    tab("t6", "ABC-13 working", 3),
    tab("t7", "ABC-14 done", 4),
  );
  env.panes = [
    { pane: "p0", terminal: null, mod: "bakers", tab: "t0", title: "bakers" },
    { pane: "p5", terminal: "t12", tab: "t5", title: "zsh" },
    { pane: "p6", terminal: null, mod: "bakers", tab: "t6", title: "bakers" },
    { pane: "p7", terminal: null, mod: "other", tab: "t7", title: "other" },
  ];
  ticketTabs.leftoverCloser()();
  expect(runs()).toEqual([
    ["tab.close", { id: "t0" }],
    ["tab.close", { id: "t6" }],
  ]);
});

test("frontTicket is the selected ticket while its detail is in front", () => {
  space(tab("t0", "Tickets", 1), tab("t8", "1", 2));
  env.shared["bakers.selected"] = "SHOP-41";
  env.focused = { space: "s1", tab: "t0", pane: "p0" };
  expect(ticketTabs.frontTicket()).toBe(null); // Herdr's tabs are in front, whichever is active
  const center = findNode(env.layout, "center");
  center.active = "detail-project";
  expect(ticketTabs.frontTicket()).toBe(null);
  center.active = "detail-ticket";
  expect(ticketTabs.frontTicket()).toBe("SHOP-41");
  env.shared["bakers.selected"] = null;
  expect(ticketTabs.frontTicket()).toBe(null);
});

test("the closer closes the tabs Tickets and Projects of every space, one with a terminal stays", () => {
  env.spaces = [
    { id: "s1", name: "a", active: true, tabs: [tab("t0", "Tickets", 1), tab("t1", "1", 2)] },
    {
      id: "s2",
      name: "b",
      active: false,
      tabs: [tab("t2", "Projects", 1), tab("t3", "Tickets", 2)],
    },
    { id: "s3", name: "c", active: false, tabs: [tab("t4", "Tickets", 1)] },
  ];
  env.panes = [
    ...["t0", "t2", "t3"].map((t) => modPane(t)),
    { pane: "p1", terminal: "t12", tab: "t1", title: "zsh" },
    { pane: "p4", terminal: "t13", tab: "t4", title: "zsh" },
  ];
  ticketTabs.leftoverCloser()();
  expect(runs()).toEqual([
    ["tab.close", { id: "t0" }],
    // the space would end with its last tab
    ["tab.new", { space: "s2", focus: false }],
    ["tab.close", { id: "t2" }],
    ["tab.close", { id: "t3" }],
  ]);
});
