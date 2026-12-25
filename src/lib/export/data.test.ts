import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types.ts";
import {
  loadChapterPage,
  loadNodePage,
  loadWorldPart,
  NODES_PER_PAGE,
  takeWithinBytes,
  type ExportedNode,
} from "./data.ts";
import { ExportQueryError } from "./query.ts";

const WORLD = { id: "w", is_solo: false };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Record<string, unknown>;

/** 假的 PostgREST:支援匯出用到的 eq、gt、in、order、limit。 */
function fakeClient(tables: Record<string, Row[]>, failOn = "") {
  return createClient<Database>("http://localhost", "anon", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const table = url.pathname.split("/").pop() ?? "";
        if (table === failOn) return Response.json({ message: "timeout" }, { status: 500 });
        let rows = tables[table] ?? [];
        for (const [key, filter] of url.searchParams) {
          if (["select", "order", "limit"].includes(key) || key.includes(".")) continue;
          const [, op, value] = /^(\w+)\.(.*)$/.exec(filter)!;
          const values = value.replace(/^\(|\)$/g, "").split(",");
          rows = rows.filter((r) =>
            op === "gt" ? String(r[key]) > value : r[key] === undefined || values.includes(String(r[key])),
          );
        }
        const key = url.searchParams.get("order")?.split(".")[0] ?? "id";
        rows = [...rows].sort((a, b) => (String(a[key]) < String(b[key]) ? -1 : 1));
        const single = new Headers(init?.headers).get("accept")?.includes("object");
        if (single) return Response.json(rows[0]);
        return Response.json(rows.slice(0, Number(url.searchParams.get("limit"))));
      },
    },
  });
}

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
    const page = await loadNodePage(client, WORLD, "me", after, maxBytes);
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
