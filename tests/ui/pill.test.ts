import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const { ownColors } = await import("../../mods/bakers/ui/tokens.js");
const { pill } = await import("../../mods/bakers/ui/components/pill.js");

beforeEach(reset);

test("review and done have their fill and ink, of the shown theme's mode", () => {
  for (const [background, own] of [
    ["#ffffff", ownColors.light],
    ["#17191d", ownColors.dark],
  ] as const) {
    env.theme = { background };
    for (const [tone, fill] of [
      ["review", own.state_review],
      ["done", own.state_done],
    ]) {
      const el: any = pill(tone, { tone, onClick: () => {} });
      expect(el.calls.bg).toEqual([fill]);
      expect(el.calls.border_color).toEqual([fill]);
      expect(el.calls.text_color).toEqual([own.state_ink]);
    }
  }
});

test("every other state stays outlined", () => {
  for (const tone of ["plan", "qualification", "cancelled", null, undefined]) {
    const el: any = pill("x", { tone });
    expect(el.calls.bg).toBeUndefined();
    expect(el.calls.text_color).toBeUndefined();
    expect(el.calls.border_color).toEqual(["border"]);
  }
});
