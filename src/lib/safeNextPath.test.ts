import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNextPath } from "./safeNextPath.ts";

test("後台底下的路徑原樣保留", () => {
  assert.equal(safeNextPath("/dashboard/worlds/a/events/1"), "/dashboard/worlds/a/events/1");
  assert.equal(safeNextPath("/dashboard/worlds/a?tab=1"), "/dashboard/worlds/a?tab=1");
});

test("小工具頁的路徑原樣保留", () => {
  assert.equal(safeNextPath("/tools/chat"), "/tools/chat");
});

test("意見反映頁原樣保留", () => {
  assert.equal(safeNextPath("/feedback"), "/feedback");
});

test("沒有帶、外部網址或離開後台的路徑都回到後台首頁", () => {
  for (const next of [
    undefined,
    null,
    "",
    "/",
    "/login",
    "/dashboardx/1",
    "https://evil.example/dashboard/",
    "//evil.example/dashboard/",
    "/\\evil.example",
    "/dashboard/../login",
    "/tools",
    "/feedbackx",
    "/feedback/../login",
    "/tools/../login",
    "/tools/%2e%2e//evil.example",
    "/dashboard/%2e%2e//evil.example",
    ["/dashboard/a"],
  ]) {
    assert.equal(safeNextPath(next), "/dashboard");
  }
});
