import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { unwrapRelation, toRelationArray } from "./unwrapRelation.ts";

describe("unwrapRelation", () => {
  it("unwrapRelation 展開陣列第一筆或原樣回傳", () => {
    assert.deepEqual(unwrapRelation([{ id: 1 }, { id: 2 }]), { id: 1 });
    assert.equal(unwrapRelation([]), undefined);
    assert.deepEqual(unwrapRelation({ id: 3 }), { id: 3 });
    assert.equal(unwrapRelation(null), null);
    assert.equal(unwrapRelation(undefined), undefined);
  });

  it("toRelationArray 一律回傳陣列", () => {
    assert.deepEqual(toRelationArray([{ id: 1 }]), [{ id: 1 }]);
    assert.deepEqual(toRelationArray({ id: 2 }), [{ id: 2 }]);
    assert.deepEqual(toRelationArray(null), []);
    assert.deepEqual(toRelationArray(undefined), []);
  });
});
