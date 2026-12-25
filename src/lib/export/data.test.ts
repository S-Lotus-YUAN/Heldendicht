import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadChapterPage,
  loadNodePage,
  loadSubmissionPage,
  loadSupplementPage,
  loadWorldPart,
  NODES_PER_PAGE,
  takeWithinBytes,
  type ExportedNode,
} from "./data.ts";
import { fakeClient, type Row } from "./fakeSupabase.ts";
import { ExportQueryError } from "./query.ts";

const WORLD = { id: "w", is_solo: false };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const member = { id: uuid(1), world_id: "w", user_id: "me", role: "member", status: "active" };
const profiles = [
  { id: "jia", display_name: "甲", username: "jia", email: "jia@example.com" },
  { id: "me", display_name: null, username: "me", email: "me@example.com" },
];

const node = (n: number, overrides: Row = {}): Row => ({
  id: uuid(n),
  title: `條目 ${n}`,
  slug: `node-${n}`,
  node_type: "location",
  category_id: null,
  status: "approved",
  is_placeholder: false,
  visibility: "public",
  is_official: false,
  usage_permission: "open",
  creator_id: "jia",
  content: "",
  map_layer_id: null,
  map_x: null,
  map_y: null,
  characters: null,
  category_field_values: [],
  character_field_values: [],
  ...overrides,
});

async function allNodes(client: ReturnType<typeof fakeClient>, maxBytes?: number) {
  const nodes: ExportedNode[] = [];
  let after: string | null = null;
  let pages = 0;
  do {
    const page = await loadNodePage(client, WORLD, "me", after, "world", maxBytes);
    assert.ok(page);
    nodes.push(...page.nodes);
    after = page.next;
    pages++;
  } while (after);
  return { nodes, pages };
}

test("條目分頁讀完,每個只出現一次,不收的不會出現", async () => {
  const total = NODES_PER_PAGE * 2 + 30;
  const nodes = Array.from({ length: total }, (_, i) =>
    node(i + 1, i % 3 === 0 ? { usage_permission: "closed" } : {}),
  );
  const client = fakeClient({ world_memberships: [member], nodes, profiles });
  const result = await allNodes(client);
  assert.deepEqual(
    result.nodes.map((n) => n.id),
    nodes.filter((n) => n.usage_permission === "open").map((n) => n.id),
  );
});

test("整頁都不收錄時,仍然會往下一頁讀", async () => {
  const nodes = Array.from({ length: NODES_PER_PAGE + 1 }, (_, i) =>
    node(i + 1, i < NODES_PER_PAGE ? { usage_permission: "closed" } : {}),
  );
  const client = fakeClient({ world_memberships: [member], nodes, profiles });
  assert.deepEqual((await allNodes(client)).nodes.map((n) => n.id), [uuid(NODES_PER_PAGE + 1)]);
});

test("超過大小上限就提早換頁,不會漏掉或重複", async () => {
  const nodes = Array.from({ length: 12 }, (_, i) => node(i + 1, { content: "字".repeat(1000) }));
  const client = fakeClient({ world_memberships: [member], nodes, profiles });
  const { nodes: read, pages } = await allNodes(client, 8000);
  assert.deepEqual(read.map((n) => n.id), nodes.map((n) => n.id));
  assert.ok(pages > 6);
});

test("單一條目超過上限時還是會給", () => {
  assert.deepEqual(takeWithinBytes(["很長".repeat(100), "b"], 10), ["很長".repeat(100)]);
  assert.deepEqual(takeWithinBytes([], 10), []);
});

test("底下的內容跟著條目走,不輸出使用者 id 和 email", async () => {
  const client = fakeClient({
    world_memberships: [member],
    nodes: [node(1), node(2, { usage_permission: "closed" })],
    profiles,
    node_sections: [
      { id: uuid(11), node_id: uuid(1), title: "公開", content: "看得到", visibility: "public", is_spoiler: false, created_by: "jia", order_index: 1 },
      { id: uuid(12), node_id: uuid(1), title: "限主辦", content: "不該出現", visibility: "staff", is_spoiler: false, created_by: "jia", order_index: 0 },
      { id: uuid(13), node_id: uuid(2), title: "別的條目", content: "不該出現", visibility: "public", is_spoiler: false, created_by: "jia", order_index: 0 },
    ],
    wikilinks: [{ id: uuid(21), source_node_id: uuid(1), target_node_id: uuid(2), raw_text: "條目 2" }],
  });
  const page = await loadNodePage(client, WORLD, "me", null);
  assert.ok(page);
  assert.deepEqual(page.nodes[0].sections.map((s) => s.title), ["公開"]);
  assert.deepEqual(page.nodes[0].author, { name: "甲", username: "jia" });
  const text = JSON.stringify(page);
  for (const secret of ["不該出現", "creator_id", "created_by", "@example.com"]) {
    assert.ok(!text.includes(secret), secret);
  }
});

