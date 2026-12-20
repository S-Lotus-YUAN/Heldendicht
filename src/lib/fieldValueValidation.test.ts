import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildFieldValueSchema } from "./fieldValueValidation.ts";

describe("buildFieldValueSchema", () => {
  it("驗證 text 必填與選填長度限制", () => {
    const required = buildFieldValueSchema({
      label: "陣營",
      isRequired: true,
      fieldType: "text",
      options: [],
      rangeMin: null,
      rangeMax: null,
    });
    assert.equal(required.safeParse("  ").success, false);
    assert.equal(required.safeParse(" 黎明教團 ").success, true);

    const optionalShort = buildFieldValueSchema({
      label: "備註",
      isRequired: false,
      fieldType: "text",
      options: [],
      rangeMin: null,
      rangeMax: null,
      maxLen: 5,
    });
    assert.equal(optionalShort.safeParse("").success, true);
    assert.equal(optionalShort.safeParse("12345").success, true);
    assert.equal(optionalShort.safeParse("123456").success, false);
  });

  it("驗證 select 只能選清單內的選項", () => {
    const schema = buildFieldValueSchema({
      label: "職業",
      isRequired: true,
      fieldType: "select",
      options: ["戰士", "法師"],
      rangeMin: null,
      rangeMax: null,
    });
    assert.equal(schema.safeParse("戰士").success, true);
    assert.equal(schema.safeParse("").success, false);
    assert.equal(schema.safeParse("刺客").success, false);

    const optional = buildFieldValueSchema({
      label: "職業",
      isRequired: false,
      fieldType: "select",
      options: ["戰士"],
      rangeMin: null,
      rangeMax: null,
    });
    assert.equal(optional.safeParse("").success, true);
    assert.equal(optional.safeParse("偽造選項").success, false);
  });

  it("驗證 range 數值邊界", () => {
    const schema = buildFieldValueSchema({
      label: "力量",
      isRequired: true,
      fieldType: "range",
      options: [],
      rangeMin: 1,
      rangeMax: 10,
    });
    assert.equal(schema.safeParse("1").success, true);
    assert.equal(schema.safeParse("10").success, true);
    assert.equal(schema.safeParse("").success, true);
    assert.equal(schema.safeParse("0").success, false);
    assert.equal(schema.safeParse("11").success, false);
    assert.equal(schema.safeParse("abc").success, false);
    assert.equal(schema.safeParse("Infinity").success, false);
  });
});
