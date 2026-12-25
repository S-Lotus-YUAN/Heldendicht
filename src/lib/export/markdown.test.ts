import { test } from "node:test";
import assert from "node:assert/strict";
import type { ExportedChapter, ExportedNode, WorldPart } from "./data.ts";
import type { ExportFile, ExportFileKind } from "./fileRef.ts";
import { archiveName, buildArchive, planFiles, type ArchiveInput } from "./markdown.ts";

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
    image: null,
    avatar: null,
    illustration: null,
    attachments: [],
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
      banner: null,
      icon: null,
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
          { label: "出生", description: "雨夜", content: "", is_spoiler: false, order_index: 0, world_year: 1914, world_year_month: 3, world_year_day: null, image: null },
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

const file = (
  kind: ExportFileKind,
  n: number,
  ext = "png",
  name: string | null = null,
): ExportFile => ({ kind, id: uuid(n), name, ext, size: null });

function withFiles(): ArchiveInput {
  const attachment = { is_image: true, is_spoiler: false, visibility: "public", author: jia } as const;
  const base = worldPart();
  return {
    exportedAt,
    chapters: [],
    world: {
      ...base,
      world: { ...base.world, banner: file("world_banner", 1) },
      map_layers: [{ id: "l", name: "大陸", order_index: 0, image: file("map_layer", 2, "webp") }],
      announcements: [
        {
          title: "開服",
          content: `圖 {{image:${uuid(3)}}}`,
          author: jia,
          created_at: "2026-12-24T00:00:00Z",
          images: [file("announcement_image", 3, "png", "海報.png")],
        },
      ],
    },
    nodes: [
      node(1, {
        avatar: file("node_avatar", 1, "jpg"),
        content: `{{image:${uuid(11)}}} {{image:${uuid(12)}}} {{image:${uuid(14)}}} {{image:${uuid(21)}}}`,
        attachments: [
          { ...file("node_attachment", 11, "png", "地圖[1].png"), ...attachment },
          { ...file("node_attachment", 12, "png", "地圖[1].PNG"), ...attachment, is_spoiler: true },
          { ...file("node_attachment", 13, "pdf", "../設定集.exe"), ...attachment, is_image: false, visibility: "staff" },
          { ...file("node_attachment", 14, "png", "抓不到.png"), ...attachment },
        ],
      }),
      node(2, {
        attachments: [{ ...file("node_attachment", 21, "png", "別篇的圖.png"), ...attachment }],
      }),
    ],
  };
}

test("圖片和附件放進固定的資料夾,副檔名用真正的格式", () => {
  assert.deepEqual(
    planFiles(withFiles()).map((f) => f.path),
    [
      "附件/世界觀/橫幅.png",
      "附件/地圖/大陸.webp",
      "附件/公告/2026-12-24-開服/海報.png",
      "附件/slug-abc1/頭貼.jpg",
      "附件/slug-abc1/地圖[1].png",
      "附件/slug-abc1/地圖[1]-2.png",
      "附件/slug-abc1/設定集.pdf".replace("設定集", "_設定集"),
      "附件/slug-abc1/抓不到.png",
      "附件/slug-abc2/別篇的圖.png",
    ],
  );
});

