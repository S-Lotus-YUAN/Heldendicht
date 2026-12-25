import { test } from "node:test";
import assert from "node:assert/strict";
import { createPathAllocator, relativePath, safeName } from "./filename.ts";

test("不能用的符號換成底線,不會跳出資料夾", () => {
  assert.equal(safeName('王:"都"<a>|b?*'), "王__都__a__b__");
  assert.equal(safeName("../../etc/passwd"), "_.._etc_passwd");
  assert.equal(safeName(".."), "未命名");
  assert.equal(safeName(" 結尾有點. . "), "結尾有點");
  assert.equal(safeName("換\n行\t和\u202e方向"), "換行和方向");
});

test("空白和 Windows 保留名稱", () => {
  assert.equal(safeName("   "), "未命名");
  assert.equal(safeName("", "世界觀"), "世界觀");
  assert.equal(safeName("CON"), "_CON");
  assert.equal(safeName("nul.txt"), "_nul.txt");
  assert.equal(safeName("console"), "console");
});

test("太長的名稱照 bytes 截斷,不會切壞一個字", () => {
  const name = safeName("龍".repeat(200));
  assert.equal(name, "龍".repeat(60));
  assert.equal(safeName("😀".repeat(100)), "😀".repeat(45));
});

test("路徑重複時加編號,不分大小寫", () => {
  const allocate = createPathAllocator();
  assert.equal(allocate("條目", "Dragon", ".md"), "條目/Dragon.md");
  assert.equal(allocate("條目", "dragon", ".md"), "條目/dragon-2.md");
  assert.equal(allocate("條目", "DRAGON", ".md"), "條目/DRAGON-3.md");
  assert.equal(allocate("公告", "Dragon", ".md"), "公告/Dragon.md");
});

test("相對路徑", () => {
  assert.equal(relativePath("條目/角色/a.md", "條目/角色/b.md"), "b.md");
  assert.equal(relativePath("條目/角色/a.md", "條目/地點/b.md"), "../地點/b.md");
  assert.equal(relativePath("時間軸/01.md", "條目/地點/b.md"), "../條目/地點/b.md");
  assert.equal(relativePath("世界觀.md", "條目/地點/b.md"), "條目/地點/b.md");
});
