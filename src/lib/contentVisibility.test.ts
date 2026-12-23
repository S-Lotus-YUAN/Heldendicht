import { test } from "node:test";
import assert from "node:assert/strict";
import { describeVisibility, parseVisibility, visibilityOptions } from "./contentVisibility.ts";

const base = { isAuthor: false, isStaff: false, isSolo: false };

test("作者可以選全部範圍", () => {
  assert.deepEqual(visibilityOptions({ ...base, current: "staff", isAuthor: true }), [
    "public",
    "members",
    "selected",
    "staff",
  ]);
});

test("主辦對別人的內容只能收窄", () => {
  assert.deepEqual(visibilityOptions({ ...base, current: "members", isStaff: true }), ["members", "staff"]);
  assert.deepEqual(visibilityOptions({ ...base, current: "selected", isStaff: true }), ["selected", "staff"]);
  assert.deepEqual(visibilityOptions({ ...base, current: "staff", isStaff: true }), []);
});

test("一般成員不能改別人的內容", () => {
  assert.deepEqual(visibilityOptions({ ...base, current: "public" }), []);
});

test("個人創作只有公開和只有我", () => {
  assert.deepEqual(visibilityOptions({ ...base, current: "public", isAuthor: true, isStaff: true, isSolo: true }), [
    "public",
    "staff",
  ]);
});

test("限主辦的區塊連條目建立者都看不到,條目本身則看得到", () => {
  assert.match(describeVisibility("staff", "section", false), /條目建立者也看不到/);
  assert.doesNotMatch(describeVisibility("staff", "node", false), /看不到/);
});

test("不認得的值當成公開", () => {
  assert.equal(parseVisibility("everyone"), "public");
  assert.equal(parseVisibility("staff"), "staff");
});
