// core/watch: what happened to the labelled terminals between two looks: started, ended or stopped.
import { describe, expect, test } from "bun:test";
import "../harness";

const { observe }: any = await import("../../mods/bakers/core/watch.js");

for (const label of ["bakers.ticket", "bakers.thread"])
  describe(label, () => {
    const live = (address: string, id: string, o: any = {}) => ({
      address,
      state: "live",
      labels: { [label]: id },
      ...o,
    });
    const working = (address: string, id = "SHOP-1") => live(address, id, { status: "working" });
    const vps = (layout: string) => [
      { name: null, layout: "ready" },
      { name: "vps", layout },
    ];

    /** The events of each look, one after the other; the first is taken 5 times, until a machine's
     *  terminals are no longer only remembered. */
    function looks(...list: { terminals: any[]; machines?: any[] }[]) {
      const first = Array(4).fill(list[0]);
      const events = freshLooks(...first, ...list);
      expect(events.slice(0, 4).flat()).toEqual([]);
      return events.slice(4);
    }

    /** The events of each look from the window's very first on. */
    function freshLooks(...list: { terminals: any[]; machines?: any[] }[]) {
      let seen: any = null;
      return list.map(({ terminals, machines = [] }) => {
        const looked = observe(seen, terminals, machines, label);
        seen = looked.seen;
        return looked.events.map((e: any) => `${e.id} ${e.kind}`);
      });
    }

    test("the first look only remembers the runs", () => {
      const terminals = [working("t1"), working("t2", "SHOP-2")];
      expect(looks({ terminals }, { terminals })).toEqual([[], []]);
    });

    test("a labelled terminal that appears started", () => {
      const terminals = [working("t1")];
      expect(looks({ terminals: [] }, { terminals }, { terminals })).toEqual([
        [],
        ["SHOP-1 started"],
        [],
      ]);
    });

    test("a terminal that goes or is finished ended, once", () => {
      const before = { terminals: [working("t1")] };
      for (const terminals of [[], [{ ...working("t1"), state: "finished" }]])
        expect(looks(before, { terminals }, { terminals: [] })).toEqual([[], ["SHOP-1 ended"], []]);
    });

    for (const status of ["blocked", "done", "idle", null])
      test(`working to ${status} stopped`, () => {
        const terminals = [live("t1", "SHOP-1", { status })];
        expect(looks({ terminals: [working("t1")] }, { terminals }, { terminals })).toEqual([
          [],
          ["SHOP-1 stopped"],
          [],
        ]);
      });

    test("any other change of the status is no event", () => {
      const at = (status: string | null) => ({ terminals: [live("t1", "SHOP-1", { status })] });
      expect(looks(at("blocked"), at("working"))).toEqual([[], []]);
      expect(looks(at("done"), at("idle"))).toEqual([[], []]);
    });

    test("runs listed a moment after their machine became ready are only remembered", () => {
      const none = { terminals: [], machines: vps("ready") };
      const two = [working("t1"), working("vps/t2", "SHOP-2")];
      const all = { terminals: two, machines: vps("ready") };
      for (const late of [1, 4])
        expect(freshLooks(...Array(late).fill(none), all, all).flat()).toEqual([]);
      // from the sixth look on a run that appears started
      expect(freshLooks(...Array(5).fill(none), all).flat()).toEqual([
        "SHOP-1 started",
        "SHOP-2 started",
      ]);
    });

    test("each machine has its own first looks, counted only while it is ready", () => {
      const away = { terminals: [working("t1")], machines: vps("loading") };
      const none = { terminals: [working("t1")], machines: vps("ready") };
      const all = {
        terminals: [working("t1"), working("vps/t2", "SHOP-2")],
        machines: vps("ready"),
      };
      expect(freshLooks(...Array(9).fill(away), none, all).flat()).toEqual([]);
      // back after a disconnect it is compared at once
      const back = freshLooks(...Array(5).fill(none), away, away, all);
      expect(back.flat()).toEqual(["SHOP-2 started"]);
    });

    test("a remembered run that ends or stops in the first looks is still told", () => {
      const run = { terminals: [working("t1"), working("t2", "SHOP-2")] };
      const waits = { terminals: [live("t1", "SHOP-1", { status: "blocked" })] };
      expect(freshLooks(run, waits)).toEqual([[], ["SHOP-1 stopped", "SHOP-2 ended"]]);
    });

    test("a machine that is ready for the first time only has its runs remembered", () => {
      const terminals = ["vps/t1", "vps/t2", "vps/t3"].map((a) => working(a));
      expect(
        looks(
          { terminals: [] },
          { terminals: [], machines: vps("loading") },
          { terminals, machines: vps("ready") },
        ),
      ).toEqual([[], [], []]);
    });

    test("a machine that comes back is compared with what was remembered of it", () => {
      const before = [working("vps/t1", "SHOP-1"), working("vps/t2", "SHOP-2")];
      const after = [working("vps/t2", "SHOP-2"), working("vps/t3", "SHOP-3")];
      expect(
        looks(
          { terminals: before, machines: vps("ready") },
          { terminals: [], machines: vps("unavailable") },
          { terminals: [], machines: [] },
          { terminals: after, machines: vps("ready") },
        ),
      ).toEqual([[], [], [], ["SHOP-1 ended", "SHOP-3 started"]]);
    });

    test("a machine first seen without a run has its next one started", () => {
      expect(
        looks(
          { terminals: [], machines: vps("ready") },
          { terminals: [working("vps/t1")], machines: vps("ready") },
        ),
      ).toEqual([[], ["SHOP-1 started"]]);
    });

    test("runs whose terminals go just before their machine turns are remembered as they were", () => {
      const run = {
        terminals: [working("vps/t1"), working("vps/t2", "SHOP-2")],
        machines: vps("ready"),
      };
      const gone = { terminals: [], machines: vps("ready") };
      const away = { terminals: [], machines: vps("unavailable") };
      const ended = ["SHOP-1 ended", "SHOP-2 ended"];
      for (const wait of [1, 5]) {
        const drop = [run, ...Array(wait).fill(gone), away, away];
        const quiet = Array(wait + 1).fill([]);
        expect(looks(...drop, run)).toEqual([[], ended, ...quiet, []]);
        // one of them ended meanwhile
        const back = { terminals: [working("vps/t1")], machines: vps("ready") };
        expect(looks(...drop, back)).toEqual([[], ended, ...quiet, ["SHOP-2 ended"]]);
      }
    });

    test("a run that ended on a machine that stays ready is forgotten after 5 more looks", () => {
      const run = { terminals: [working("vps/t1")], machines: vps("ready") };
      const gone = { terminals: [], machines: vps("ready") };
      const away = { terminals: [], machines: vps("unavailable") };
      expect(looks(run, ...Array(6).fill(gone), away, gone)).toEqual([
        [],
        ["SHOP-1 ended"],
        ...Array(7).fill([]),
      ]);
      // back while the machine stayed ready: a start, also within those looks
      expect(looks(run, gone, run)).toEqual([[], ["SHOP-1 ended"], ["SHOP-1 started"]]);
    });

    test("this computer counts as ready unless Herdr says otherwise", () => {
      const terminals = [working("t1")];
      const loading = [{ name: null, layout: "loading" }];
      expect(
        looks({ terminals: [], machines: loading }, { terminals, machines: vps("ready") }),
      ).toEqual([[], []]);
      expect(looks({ terminals }, { terminals: [], machines: loading }, { terminals })).toEqual([
        [],
        [],
        [],
      ]);
    });

    test("a shell or a terminal without a label is no run", () => {
      const terminals = [
        { address: "t1", state: "live", status: "working", labels: { "bakers.exec": "SHOP-1" } },
        { address: "t2", state: "live", status: "working" },
      ];
      expect(looks({ terminals: [] }, { terminals }, { terminals: [] })).toEqual([[], [], []]);
    });

    test("an address taken over by another ticket's run ended one and started the other", () => {
      expect(
        looks({ terminals: [working("t1")] }, { terminals: [working("t1", "SHOP-2")] }),
      ).toEqual([[], ["SHOP-1 ended", "SHOP-2 started"]]);
    });

    test("a terminal with another label is none of its own", () => {
      const other = {
        address: "t1",
        state: "live",
        status: "working",
        labels: { other: "SHOP-1" },
      };
      expect(looks({ terminals: [] }, { terminals: [other] })).toEqual([[], []]);
    });
  });
