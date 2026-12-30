import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAnnouncementExcerpt } from "./announcementExcerpt.ts";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example";
const { firstImageUrl, uploadedCardImagePaths } = await import("./featureCard.ts");
const BASE = "https://db.example/storage/v1/object/public/profile-media/";

describe("featureCard", () => {
  it("取第一張圖片,沒有就是 null", () => {
    assert.equal(
      firstImageUrl("## 開頭\n![說明](https://a.example/1.png)\n\n![](https://a.example/2.png)"),
      "https://a.example/1.png",
    );
    assert.equal(firstImageUrl("看[這裡](/worlds)"), null);
  });

  it("摘要不含圖片語法", () => {
    assert.equal(buildAnnouncementExcerpt("前\n![說明](https://a.example/1.png)\n後"), "前 後");
  });

  it("只挑出站務上傳的圖片,不碰外部網址與別人的檔案", () => {
    const content = [
      `![a](${BASE}site/card-1-ab.png)`,
      `![b](${BASE}someone/avatar_path-1.png)`,
      `![c](${BASE}site/card-1/../../x.png)`,
      "![d](https://other.example/site/card-2.png)",
    ].join("\n");
    assert.deepEqual(uploadedCardImagePaths(content), ["site/card-1-ab.png"]);
  });
});
