import { test } from "node:test";
import assert from "node:assert/strict";
import { diffText, type DiffPart } from "./textDiff.ts";

const join = (parts: DiffPart[] | null, skip: DiffPart["kind"]) =>
  (parts ?? []).filter((p) => p.kind !== skip).map((p) => p.text).join("");

test("內容相同回傳 null,只有換行格式不同也算相同", () => {
  assert.equal(diffText("礦坑", "礦坑"), null);
  assert.equal(diffText("第一行\n第二行", "第一行\r\n第二行"), null);
});

test("同一行裡只標出改過的字詞", () => {
  const parts = diffText("礦坑建於三百年前,現在已經廢棄。", "礦坑建於五百年前,現在已經廢棄。");
  assert.equal(join(parts, "added"), "礦坑建於三百年前,現在已經廢棄。");
  assert.equal(join(parts, "removed"), "礦坑建於五百年前,現在已經廢棄。");
  assert.ok(parts?.some((p) => p.kind === "same" && p.text.includes("現在已經廢棄")));
});

test("新增一段時,原本的段落不算更動", () => {
  assert.deepEqual(diffText("第一段\n", "第一段\n第二段\n"), [
    { kind: "same", text: "第一段\n" },
    { kind: "added", text: "第二段\n" },
  ]);
});

test("整段重寫時不拆成零碎的字", () => {
  assert.deepEqual(diffText("廢棄多年的礦坑", "居民每天出海捕魚"), [
    { kind: "removed", text: "廢棄多年的礦坑" },
    { kind: "added", text: "居民每天出海捕魚" },
  ]);
});

test("前後相同的長段落會省略", () => {
  const long = "沒有變動的一行。\n".repeat(50);
  const parts = diffText(`開頭\n${long}`, `新開頭\n${long}`);
  assert.equal(parts?.at(-1)?.kind, "gap");
  assert.ok(join(parts, "gap").length < 100);
});

test("從空白寫起、整段清空", () => {
  assert.deepEqual(diffText("", "新內容"), [{ kind: "added", text: "新內容" }]);
  assert.deepEqual(diffText("舊內容", ""), [{ kind: "removed", text: "舊內容" }]);
});

test("很長又完全不同的內容不會卡住", () => {
  const make = (seed: string) => Array.from({ length: 20000 }, (_, i) => `${seed}${i * 7}`).join(" ");
  const start = Date.now();
  assert.ok(diffText(make("甲"), make("乙")));
  assert.ok(Date.now() - start < 5000);
});
