import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addFamilyRelation,
  detectFamilyRelations,
  parseDraft,
  swapFamilyRelation,
  type FamilyRelation,
} from "./relations.ts";

const row = (label: string | null, labelReverse: string | null = null) => ({
  aId: "A",
  bId: "B",
  label,
  labelReverse,
});
const detect = (label: string | null, labelReverse: string | null = null) =>
  detectFamilyRelations([row(label, labelReverse)]).relations[0];

const bParentOfA: FamilyRelation = { type: "parent", a: "B", b: "A", dashed: false };
const aParentOfB: FamilyRelation = { type: "parent", a: "A", b: "B", dashed: false };

describe("從關係線判斷親屬", () => {
  it("稱呼的意思是「B 是 A 的什麼人」", () => {
    assert.deepEqual(detect("父親"), bParentOfA);
    assert.deepEqual(detect("長女"), aParentOfB);
    assert.deepEqual(detect("母子"), aParentOfB);
  });

  it("只有反向稱呼時也讀得出來", () => {
    assert.deepEqual(detect(null, "兒子"), bParentOfA);
    assert.deepEqual(detect("最重要的人", "母親"), aParentOfB);
  });

  it("收養、義親、前任畫成虛線", () => {
    assert.deepEqual(detect("養父"), { ...bParentOfA, dashed: true });
    assert.equal(detect("前妻").dashed, true);
    assert.equal(detect("亡妻").dashed, false);
    assert.deepEqual(detect("義兄"), { type: "sibling", a: "A", b: "B", dashed: true });
  });

  it("一個稱呼寫了好幾種身分時,取第一個親屬", () => {
    assert.deepEqual(detect("導師/父親"), bParentOfA);
    assert.equal(detect("青梅竹馬、妻子").type, "spouse");
  });

  it("字面像親屬但不是的不會誤判", () => {
    for (const label of ["師父", "徒弟", "學徒", "師兄", "朋友", "上司", "女王", "戀人", "", null]) {
      const { relations, unplaced } = detectFamilyRelations([row(label)]);
      assert.deepEqual([label, relations.length, unplaced.length], [label, 0, 0]);
    }
  });

  it("缺中間人或有歧義的親屬另外列出", () => {
    for (const label of ["祖父", "叔叔", "表妹", "大哥"]) {
      assert.equal(detectFamilyRelations([row(label)]).unplaced.length, 1, label);
    }
  });

  it("互相矛盾的親子關係只收第一條,其餘列出來", () => {
    const { relations, unplaced } = detectFamilyRelations([row("父親"), row("兒子")]);
    assert.deepEqual(relations, [bParentOfA]);
    assert.equal(unplaced.length, 1);
  });
});

describe("編輯關係", () => {
  const chain: FamilyRelation[] = [
    { type: "parent", a: "1", b: "2", dashed: false },
    { type: "parent", a: "2", b: "3", dashed: false },
  ];

  it("不能讓晚輩變成自己長輩的父母", () => {
    assert.equal(addFamilyRelation(chain, { type: "parent", a: "3", b: "1", dashed: false }), null);
    assert.equal(addFamilyRelation(chain, { type: "spouse", a: "1", b: "1", dashed: false }), null);
  });

  it("重複加入同一種關係只會更新,不會變兩條", () => {
    const next = addFamilyRelation(
      [{ type: "spouse", a: "1", b: "2", dashed: false }],
      { type: "spouse", a: "2", b: "1", dashed: true },
    );
    assert.deepEqual(next, [{ type: "spouse", a: "2", b: "1", dashed: true }]);
  });

  it("對調親子方向", () => {
    assert.deepEqual(swapFamilyRelation(chain, 0)?.[0], { type: "parent", a: "2", b: "1", dashed: false });
    const withGrandparent = [...chain, { type: "parent" as const, a: "1", b: "3", dashed: false }];
    assert.equal(swapFamilyRelation(withGrandparent, 2), null);
  });
});

describe("讀回草稿", () => {
  it("略過已經看不到的角色與壞掉的資料", () => {
    const raw = JSON.stringify({
      title: "測試",
      custom: [{ id: "c1", name: "無名氏" }],
      relations: [
        { type: "parent", a: "c1", b: "known", dashed: false },
        { type: "parent", a: "gone", b: "known", dashed: false },
        { type: "??", a: "c1", b: "known", dashed: false },
      ],
    });
    const draft = parseDraft(raw, new Set(["known"]));
    assert.deepEqual(draft?.relations, [{ type: "parent", a: "c1", b: "known", dashed: false }]);
    assert.equal(parseDraft("{壞掉", new Set()), null);
    assert.equal(parseDraft("{}", new Set()), null);
    assert.equal(parseDraft(null, new Set()), null);
  });
});
