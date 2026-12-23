import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filterUuid } from "./postgrestFilter.ts";

describe("filterUuid", () => {
  it("接受 UUID", () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000001";
    assert.equal(filterUuid(id), id);
  });

  it("拒絕其他字串", () => {
    for (const value of ["", "abc", "aaaaaaaa-0000-4000-8000-000000000001,id.not.is.null"]) {
      assert.throws(() => filterUuid(value));
    }
  });
});
