import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cropSuffix, parseImageCrop, visibleRect } from "./imageCrop.ts";
import { isOwnedStoragePath } from "./storagePath.ts";

describe("imageCrop", () => {
  it("寫進檔名後可以從路徑與簽名網址讀回來", () => {
    const path = `w1/banner-1735${cropSuffix({ x: 12.3, y: 100, zoom: 1.5 })}.jpg`;
    const expected = { x: 12.3, y: 100, zoom: 1.5 };
    assert.deepEqual(parseImageCrop(path), expected);
    assert.deepEqual(parseImageCrop(`https://a.example/sign/${path}?token=x.y`), expected);
    assert.equal(isOwnedStoragePath(path, "w1/banner-"), true);
  });

  it("沒設定過的圖片回傳 null", () => {
    assert.equal(parseImageCrop("w1/banner-1735.jpg"), null);
    assert.equal(parseImageCrop(null), null);
    assert.equal(cropSuffix(null), "");
  });

  it("超出範圍的數字會收回界線內,不是數字就拒絕", () => {
    assert.equal(cropSuffix({ x: -5, y: 999, zoom: 99 }), "-x0y1000z400");
    assert.equal(cropSuffix({ x: NaN, y: 0, zoom: 1 }), undefined);
    assert.equal(cropSuffix({ x: "1/../" as unknown as number, y: 0, zoom: 1 }), undefined);
  });

  it("算出框在原圖上的位置", () => {
    // 正方形原圖、2:1 的框、放大 2 倍、靠右下
    assert.deepEqual(visibleRect(1, { aspect: 2 }, { x: 100, y: 100, zoom: 2 }), {
      left: 0.5,
      top: 0.75,
      width: 0.5,
      height: 0.25,
    });
    // 只限制最大高度的框,遇到更扁的圖片時顯示整張
    assert.deepEqual(
      visibleRect(3, { aspect: 1.1, shrinkToImage: true }, { x: 50, y: 50, zoom: 1 }),
      { left: 0, top: 0, width: 1, height: 1 },
    );
  });
});
