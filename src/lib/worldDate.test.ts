import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  worldDateValue,
  formatWorldDate,
  formatWorldDateRange,
} from "./worldDate.ts";

describe("worldDate", () => {
  it("worldDateValue 保持同一年內月日順序且不跨年", () => {
    const y = worldDateValue(1914);
    const ym = worldDateValue(1914, 3);
    const ymd = worldDateValue(1914, 3, 15);
    const nextY = worldDateValue(1915);

    assert.equal(y, 1914);
    assert.ok(y < ym);
    assert.ok(ym < ymd);
    assert.ok(ymd < nextY);
    assert.ok(worldDateValue(-500, 12, 31) < worldDateValue(-499, 1, 1));
  });

  it("formatWorldDate 依填寫精度格式化", () => {
    assert.equal(formatWorldDate(1914), "1914");
    assert.equal(formatWorldDate(1914, 3), "1914.03");
    assert.equal(formatWorldDate(1914, 3, 1), "1914.03.01");
    assert.equal(formatWorldDate(1914, null, 5), "1914");
  });

  it("formatWorldDateRange 處理無起始日、單日與區間", () => {
    assert.equal(formatWorldDateRange(null), null);
    assert.equal(formatWorldDateRange(1914, 5), "1914.05");
    assert.equal(
      formatWorldDateRange(1914, 5, 1, 1918, 11, 11),
      "1914.05.01 ~ 1918.11.11",
    );
  });
});
