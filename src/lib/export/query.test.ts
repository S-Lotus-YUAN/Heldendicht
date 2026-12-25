import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types.ts";
import { summarizeExport } from "./preview.ts";
import { ExportQueryError, fetchAllRows, loadExportIndex } from "./query.ts";

const WORLD = { id: "w", is_solo: false };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Record<string, unknown>;

/** 假的 PostgREST:照 key 排序、只回 key 之後的資料,而且每次最多回 maxRows 筆。 */
function fakeClient(tables: Record<string, Row[]>, { maxRows = 1000, failOn = "" } = {}) {
  const requests: string[] = [];
  const client = createClient<Database>("http://localhost", "anon", {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        const table = url.pathname.split("/").pop() ?? "";
        requests.push(table);
        if (table === failOn) {
          return Response.json({ message: "canceling statement due to statement timeout" }, { status: 500 });
        }
        const key = url.searchParams.get("order")?.split(".")[0] ?? "id";
        const after = url.searchParams.get(key)?.replace("gt.", "") ?? "";
        const limit = Math.min(Number(url.searchParams.get("limit")), maxRows);
        const rows = (tables[table] ?? [])
          .filter((r) => String(r[key]) > after)
          .sort((a, b) => (String(a[key]) < String(b[key]) ? -1 : 1));
        return Response.json(rows.slice(0, limit));
      },
    },
  });
  return { client, requests };
}

const member = (n: number, userId: string, role = "member") => ({
  id: uuid(n),
  world_id: "w",
  user_id: userId,
  role,
  status: "active",
});

const node = (n: number, overrides: Row = {}) => ({
  id: uuid(n),
  title: `條目 ${n}`,
  slug: `node-${n}`,
  node_type: "location",
  status: "approved",
  is_placeholder: false,
  visibility: "public",
  is_official: false,
  usage_permission: "open",
  creator_id: "jia",
  characters: null,
  ...overrides,
});

const TABLES = [
  "world_memberships",
  "node_usage_grants",
  "content_view_grants",
  "nodes",
  "node_sections",
  "node_attachments",
  "relationships",
  "story_chapters",
  "story_chapter_submissions",
];

test("超過單次查詢上限也不缺漏,上限比要求的筆數小也一樣", async () => {
  const nodes = Array.from({ length: 2503 }, (_, i) => node(i + 1));
  for (const maxRows of [1000, 300]) {
    const { client } = fakeClient({ world_memberships: [member(1, "bing")], nodes }, { maxRows });
    const result = await loadExportIndex(client, WORLD, "bing");
    assert.ok(result);
    assert.equal(new Set(result.index.nodes.map((n) => n.id)).size, 2503);
    assert.equal(result.index.nodes.length, 2503);
  }
});

test("任何一張表讀取失敗都會中止", async () => {
  for (const failOn of TABLES) {
    const { client } = fakeClient({ world_memberships: [member(1, "bing")] }, { failOn });
    await assert.rejects(loadExportIndex(client, WORLD, "bing"), ExportQueryError, failOn);
  }
});

test("讀到第二頁才失敗也會中止", async () => {
  let calls = 0;
  await assert.rejects(
    fetchAllRows<"id", { id: string }>("nodes", "id", async () => {
      calls += 1;
      return calls === 1
        ? { data: [{ id: "a" }], error: null }
        : { data: null, error: { message: "timeout" } };
    }),
    ExportQueryError,
  );
});

test("分頁沒有前進就中止,不會無限重讀", async () => {
  await assert.rejects(
    fetchAllRows<"id", { id: string }>("nodes", "id", async () => ({
      data: [{ id: "a" }],
      error: null,
    })),
    ExportQueryError,
  );
});

test("不是成員就不讀其他資料", async () => {
  const { client, requests } = fakeClient({ world_memberships: [], nodes: [node(1)] });
  assert.equal(await loadExportIndex(client, WORLD, "bing"), null);
  assert.deepEqual(requests, ["world_memberships"]);
});

test("預覽的數字與分組", async () => {
  const { client } = fakeClient({
    world_memberships: [member(1, "bing")],
    nodes: [
      node(1, { title: "官方", is_official: true, creator_id: "host" }),
      node(2, { title: "開放" }),
      node(3, { title: "未開放", node_type: "character", usage_permission: "closed", characters: { owner_id: "jia" } }),
      node(4, { title: "我的", creator_id: "host", usage_permission: "closed", node_type: "character", characters: [{ owner_id: "bing" }] }),
      node(5, { title: "空白", is_placeholder: true, status: "pending" }),
    ],
    node_sections: [
      { id: uuid(1), node_id: uuid(2), visibility: "public", created_by: "jia" },
      { id: uuid(2), node_id: uuid(2), visibility: "staff", created_by: "jia" },
      { id: uuid(3), node_id: uuid(3), visibility: "public", created_by: "jia" },
    ],
    node_attachments: [
      { id: uuid(1), node_id: uuid(2), visibility: "public", uploader_id: "jia", file_size: 2048 },
      { id: uuid(2), node_id: uuid(3), visibility: "public", uploader_id: "jia", file_size: 4096 },
    ],
    relationships: [
      { id: uuid(1), node_a_id: uuid(1), node_b_id: uuid(2), status: "active" },
      { id: uuid(2), node_a_id: uuid(1), node_b_id: uuid(3), status: "active" },
      { id: uuid(3), node_a_id: uuid(1), node_b_id: uuid(2), status: "revoked" },
    ],
    story_chapters: [
      {
        id: uuid(1),
        scope: "official",
        character_id: null,
        participants: [{ character_node_id: uuid(4) }, { character_node_id: uuid(3) }],
      },
      { id: uuid(2), scope: "character", character_id: uuid(3), participants: [] },
    ],
    story_chapter_submissions: [
      { id: uuid(1), chapter_id: uuid(1), status: "approved", character_node_id: uuid(4), submitted_by: "bing" },
      { id: uuid(2), chapter_id: uuid(1), status: "approved", character_node_id: null, submitted_by: "bing" },
      { id: uuid(3), chapter_id: uuid(1), status: "draft", character_node_id: uuid(4), submitted_by: "bing" },
    ],
  });
  const result = await loadExportIndex(client, WORLD, "bing");
  assert.ok(result);
  const preview = summarizeExport(result.index, result.ctx);

  const titles = (groups: typeof preview.included) =>
    groups.map((g) => [g.label, g.nodes.map((n) => n.title)]);
  assert.deepEqual(titles(preview.included), [
    ["官方條目", ["官方"]],
    ["你自己的條目", ["我的"]],
    ["作者開放所有人使用", ["開放"]],
  ]);
  assert.deepEqual(titles(preview.excluded), [
    ["作者沒有開放使用", ["未開放"]],
    ["還沒撰寫的空白條目", ["空白"]],
  ]);
  assert.equal(preview.includedCount, 3);
  assert.equal(preview.excludedCount, 2);
  assert.deepEqual(preview.sections, { included: 1, excluded: 1 });
  assert.deepEqual(preview.attachments, { included: 1, excluded: 0, bytes: 2048 });
  assert.deepEqual(preview.relationships, { included: 1, excluded: 1 });
  assert.deepEqual(preview.chapters, { included: 1, excluded: 1 });
  assert.deepEqual(preview.submissions, { included: 1, excluded: 1 });
});
