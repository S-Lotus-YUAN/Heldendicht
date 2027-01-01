import { test } from "node:test";
import assert from "node:assert/strict";
import { stageAt, startIndex } from "./scene.ts";

const line = (characterId: string | null, actId = "a1", kind = "say" as const) => ({
  actId,
  characterId,
  kind: characterId ? kind : ("narration" as const),
});

test("角色佔住固定位置,第三人換掉比較久沒開口的", () => {
  const lines = [line("甲"), line("乙"), line("甲"), line("丙")];
  assert.deepEqual(stageAt(lines, 2), { slots: ["甲", "乙"], activeId: "甲" });
  assert.deepEqual(stageAt(lines, 3), { slots: ["甲", "丙"], activeId: "丙" });
});

test("旁白時沒有人亮起,台上的人還在", () => {
  assert.deepEqual(stageAt([line("甲"), line(null)], 1), { slots: ["甲", null], activeId: null });
});

test("換幕清空台面", () => {
  const lines = [line("甲"), line("乙", "a2")];
  assert.deepEqual(stageAt(lines, 1), { slots: ["乙", null], activeId: "乙" });
});

test("從最新一幕的第一句開始", () => {
  assert.equal(startIndex([]), 0);
  assert.equal(startIndex([line("甲"), line("乙", "a2"), line("甲", "a2")]), 1);
});