test("有抓到的圖片變成連結,抓不到的列在說明檔和清單", () => {
  const input = withFiles();
  const downloads = planFiles(input).map((f) => ({ ...f, ok: f.id !== uuid(14) }));
  const files = new Map(buildArchive(input, downloads).map((f) => [f.path, f.content]));
  const page = files.get("條目/地點/條目1-g-abc1.md")!;
  assert.ok(page.includes("![頭貼](<../../附件/slug-abc1/頭貼.jpg>)"));
  assert.ok(page.includes("![地圖\\[1\\].png](<../../附件/slug-abc1/地圖[1].png>)"));
  // 防雷圖片只給連結。抓不到的、別篇的圖片都不連結。
  assert.ok(page.includes(" [防雷圖片：地圖\\[1\\].PNG](<../../附件/slug-abc1/地圖[1]-2.png>)"));
  assert.ok(page.includes("（圖片未收錄） （圖片未收錄）"));
  assert.ok(page.includes("- [../設定集.exe](<../../附件/slug-abc1/_設定集.pdf>)（限主辦）"));
  assert.ok(files.get("世界觀.md")!.includes("- [大陸](<附件/地圖/大陸.webp>)"));
  assert.ok(files.get("公告/2026-12-24-開服.md")!.includes("圖 ![海報.png](<../附件/公告/"));

  const missing = "附件/slug-abc1/抓不到.png";
  assert.ok(files.get("README.md")!.includes(`- ${missing}`));
  const manifest = JSON.parse(files.get("manifest.json")!);
  assert.deepEqual(manifest.missing_files, [missing]);
  assert.ok(!manifest.files.includes(missing));

  // 連結和 JSON 裡的位置都要是真的有放進 zip 的檔案。
  const paths = new Set(manifest.files);
  for (const [path, content] of files) {
    for (const [, target] of content.matchAll(/\]\(<([^>]+)>\)/g)) {
      const resolved = decodeURIComponent(new URL(target, `file:///${path}`).pathname.slice(1));
      assert.ok(paths.has(resolved), `${path} → ${target}`);
    }
  }
  const [first] = JSON.parse(files.get("data/nodes.json")!);
  assert.equal(first.avatar, "附件/slug-abc1/頭貼.jpg");
  assert.deepEqual(
    first.attachments.map((a: { file: string | null }) => a.file && paths.has(a.file)),
    [true, true, true, null],
  );
});

test("選擇只要文字時,沒有任何檔案連結", () => {
  const files = buildArchive(withFiles());
  assert.ok(files.every((f) => !f.content.includes("](<../../附件/")));
  assert.ok(files.find((f) => f.path === "README.md")!.content.includes("這次只匯出文字"));
});

test("只匯出我的創作:補充和投稿各自成檔,不附世界觀介紹", () => {
  const attachment = {
    ...file("node_attachment", 31, "png", "插圖.png"),
    is_image: true,
    is_spoiler: false,
    visibility: "public" as const,
    author: jia,
  };
  const input: ArchiveInput = {
    world: worldPart(),
    nodes: [node(1, { node_type: "character", status: "pending" })],
    chapters: [],
    exportedAt,
    own: {
      supplements: [
        {
          node_title: "王都/北門",
          sections: [
            { title: "傳聞", content: `看圖 {{image:${uuid(31)}}}`, visibility: "staff", is_spoiler: false, order_index: 0 },
          ],
          attachments: [attachment],
        },
      ],
      submissions: [
        { chapter_title: "序章", kind: "character", character_id: uuid(1), status: "draft", content: "草稿內容", updated_at: "2026-12-24T00:00:00Z" },
        { chapter_title: "序章", kind: "character", character_id: HIDDEN, status: "approved", content: "角色轉手了", updated_at: "2026-12-24T00:00:00Z" },
      ],
    },
  };
  const downloads = planFiles(input).map((f) => ({ ...f, ok: true }));
  assert.deepEqual(downloads.map((f) => f.path), ["附件/其他條目的補充/王都_北門/插圖.png"]);
  const files = new Map(buildArchive(input, downloads).map((f) => [f.path, f.content]));

  const supplement = files.get("其他條目的補充/王都_北門.md")!;
  assert.ok(supplement.includes("## 傳聞\n\n> 限主辦\n\n看圖 ![插圖.png](<../附件/其他條目的補充/王都_北門/插圖.png>)"));
  assert.ok(files.get("副本投稿/序章.md")!.includes("> 草稿・角色：[條目1](<../條目/角色/條目1-g-abc1.md>)・2026-12-24 08:00"));
  assert.ok(files.get("副本投稿/序章-2.md")!.includes("角色轉手了"));
  assert.ok([...files.values()].every((content) => !content.includes(HIDDEN)));

  for (const path of ["世界觀.md", "data/announcements.json", "data/events.json"]) {
    assert.ok(!files.has(path), path);
  }
  assert.deepEqual(JSON.parse(files.get("data/world.json")!).world, { slug: "w", name: "測試:世界" });
  const manifest = JSON.parse(files.get("manifest.json")!);
  assert.equal(manifest.mode, "mine");
  assert.deepEqual(manifest.counts, { nodes: 1, relationships: 0, chapters: 0, supplements: 1, submissions: 2 });
  assert.equal(archiveName("世界", exportedAt, true), "世界-我的創作-20261225.zip");
});
