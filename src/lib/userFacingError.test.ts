import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { userFacingError } from "./userFacingError.ts";

describe("userFacingError", () => {
  it("顯示資料庫自訂的提示", () => {
    assert.equal(userFacingError({ code: "P0001", message: "名額已滿" }, "失敗"), "名額已滿");
  });

  it("其他錯誤只回通用訊息", () => {
    const error = { code: "23514", message: 'violates check constraint "x_check"' };
    assert.equal(userFacingError(error, "失敗"), "失敗");
    assert.equal(userFacingError({ message: "fetch failed" }, "失敗"), "失敗");
  });
});
