import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isHttpUrl,
  isSocialIconPath,
  parseCustomSocialLinks,
  parseSocialIcons,
  parseSocialLinks,
  parseWorldSocialLinks,
  resolveWorldSocialHref,
} from "./socialLinks.ts";

describe("socialLinks", () => {
  it("isHttpUrl 只允許 http/https 協定", () => {
    assert.equal(isHttpUrl("https://example.com"), true);
    assert.equal(isHttpUrl("HTTP://example.com"), true);
    assert.equal(isHttpUrl("javascript:alert(1)"), false);
    assert.equal(isHttpUrl("data:text/html,hi"), false);
    assert.equal(isHttpUrl("ftp://example.com"), false);
  });

  it("parseSocialLinks 會過濾危險協定並允許合法 Discord ID", () => {
    const parsed = parseSocialLinks({
      x: " https://x.com/test ",
      instagram: "javascript:alert(1)",
      discord: "player_1234",
      other: "   ",
      unknownKey: "https://evil.com",
    });

    assert.deepEqual(parsed, {
      x: "https://x.com/test",
      discord: "player_1234",
    });

    assert.deepEqual(parseSocialLinks({ discord: "has space" }), {});
    assert.deepEqual(parseSocialLinks({ discord: "<script>" }), {});
    assert.deepEqual(parseSocialLinks(null), {});
  });

  it("parseWorldSocialLinks 與 resolveWorldSocialHref 處理 Instagram 帳號與網址", () => {
    const parsed = parseWorldSocialLinks({
      discord: "https://discord.gg/abc",
      instagram: "@my_world.official",
      facebook: "ftp://bad.example",
      website: "https://example.com",
    });

    assert.deepEqual(parsed, {
      discord: "https://discord.gg/abc",
      instagram: "@my_world.official",
      website: "https://example.com",
    });

    assert.equal(
      resolveWorldSocialHref("instagram", "@my_world.official"),
      "https://instagram.com/my_world.official",
    );
    assert.equal(
      resolveWorldSocialHref("instagram", "https://instagram.com/custom"),
      "https://instagram.com/custom",
    );
    assert.equal(resolveWorldSocialHref("discord", "not-a-url"), null);
  });
});

describe("customSocialLinks", () => {
  it("parseCustomSocialLinks 只保留合法的自訂連結與圖示路徑", () => {
    const parsed = parseCustomSocialLinks({
      x: "https://x.com/test",
      custom: [
        { label: " 我的商店 ", url: "https://shop.example", icon: "abc-123/social-icon-1700000000000.png" },
        { label: "壞圖示", url: "https://ok.example", icon: "../someone-else/avatar_path-1.png" },
        { label: "危險", url: "javascript:alert(1)" },
        { label: "", url: "https://empty-label.example" },
        "not an object",
      ],
    });

    assert.deepEqual(parsed, [
      { label: "我的商店", url: "https://shop.example", icon: "abc-123/social-icon-1700000000000.png" },
      { label: "壞圖示", url: "https://ok.example" },
    ]);
    assert.deepEqual(parseCustomSocialLinks({ x: "https://x.com/a" }), []);
    assert.deepEqual(parseCustomSocialLinks(null), []);
  });

  it("parseSocialLinks 不會把 custom 陣列當成平台連結,並支援新增的平台", () => {
    assert.deepEqual(
      parseSocialLinks({ threads: "https://www.threads.net/@a", custom: [{ label: "a", url: "https://a" }] }),
      { threads: "https://www.threads.net/@a" },
    );
  });

  it("isSocialIconPath 拒絕路徑遍歷與非圖片副檔名", () => {
    assert.equal(isSocialIconPath("u1/social-icon-1.webp"), true);
    assert.equal(isSocialIconPath("u1/../social-icon-1.webp"), false);
    assert.equal(isSocialIconPath("u1/social-icon-1.svg"), false);
    assert.equal(isSocialIconPath("u1/avatar_path-1.png"), false);
  });
});

describe("socialIcons", () => {
  it("parseSocialIcons 只保留已知平台且格式正確的圖示路徑", () => {
    assert.deepEqual(
      parseSocialIcons({
        x: "https://x.com/a",
        icons: {
          x: "u1/social-icon-1.png",
          instagram: "u1/avatar_path-1.png",
          unknown: "u1/social-icon-2.png",
        },
      }),
      { x: "u1/social-icon-1.png" },
    );
    assert.deepEqual(parseSocialIcons({ icons: ["u1/social-icon-1.png"] }), {});
    assert.deepEqual(parseSocialIcons(null), {});
  });
});