test("章節裡指向未收錄條目的參照會清空", async () => {
  const chapter = { id: uuid(50), title: "序章", scope: "official", character_id: null, order_index: 0 };
  const submission = { chapter_id: uuid(50), status: "approved" };
  const client = fakeClient({
    world_memberships: [member],
    nodes: [
      node(1, { node_type: "character", characters: { owner_id: "jia" } }),
      node(2, { node_type: "character", usage_permission: "closed", characters: { owner_id: "jia" } }),
    ],
    profiles,
    story_chapters: [
      { ...chapter, participants: [{ character_node_id: uuid(1) }, { character_node_id: uuid(2) }] },
    ],
    story_steps: [
      { id: uuid(60), chapter_id: uuid(50), order_index: 0, custom_text: "段落", node_id: uuid(2), pov_character_id: uuid(1) },
    ],
    story_chapter_submissions: [
      { ...submission, id: uuid(70), character_node_id: uuid(1), submitted_by: "jia", content: "收錄" },
      { ...submission, id: uuid(71), character_node_id: uuid(2), submitted_by: "jia", content: "不收" },
      { ...submission, id: uuid(72), character_node_id: null, submitted_by: "jia", content: "共同的也不收" },
    ],
  });
  const page = await loadChapterPage(client, WORLD, "me", null);
  assert.ok(page);
  const [result] = page.chapters;
  assert.deepEqual(result.steps, [
    { order_index: 0, text: "段落", node_id: null, pov_character_id: uuid(1) },
  ]);
  assert.deepEqual(result.participants, [uuid(1)]);
  assert.deepEqual(result.submissions.map((s) => s.content), ["收錄"]);
  assert.ok(!JSON.stringify(page).includes(uuid(2)));
});

test("不是成員就不給資料", async () => {
  const client = fakeClient({ world_memberships: [], nodes: [node(1)], profiles });
  assert.equal(await loadWorldPart(client, WORLD, "me"), null);
  assert.equal(await loadNodePage(client, WORLD, "me", null), null);
  assert.equal(await loadChapterPage(client, WORLD, "me", null), null);
});

for (const table of ["nodes", "node_sections", "wikilinks", "profiles", "world_memberships"]) {
  test(`讀取 ${table} 失敗時整個中止,不給缺漏的資料`, async () => {
    const client = fakeClient({ world_memberships: [member], nodes: [node(1)], profiles }, table);
    await assert.rejects(loadNodePage(client, WORLD, "me", null), ExportQueryError);
  });
}

test("只匯出我的創作:別人寫的內容一律不出現", async () => {
  const section = { title: "區塊", visibility: "public", is_spoiler: false, order_index: 0 };
  const tables = {
    world_memberships: [{ ...member, role: "admin" }],
    worlds: [
      { id: "w", slug: "w", name: "世界", owner_id: "jia", description: "別人的介紹", banner_path: "w/banner-1.png", icon_path: null },
    ],
    world_rule_fields: [{ id: uuid(80), label: "規則", content: "別人的規則", order_index: 0 }],
    world_announcements: [
      { id: uuid(81), title: "公告", content: "別人的公告", author_id: "jia", created_at: "2026-01-01" },
    ],
    nodes: [
      node(1, { creator_id: "me", status: "pending", content: "我的條目" }),
      node(2, { title: "別人的條目標題", content: "別人的內文" }),
      node(3, { title: "沒補充過的標題", content: "別人的內文" }),
    ],
    profiles,
    node_sections: [
      { ...section, id: uuid(11), node_id: uuid(1), content: "我的區塊", created_by: "me" },
      { ...section, id: uuid(12), node_id: uuid(1), content: "別人加的區塊", created_by: "jia" },
      { ...section, id: uuid(13), node_id: uuid(2), content: "我的補充", created_by: "me" },
      { ...section, id: uuid(14), node_id: uuid(2), content: "別人的區塊", created_by: "jia" },
    ],
    story_chapters: [
      { id: uuid(50), title: "序章", scope: "official", character_id: null, creator_id: "jia", description: "別人的章節", order_index: 0, participants: [] },
    ],
    story_chapter_submissions: [
      { id: uuid(70), chapter: { title: "序章" }, character_node_id: null, status: "draft", submitted_by: null, updated_by: "me", content: "我的草稿", updated_at: "2026-01-01" },
      { id: uuid(71), chapter: { title: "序章" }, character_node_id: null, status: "approved", submitted_by: "jia", updated_by: "me", content: "別人的投稿", updated_at: "2026-01-01" },
    ],
  };
  const client = fakeClient(tables);
  const nodes = await loadNodePage(client, WORLD, "me", null, "mine");
  const supplements = await loadSupplementPage(client, WORLD, "me", null);
  const submissions = await loadSubmissionPage(client, WORLD, "me", null);
  const all = JSON.stringify([
    await loadWorldPart(client, WORLD, "me", "mine"),
    nodes,
    await loadChapterPage(client, WORLD, "me", null, "mine"),
    supplements?.supplements,
    submissions,
  ]);

  for (const text of ["我的條目", "我的區塊", "我的補充", "我的草稿", "別人的條目標題"]) {
    assert.ok(all.includes(text), text);
  }
  for (const text of ["別人的內文", "別人加的區塊", "別人的區塊", "別人的投稿", "別人的章節", "別人的介紹", "別人的規則", "別人的公告", "沒補充過的標題", "banner-1", uuid(2)]) {
    // 欄位名稱不算,只看內容;補充過的條目也不留 id。
    assert.ok(!all.replace(/"next":"[^"]*"/g, "").includes(text), text);
  }
  const last = supplements?.next ?? null;
  assert.deepEqual(await loadSupplementPage(client, WORLD, "me", last), { supplements: [], next: null });
  assert.equal(await loadSupplementPage(client, WORLD, "outsider", null), null);
  assert.equal(await loadSubmissionPage(client, WORLD, "outsider", null), null);
});
