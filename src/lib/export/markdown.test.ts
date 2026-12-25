import { test } from "node:test";
import assert from "node:assert/strict";
import type { ExportedChapter, ExportedNode, WorldPart } from "./data.ts";
import { archiveName, buildArchive, type ArchiveInput } from "./markdown.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** 沒收錄的條目,任何檔案都不能出現它的 id。 */
const HIDDEN = uuid(999);
const jia = { name: "甲", username: "jia" };
const exportedAt = new Date("2026-12-24T17:30:00Z");

function node(n: number, overrides: Partial<ExportedNode> = {}): ExportedNode {
  return {
    id: uuid(n),
    slug: `slug-abc${n}`,
    title: `條目${n}`,
    node_type: "location",
    character_type: null,
    category_id: null,
    is_official: false,
    usage_permission: "open",
    visibility: "public",
    status: "approved",
    author: jia,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-02T00:00:00Z",
    content: "",
    map: null,
    fields: [],
    sections: [],
    timeline: [],
    links: [],
    ...overrides,
  };
}

function chapter(overrides: Partial<ExportedChapter> = {}): ExportedChapter {
  return {
    id: uuid(500),
    title: "序章",
    scope: "official",
    character_id: null,
    description: null,
    order_index: 0,
    year_start: null,
    year_start_month: null,
    year_start_day: null,
    year_end: null,
    year_end_month: null,
    year_end_day: null,
    steps: [],
    participants: [],
    submissions: [],
    ...overrides,
  };
}

function worldPart(overrides: Partial<WorldPart> = {}): WorldPart {
  return {
    world: {
      slug: "w",
      name: "測試:世界",
      tagline: null,
      description: null,
      owner: { name: "主辦", username: "host" },
      is_public: true,
      is_solo: false,
      pc_auto_approve: false,
      npc_auto_approve: false,
      member_items_open: false,
      unofficial_auto_publish: false,
      default_pc_quota: 3,
      story_timeline_year_start: null,
      story_timeline_year_end: null,
      social_links: {},
      created_at: "2026-01-01T00:00:00Z",
    },
    rules: [],
    categories: [],
    category_fields: [],
    character_fields: [],
    section_templates: [],
    map_layers: [],
    relationships: [],
    announcements: [],
    events: [],
    excluded: [],
    ...overrides,
  };
}

function build(input: Partial<ArchiveInput>) {
  const files = buildArchive({ world: worldPart(), nodes: [], chapters: [], exportedAt, ...input });
  return new Map(files.map((f) => [f.path, f.content]));
}

test("沒收錄的條目,id 不會留在任何檔案裡", () => {
  const files = build({
    world: worldPart({
      relationships: [
        { node_a_id: uuid(1), node_b_id: HIDDEN, label: "密謀", label_reverse: null, description: "機密說明", direction: "bi" },
        { node_a_id: uuid(1), node_b_id: uuid(2), label: "鄰居", label_reverse: null, description: null, direction: "bi" },
      ],
    }),
    nodes: [
      node(1, { content: "看 [[條目2]] 和 [[密室]]", links: [{ text: "條目2", target_id: uuid(2) }, { text: "密室", target_id: HIDDEN }] }),
      node(2),
    ],
    chapters: [
      chapter({
        steps: [{ order_index: 0, text: "段落文字", node_id: HIDDEN, pov_character_id: HIDDEN }],
        participants: [uuid(2), HIDDEN],
        submissions: [
          { kind: "group", character_id: null, is_own: true, content: "共同機密", author: jia },
          { kind: "character", character_id: HIDDEN, is_own: false, content: "別人的機密", author: jia },
          { kind: "character", character_id: HIDDEN, is_own: true, content: "我自己寫的", author: jia },
        ],
      }),
      chapter({ id: uuid(501), title: "隱藏角色的章節", scope: "character", character_id: HIDDEN }),
    ],
  });
  const all = [...files].map(([path, content]) => path + content).join("\n");
  assert.ok(!all.includes(HIDDEN));
  for (const secret of ["密謀", "機密說明", "共同機密", "別人的機密", "隱藏角色的章節"]) {
    assert.ok(!all.includes(secret), secret);
  }
  // 該留的有留:段落文字、自己的投稿、作者自己打在內文裡的名稱。
  assert.ok(all.includes("段落文字"));
  assert.ok(all.includes("我自己寫的"));
  assert.ok(files.get("條目/地點/條目1-g-abc1.md")!.includes("和 密室"));
});

test("收錄的 WikiLink 變成相對連結,圖片換成說明文字", () => {
  const files = build({
    world: worldPart({
      categories: [
        { id: "c", name: "王都/周邊", description: null, parent_id: null, accepts_submissions: true, order_index: 0 },
      ],
    }),
    nodes: [
      node(1, {
        content: `往 [[條目2]]\n{{image:${uuid(77)}}}`,
        links: [{ text: "條目2", target_id: uuid(2) }],
      }),
      node(2, { category_id: "c" }),
    ],
  });
  const page = files.get("條目/地點/條目1-g-abc1.md")!;
  assert.ok(files.has("條目/王都_周邊/條目2-g-abc2.md"));
  assert.ok(page.includes("往 [條目2](<../王都_周邊/條目2-g-abc2.md>)\n（圖片未收錄）"));
});

