import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseScript } from "./script.ts";
import { wrapText } from "./wrap.ts";
import { paginate, readableOn, safeScale, CHAT_WIDTH } from "./render.ts";
import { createSampleDoc, parseChatDoc } from "./types.ts";

// 全形字算 2、半形算 1,夠用來驗證換行規則。
const measure = (s: string) =>
  Array.from(s).reduce((sum, c) => sum + (c.codePointAt(0)! > 0xff ? 2 : 1), 0);

describe("parseScript", () => {
  it("半形全形冒號、旁白、括號與接續行", () => {
    assert.deepEqual(parseScript("甲\uff1a你到了嗎\n乙: 快了\n真的\n\n(十分鐘後)\n旁白\uff1a天黑了"), [
      { kind: "message", name: "甲", text: "你到了嗎" },
      { kind: "message", name: "乙", text: "快了\n真的" },
      { kind: "note", text: "十分鐘後" },
      { kind: "note", text: "天黑了" },
    ]);
  });

  it("時間、網址、句子裡的冒號不會被當成名字", () => {
    assert.deepEqual(parseScript("甲:走\n21:30 出發\nhttps://a.example\n他想了想\uff0c說\uff1a好"), [
      { kind: "message", name: "甲", text: "走\n21:30 出發\nhttps://a.example\n他想了想\uff0c說\uff1a好" },
    ]);
  });

  it("名字在一行、台詞在下一行也接得起來", () => {
    assert.deepEqual(parseScript("甲:\n早安"), [{ kind: "message", name: "甲", text: "早安" }]);
  });
});

describe("wrapText", () => {
  it("中文逐字換行,保留原本的換行", () => {
    assert.deepEqual(wrapText("一二三四五\n六", 6, measure), ["一二三", "四五", "六"]);
  });
  it("英文單字不拆開,太長的才拆", () => {
    assert.deepEqual(wrapText("hello world", 7, measure), ["hello", "world"]);
    assert.deepEqual(wrapText("abcdefghij", 4, measure), ["abcd", "efgh", "ij"]);
  });
  it("句號不會單獨掉到行首,上引號不會留在行尾", () => {
    assert.deepEqual(wrapText("一二三。四", 6, measure), ["一二三。", "四"]);
    assert.deepEqual(wrapText("一二「三四", 6, measure), ["一二", "「三四"]);
  });
  it("框比一個字還窄也不會卡住", () => {
    assert.deepEqual(wrapText("一二", 1, measure), ["一", "二"]);
  });
});

describe("paginate", () => {
  const block = (height: number) => ({ gap: 10, height });
  it("在訊息之間切開,不漏也不重複", () => {
    assert.deepEqual(paginate([block(40), block(40), block(40)], 100), [
      { from: 0, to: 2 },
      { from: 2, to: 3 },
    ]);
  });
  it("一則就超過一頁時自己一頁", () => {
    assert.deepEqual(paginate([block(500), block(40)], 100), [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
    ]);
  });
});

it("很長的圖會降倍率,不超過手機瀏覽器的 canvas 上限", () => {
  assert.equal(safeScale(600, 3), 3);
  for (const height of [5_000, 20_000, 100_000]) {
    const scale = safeScale(height, 3);
    assert.ok(height * scale <= 16_000);
    assert.ok(height * scale * CHAT_WIDTH * scale <= 16_000_001);
  }
});

it("深色底配白字、淺色底配黑字", () => {
  assert.equal(readableOn("#102030"), "#ffffff");
  assert.equal(readableOn("#ffe28a"), "#1a1a1a");
});

describe("parseChatDoc", () => {
  it("存檔可以原樣讀回來", () => {
    const doc = createSampleDoc();
    assert.deepEqual(parseChatDoc(JSON.stringify(doc)), doc);
  });
  it("壞掉的存檔回傳 null,對不上的部分丟掉", () => {
    assert.equal(parseChatDoc("{"), null);
    assert.equal(parseChatDoc('{"version":2}'), null);
    const doc = createSampleDoc();
    const orphan = { id: "x", kind: "message", speakerId: "沒有這個人", text: "嗨" };
    const remote = { ...doc.speakers[0], avatar: "https://a.example/x.png" };
    const parsed = parseChatDoc(
      JSON.stringify({ ...doc, speakers: [remote, doc.speakers[1]], items: [...doc.items, orphan] }),
    );
    assert.equal(parsed?.items.length, doc.items.length);
    assert.equal(parsed?.speakers[0].avatar, null);
  });
});
