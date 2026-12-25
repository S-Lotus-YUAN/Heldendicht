import { test } from "node:test";
import assert from "node:assert/strict";
import { pickReviewVersions, type RevisionRow } from "./reviewVersions.ts";

const rev = (created_at: string, content: string, editor_id = "甲", title = "霧湖"): RevisionRow => ({
  created_at,
  content,
  editor_id,
  title,
});
const cur = (content: string, title = "霧湖") => ({ title, content });

test("上次審核後送出、之後又改了:對比送審當下,不是現在", () => {
  // 10:00 審核通過(內容 A);10:05 乙改成 B,送審;10:10 甲改成 C(待審期間)
  const result = pickReviewVersions({
    current: cur("C"),
    reviewedAt: "2026-12-25T10:00:00Z",
    submittedAt: "2026-12-25T10:05:00Z",
    revisions: [
      rev("2026-12-25T10:05:00Z", "A", "乙"), // 送審那筆:舊內容 A
      rev("2026-12-25T10:10:00Z", "B", "甲"), // 待審期間:舊內容 B
    ],
  });
  assert.equal(result.target.content, "B");
  assert.equal(result.baseline?.content, "A");
  assert.deepEqual(result.editorIds, ["乙"]);
});

test("上次審核後沒有修改:前後相同", () => {
  const result = pickReviewVersions({
    current: cur("A"),
    reviewedAt: "2026-12-25T10:00:00Z",
    submittedAt: "2026-12-25T10:05:00Z",
    revisions: [],
  });
  assert.equal(result.baseline?.content, "A");
  assert.equal(result.target.content, "A");
  assert.deepEqual(result.editorIds, []);
});

test("佔位條目補完後第一次送審:前是空白的佔位條目", () => {
  // 10:00 乙補完(舊內容是空白的佔位條目),10:00 送審
  const result = pickReviewVersions({
    current: cur("乙寫的內容"),
    reviewedAt: null,
    submittedAt: "2026-12-25T10:00:00Z",
    revisions: [rev("2026-12-25T10:00:00Z", "", "乙")],
  });
  assert.deepEqual(result.baseline, cur("", "霧湖"));
  assert.equal(result.target.content, "乙寫的內容");
  assert.deepEqual(result.editorIds, ["乙"]);
});

test("第一次送審又沒有任何修改:沒有前可以比對", () => {
  const result = pickReviewVersions({
    current: cur("新條目"),
    reviewedAt: null,
    submittedAt: "2026-12-25T10:00:00Z",
    revisions: [],
  });
  assert.equal(result.baseline, null);
  assert.equal(result.target.content, "新條目");
});

test("第一次送審後待審期間才修改:前沒有可比的版本,後是送審當下", () => {
  const result = pickReviewVersions({
    current: cur("改過的"),
    reviewedAt: null,
    submittedAt: "2026-12-25T10:00:00Z",
    revisions: [rev("2026-12-25T10:30:00Z", "送審的內容")],
  });
  assert.equal(result.baseline, null);
  assert.equal(result.target.content, "送審的內容");
  assert.deepEqual(result.editorIds, []);
});

test("沒有送審時間(舊資料):後就是現在的內容", () => {
  const result = pickReviewVersions({
    current: cur("現在"),
    reviewedAt: "2026-12-25T10:00:00Z",
    submittedAt: null,
    revisions: [rev("2026-12-25T11:00:00Z", "上次審核的")],
  });
  assert.equal(result.target.content, "現在");
  assert.equal(result.baseline?.content, "上次審核的");
});
