import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fromTaipeiDatetimeLocalValue,
  toTaipeiDatetimeLocalValue,
} from "./taipeiTime.ts";

describe("taipeiTime", () => {
  it("datetime-local (UTC+8) 與 UTC ISO 雙向轉換一致", () => {
    const local = "2026-05-01T09:30";
    const iso = fromTaipeiDatetimeLocalValue(local);
    assert.equal(iso, "2026-05-01T01:30:00.000Z");
    assert.equal(toTaipeiDatetimeLocalValue(iso), local);
  });

  it("跨日時能正確處理 UTC+8 偏移", () => {
    const local = "2026-05-01T02:15";
    const iso = fromTaipeiDatetimeLocalValue(local);
    assert.equal(iso, "2026-04-30T18:15:00.000Z");
    assert.equal(toTaipeiDatetimeLocalValue(iso), local);
  });
});
