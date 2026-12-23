import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isInternalPath } from "./safePath.ts";

describe("isInternalPath", () => {
  it("接受站內路徑", () => {
    for (const value of [
      "/",
      "/dashboard",
      "/reset-password",
      "/dashboard/worlds/a?new=1#top",
      "/worlds/中文世界觀",
    ]) {
      assert.equal(isInternalPath(value), true, value);
    }
  });

  it("拒絕外部網址與非路徑", () => {
    for (const value of [
      "",
      "dashboard",
      "https://example.com",
      "//example.com",
      "/\\example.com",
      "/\t/example.com",
      "/\n/example.com",
      "/.//example.com",
      "javascript:alert(1)",
    ]) {
      assert.equal(isInternalPath(value), false, JSON.stringify(value));
    }
  });
});
