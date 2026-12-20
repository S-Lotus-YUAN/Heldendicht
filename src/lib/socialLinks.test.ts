import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isHttpUrl,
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
