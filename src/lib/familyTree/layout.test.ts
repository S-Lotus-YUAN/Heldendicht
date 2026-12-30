import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CARD_HEIGHT, CARD_WIDTH, layoutFamilyTree, type TreeLayout } from "./layout.ts";
import { addFamilyRelation, type FamilyRelation, type FamilyRelationType } from "./relations.ts";

const rel = (type: FamilyRelationType, a: string, b: string): FamilyRelation => ({
  type,
  a,
  b,
  dashed: false,
});
const at = (layout: TreeLayout, id: string) => layout.cards.find((c) => c.id === id)!;

function assertSound(layout: TreeLayout) {
  for (const [i, a] of layout.cards.entries()) {
    assert.ok(a.x >= 0 && a.x + CARD_WIDTH <= layout.width + 0.01, "超出左右邊界");
    assert.ok(a.y >= 0 && a.y + CARD_HEIGHT <= layout.height + 0.01, "超出上下邊界");
    for (const b of layout.cards.slice(i + 1)) {
      assert.ok(
        Math.abs(a.x - b.x) >= CARD_WIDTH - 0.01 || Math.abs(a.y - b.y) >= CARD_HEIGHT - 0.01,
        `${a.id} 和 ${b.id} 疊在一起`,
      );
    }
  }
  for (const line of layout.lines) assert.doesNotMatch(line.d, /NaN|undefined|Infinity/);
}

describe("家族樹排版", () => {
  it("沒有關係時是空的", () => {
    assert.deepEqual(layoutFamilyTree([]).cards, []);
  });

  it("父母同列置中,子女在下一列", () => {
    const layout = layoutFamilyTree([
      rel("spouse", "爸", "媽"),
      ...["甲", "乙", "丙"].flatMap((c) => [rel("parent", "爸", c), rel("parent", "媽", c)]),
    ]);
    assertSound(layout);
    assert.equal(at(layout, "爸").y, at(layout, "媽").y);
    assert.ok(at(layout, "甲").y > at(layout, "爸").y);
    const parents = (at(layout, "爸").x + at(layout, "媽").x) / 2;
    const xs = ["甲", "乙", "丙"].map((c) => at(layout, c).x);
    assert.ok(Math.abs(parents - (Math.min(...xs) + Math.max(...xs)) / 2) < 1);
  });

  describe("只登記一位父母的孩子", () => {
    const x = (relations: FamilyRelation[]) => {
      const layout = layoutFamilyTree(relations);
      assertSound(layout);
      const center = (id: string) => at(layout, id).x + CARD_WIDTH / 2;
      // 親子線的第一段:從父母那一列往下的直線起點。
      const starts = layout.lines.flatMap((l) => /^M([\d.]+) [\d.]+V[\d.]+$/.exec(l.d)?.[1] ?? []);
      const near = (value: number) => starts.some((s) => Math.abs(Number(s) - value) < 0.1);
      return { father: near(center("父")), middle: near((center("父") + center("母")) / 2) };
    };
    const couple = [rel("spouse", "父", "母"), rel("parent", "父", "甲"), rel("parent", "父", "乙")];

    it("有一位伴侶時,線從兩人中間往下", () => {
      assert.deepEqual(x(couple), { father: false, middle: true });
    });

    it("指定只屬於他,或伴侶是前任、不只一位時,線從他自己往下", () => {
      const own = { father: true, middle: false };
      assert.deepEqual(x(couple.map((r) => (r.type === "parent" ? { ...r, solo: true } : r))), own);
      assert.deepEqual(x(couple.map((r) => (r.type === "spouse" ? { ...r, dashed: true } : r))), own);
      assert.deepEqual(x([...couple, rel("spouse", "父", "妾")]), own);
    });
  });

  it("嫁娶進來的配偶跟對方同一代,對方的父母在正上一代", () => {
    const layout = layoutFamilyTree([
      rel("parent", "祖", "父"),
      rel("parent", "父", "子"),
      rel("spouse", "子", "媳"),
      rel("parent", "岳", "媳"),
    ]);
    assertSound(layout);
    assert.equal(at(layout, "子").y, at(layout, "媳").y);
    assert.equal(at(layout, "岳").y, at(layout, "父").y);
  });

  it("多個配偶時本人在中間", () => {
    const layout = layoutFamilyTree([rel("spouse", "王", "后"), rel("spouse", "王", "妃")]);
    assertSound(layout);
    const xs = ["后", "妃"].map((c) => at(layout, c).x);
    assert.ok(at(layout, "王").x > Math.min(...xs) && at(layout, "王").x < Math.max(...xs));
  });

  it("手足排在各自的兄弟姊妹旁邊,不會跑到配偶那一側", () => {
    const layout = layoutFamilyTree([
      rel("spouse", "夫", "妻"),
      rel("sibling", "夫", "夫兄"),
      rel("sibling", "妻", "妻弟"),
    ]);
    assertSound(layout);
    const order = layout.cards.toSorted((a, b) => a.x - b.x).map((c) => c.id).join("");
    assert.ok(layout.width < 4 * CARD_WIDTH + 200, "手足離太遠");
    assert.ok(["夫兄夫妻妻弟", "妻弟妻夫夫兄"].includes(order), order);
  });

  it("手足的橫線會拱過別人的親子線", () => {
    const layout = layoutFamilyTree([
      rel("spouse", "兄", "妻"),
      rel("spouse", "妻", "弟"),
      rel("sibling", "兄", "弟"),
      rel("parent", "岳父", "妻"),
    ]);
    assertSound(layout);
    assert.ok(layout.lines.some((line) => line.d.includes("C")));
  });

  it("沒有關聯的家族分開,不會疊在一起", () => {
    assertSound(layoutFamilyTree([rel("spouse", "1", "2"), rel("parent", "3", "4")]));
  });

  it("跟自己的長輩結婚也畫得出來", () => {
    assertSound(layoutFamilyTree([rel("parent", "母", "子"), rel("spouse", "母", "子")]));
  });

  it("隨機產生的複雜家族都不會重疊或算壞", () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const types: FamilyRelationType[] = ["parent", "parent", "parent", "spouse", "sibling"];
    for (let round = 0; round < 200; round++) {
      let relations: FamilyRelation[] = [];
      const people = 3 + random(25);
      for (let i = 0; i < people * 1.3; i++) {
        const added = rel(types[random(5)], `p${random(people)}`, `p${random(people)}`);
        relations = addFamilyRelation(relations, added) ?? relations;
      }
      const layout = layoutFamilyTree(relations);
      assertSound(layout);
      for (const r of relations) {
        if (r.type === "parent") assert.ok(at(layout, r.a).y < at(layout, r.b).y);
      }
    }
  });
});
