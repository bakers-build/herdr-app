// Row heights must never be guessed under what the chat draws: an under-guess cuts the row's last line.
// The drawn sizes below are measured from the app (2× screenshot of a 748 px reading column): prose
// 16 px with 26 px lines, a 10 px gap between paragraphs, 4 px between list items, list text 22 px in,
// a full-width character 16 px wide, inline code Menlo 8.4 px a character plus 4 px padding each side.
// The estimate.test.mjs cases that call rowHeight; the rest are in tests/core/markdown/measure.test.mjs.
import { test } from "node:test";
import { expect } from "bun:test";
import assert from "node:assert/strict";
import { markdownHeight, lineHeight } from "../../../mods/bakers/core/markdown/measure.js";
import { rowHeight, sizes } from "../../../mods/bakers/chat/presenter/estimate.js";
import * as legacy from "../../../mods/bakery/estimate.js";
import { TEXTS, ROWS } from "./rowgolden.texts.mjs";

const W = 748;

// Synthetic text, shaped like the cut reply: CJK with full-width punctuation, inline code, Latin words, a list.
const reply = [
  "目前還有兩個問題",
  "",
  "- 使用者在地圖外面放開手指時，程式可能收不到結束事件。要用 `on_pointer_cancel_out` 這類事件補上，讓拖動一定會停下。",
  "- 每張卡片寬度都不同，要先知道它們的實際位置，分隔線才放得準。",
  "",
  "範圍： 我建議先做上方的 card 列。左邊的 folder，系統自己已經能拖動排序（說明裡有寫）。",
  "",
  "要不要做？要的話，我等 build-bot 修完 Shift+Enter，再接著交給它。它熟 `grid.js`，也最能避開和設定畫面的衝突，順便補上測試。",
].join("\n");

test("text size: the default guesses as before; a smaller size is shorter but not under its own drawing", () => {
  assert.equal(markdownHeight(reply, W, null, 1), markdownHeight(reply, W));
  const small = markdownHeight(reply, W, null, 14 / 16),
    large = markdownHeight(reply, W, null, 18 / 16);
  assert.ok(small < markdownHeight(reply, W) && markdownHeight(reply, W) < large);
  // Full-width text at 14 px: 14 px characters on 23 px lines.
  const para = "目".repeat(120);
  assert.ok(
    markdownHeight(para, W, null, 14 / 16) >= Math.ceil(120 / Math.floor(W / 14)) * lineHeight(14),
  );
  assert.equal(
    rowHeight({ k: "assistant", text: reply }, W, false, 1),
    rowHeight({ k: "assistant", text: reply }, W),
  );
});

test("an assistant row is its text's guess plus 16", () => {
  assert.equal(rowHeight({ k: "assistant", text: reply }, W), markdownHeight(reply, W) + 16);
});

test('a user row with pictures counts the "N images" line under its text (4 px gap, an 11.5 px line)', () => {
  for (const text of ["hi", "", "目前還有兩個問題，使用者在地圖外面放開手指時。".repeat(4)]) {
    const plain = rowHeight({ k: "user", text }, W),
      with2 = rowHeight({ k: "user", text, images: 2 }, W);
    // gpui's line height is about 1.618 × the size: 18.6 px, counted 19.
    assert.equal(with2 - plain, 4 + 19, JSON.stringify(text));
  }
});

test("rowHeight and sizes equal estimate.js's over every rowgolden text at widths 360, 760, 1200 and zoom 1, 1.25", () => {
  const rows = [
    ...ROWS.map(([name, row]) => ({ id: name, ...row })),
    ...Object.entries(TEXTS).flatMap(([name, text]) => [
      { id: `${name} user`, k: "user", text },
      { id: `${name} user images`, k: "user", text, images: 3 },
      { id: `${name} note`, k: "user", from: "t2 docs-worker", text },
      { id: `${name} assistant`, k: "assistant", text },
    ]),
  ];
  const open = new Set(rows.filter((_r, i) => i % 2).map((r) => r.id));
  // The new side, kept once the legacy side is gone (Task 21): each row's closed and open height, then sizes.
  const seen = {};
  for (const width of [360, 760, 1200])
    for (const zoom of [1, 1.25])
      for (const k of [1, 14 / 16]) {
        const at = `${width} ${zoom} ${k}`;
        seen[at] = rows.map((row) => {
          const hs = [false, true].map((o) => {
            const h = rowHeight(row, width, o, k, zoom);
            assert.equal(h, legacy.rowHeight(row, width, o, k, zoom), `${row.id} ${o} ${at}`);
            return h;
          });
          return `${row.id}: ${hs.join(" ")}`;
        });
        const now = sizes(rows, width, open, k, zoom);
        assert.deepEqual(now, legacy.sizes(rows, width, open, k, zoom), at);
        seen[`sizes ${at}`] = now.join(" ");
      }
  seen.sizes = sizes(rows, 760).join(" ");
  assert.deepEqual(sizes(rows, 760), legacy.sizes(rows, 760));
  expect(seen).toMatchSnapshot();
});
