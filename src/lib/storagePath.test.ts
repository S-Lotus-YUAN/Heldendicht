import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isOwnedStoragePath } from "./storagePath.ts";

describe("isOwnedStoragePath", () => {
  const prefix = "worlds/w1/nodes/n1/";

  it("接受合法的前綴與安全檔名", () => {
    assert.equal(isOwnedStoragePath(`${prefix}abc-123_DEF.png`, prefix), true);
    assert.equal(isOwnedStoragePath(`${prefix}file.webp`, prefix), true);
    assert.equal(isOwnedStoragePath(`${prefix}doc.pdf`, prefix), true);
  });

  it("拒絕路徑遍歷、額外層級與反斜線", () => {
    assert.equal(isOwnedStoragePath(`${prefix}../other/a.png`, prefix), false);
    assert.equal(isOwnedStoragePath(`${prefix}sub/a.png`, prefix), false);
    assert.equal(isOwnedStoragePath(`${prefix}a\\b.png`, prefix), false);
    assert.equal(isOwnedStoragePath("worlds/w2/nodes/n1/a.png", prefix), false);
  });

  it("拒絕空字串、非法前綴與不合規副檔名", () => {
    assert.equal(isOwnedStoragePath("", prefix), false);
    assert.equal(isOwnedStoragePath(`${prefix}a.png`, ""), false);
    assert.equal(isOwnedStoragePath("worlds/../a.png", "worlds/../"), false);
    assert.equal(isOwnedStoragePath("worlds/ w1/a.png", "worlds/ w1/"), false);
    assert.equal(isOwnedStoragePath(`${prefix}noext`, prefix), false);
    assert.equal(isOwnedStoragePath(`${prefix}upper.PNG`, prefix), false);
    assert.equal(isOwnedStoragePath(`${prefix}a.verylongext`, prefix), false);
  });
});