test("所有連結都指向 zip 裡真的有的檔案", () => {
  const files = build({
    world: worldPart({
      relationships: [
        { node_a_id: uuid(1), node_b_id: uuid(2), label: "師父", label_reverse: "徒弟", description: null, direction: "uni" },
      ],
    }),
    nodes: [
      node(1, { title: "A (一) [甲]", node_type: "character", character_type: "pc" }),
      node(2, { title: "A (一) [甲]", slug: "slug-abc1", node_type: "character" }),
    ],
    chapters: [chapter({ participants: [uuid(1), uuid(2)], steps: [{ order_index: 0, text: "x", node_id: uuid(1), pov_character_id: uuid(2) }] })],
  });
  let links = 0;
  for (const [path, content] of files) {
    for (const [, target] of content.matchAll(/\]\(<([^>]+)>\)/g)) {
      const resolved = new URL(target, `file:///${path}`).pathname.slice(1);
      assert.ok(files.has(decodeURIComponent(resolved)), `${path} → ${target}`);
      links++;
    }
  }
  assert.equal(links, 6);
});

test("單向關係在另一端標明方向", () => {
  const files = build({
    world: worldPart({
      relationships: [
        { node_a_id: uuid(1), node_b_id: uuid(2), label: "暗戀", label_reverse: null, description: null, direction: "uni" },
      ],
    }),
    nodes: [node(1), node(2)],
  });
  assert.ok(files.get("條目/地點/條目1-g-abc1.md")!.includes("- 暗戀：[條目2]"));
  assert.ok(files.get("條目/地點/條目2-g-abc2.md")!.includes("- 來自 [條目1](<條目1-g-abc1.md>)：暗戀"));
});

test("條目檔標明作者、授權、可見範圍和防雷", () => {
  const files = build({
    world: worldPart({
      character_fields: [
        { id: "f", label: "年齡", order_index: 0, field_type: "text", options: [], range_min: null, range_max: null, range_step: null, example_value: "", character_type: null },
      ],
    }),
    nodes: [
      node(1, {
        title: '引號"與: 冒號',
        node_type: "character",
        character_type: "npc",
        visibility: "staff",
        fields: [{ field_id: "f", value: "17" }, { field_id: "已刪除的欄位", value: "x" }],
        sections: [
          { title: "真相", content: "祕密", visibility: "staff", is_spoiler: true, author: { name: "主辦", username: "host" }, order_index: 0 },
        ],
        timeline: [
          { label: "出生", description: "雨夜", content: "", is_spoiler: false, order_index: 0, world_year: 1914, world_year_month: 3, world_year_day: null },
        ],
      }),
    ],
  });
  const page = [...files].find(([path]) => path.startsWith("條目/角色/"))![1];
  for (const expected of [
    '標題: "引號\\"與: 冒號"',
    '角色類型: "NPC"',
    '作者: "甲"',
    '授權: "開放所有人使用"',
    '可見範圍: "限主辦"',
    "**年齡：** 17",
    "## 真相\n\n> 限主辦・防雷・作者：主辦\n\n祕密",
    "### 1914.03　出生\n\n雨夜",
  ]) {
    assert.ok(page.includes(expected), expected);
  }
});

test("說明檔、清單和 JSON", () => {
  const files = build({
    world: worldPart({ excluded: [{ label: "作者沒有開放使用", count: 4 }] }),
    nodes: [node(1, { map: { layer_id: null, x: 0.5, y: 0.25 } })],
  });
  assert.ok(files.get("README.md")!.includes("匯出時間：2026-12-25 01:30（台灣時間）"));
  assert.ok(files.get("README.md")!.includes("- 作者沒有開放使用：4"));

  const manifest = JSON.parse(files.get("manifest.json")!);
  assert.equal(manifest.format, "heldendicht-export/1");
  assert.equal(manifest.counts.nodes, 1);
  assert.deepEqual(
    [...files.keys()].filter((p) => p !== "README.md" && p !== "manifest.json"),
    manifest.files,
  );
  assert.deepEqual(JSON.parse(files.get("data/map.json")!).markers, [
    { node_id: uuid(1), layer_id: null, x: 0.5, y: 0.25 },
  ]);
  assert.equal(JSON.parse(files.get("data/nodes.json")!)[0].file, "條目/地點/條目1-g-abc1.md");
});

test("zip 檔名用台灣日期,去掉不能用的符號", () => {
  assert.equal(archiveName("測試:世界", exportedAt), "測試_世界-20261225.zip");
});
