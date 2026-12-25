import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeClient, type Row } from "./fakeSupabase.ts";
import { describeFile, parseFileKey, type ExportFileKind } from "./fileRef.ts";
import { resolveExportFiles } from "./files.ts";
import { ExportQueryError } from "./query.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const WORLD = { id: uuid(900), is_solo: false };
const OPEN = uuid(1);
const CLOSED = uuid(2);

const node = (id: string, overrides: Row = {}): Row => ({
  id,
  world_id: WORLD.id,
  node_type: "character",
  status: "approved",
  is_placeholder: false,
  visibility: "public",
  is_official: false,
  usage_permission: "open",
  creator_id: "jia",
  image_path: `${id}/image-1.png`,
  characters: {
    owner_id: "jia",
    avatar_path: `${id}/avatar-1.png`,
    illustration_path: `${id}/illustration-1.webp`,
  },
  ...overrides,
});

const attachment = (n: number, nodeId: string, overrides: Row = {}): Row => ({
  id: uuid(n),
  world_id: WORLD.id,
  node_id: nodeId,
  visibility: "public",
  uploader_id: "jia",
  storage_path: `${WORLD.id}/${nodeId}/${n}-a.pdf`,
  ...overrides,
});

const tables = {
  world_memberships: [
    { id: uuid(800), world_id: WORLD.id, user_id: "me", role: "member", status: "active" },
  ],
  worlds: [
    { id: WORLD.id, banner_path: `${WORLD.id}/banner-1.jpg`, icon_path: null },
    { id: uuid(901), banner_path: `${uuid(901)}/banner-1.jpg`, icon_path: null },
  ],
  world_map_layers: [
    { id: uuid(30), world_id: WORLD.id, image_path: `${WORLD.id}/${uuid(30)}-1.png` },
    { id: uuid(31), world_id: uuid(901), image_path: `${uuid(901)}/${uuid(31)}-1.png` },
  ],
  nodes: [node(OPEN), node(CLOSED, { usage_permission: "closed" })],
  character_timeline_events: [
    { id: uuid(40), node_id: OPEN, image_path: `${OPEN}/timeline-${uuid(40)}-1.png` },
    { id: uuid(41), node_id: CLOSED, image_path: `${CLOSED}/timeline-${uuid(41)}-1.png` },
  ],
  node_attachments: [
    attachment(50, OPEN),
    attachment(51, CLOSED),
    attachment(52, OPEN, { visibility: "staff" }),
    attachment(53, OPEN, { visibility: "selected" }),
    // 有人直接改資料,把路徑指到別人的檔案。
    attachment(54, OPEN, { storage_path: `${WORLD.id}/${CLOSED}/51-a.pdf` }),
    attachment(55, OPEN, { storage_path: `${WORLD.id}/${OPEN}/../${CLOSED}/51-a.pdf` }),
  ],
  announcement_attachments: [
    { id: uuid(60), world_id: WORLD.id, announcement_id: uuid(70), storage_path: `${WORLD.id}/${uuid(70)}/1-a.png` },
  ],
};

async function resolve(
  refs: [ExportFileKind, string][],
  data: Record<string, Row[]> = tables,
  mode: "world" | "mine" = "world",
) {
  const files = await resolveExportFiles(
    fakeClient(data),
    WORLD,
    "me",
    refs.map(([kind, id]) => ({ kind, id })),
    mode,
  );
  return files?.map((f) => `${f.bucket}/${f.path}`);
}

test("收錄的檔案換成對應 bucket 的路徑", async () => {
  assert.deepEqual(
    await resolve([
      ["world_banner", WORLD.id],
      ["map_layer", uuid(30)],
      ["node_image", OPEN],
      ["node_avatar", OPEN],
      ["node_illustration", OPEN],
      ["timeline_image", uuid(40)],
      ["node_attachment", uuid(50)],
      ["announcement_image", uuid(60)],
    ]),
    [
      `world-media/${WORLD.id}/banner-1.jpg`,
      `world-maps/${WORLD.id}/${uuid(30)}-1.png`,
      `node-media/${OPEN}/image-1.png`,
      `node-media/${OPEN}/avatar-1.png`,
      `node-media/${OPEN}/illustration-1.webp`,
      `node-media/${OPEN}/timeline-${uuid(40)}-1.png`,
      `node-attachments/${WORLD.id}/${OPEN}/50-a.pdf`,
      `announcement-attachments/${WORLD.id}/${uuid(70)}/1-a.png`,
    ],
  );
});

test("只給有要求的檔案,沒有上傳的不會出現", async () => {
  assert.deepEqual(await resolve([["node_avatar", OPEN]]), [`node-media/${OPEN}/avatar-1.png`]);
  assert.deepEqual(await resolve([["world_icon", WORLD.id]]), []);
  assert.deepEqual(await resolve([]), []);
});

for (const [name, ref] of [
  ["未收錄條目的頭貼", ["node_avatar", CLOSED]],
  ["未收錄條目的時間軸圖片", ["timeline_image", uuid(41)]],
  ["未收錄條目的附件", ["node_attachment", uuid(51)]],
  ["限主辦的附件", ["node_attachment", uuid(52)]],
  ["不在名單上的限指定玩家附件", ["node_attachment", uuid(53)]],
  ["別的世界觀的橫幅", ["world_banner", uuid(901)]],
  ["別的世界觀的地圖", ["map_layer", uuid(31)]],
  ["路徑指到別人檔案的附件", ["node_attachment", uuid(54)]],
  ["路徑含 .. 的附件", ["node_attachment", uuid(55)]],
  ["不存在的 id", ["node_attachment", uuid(999)]],
] as [string, [ExportFileKind, string]][]) {
  test(`拿不到:${name}`, async () => {
    assert.deepEqual(await resolve([ref]), []);
  });
}

test("匯出途中條目改成未開放,就拿不到附件", async () => {
  const changed = { ...tables, nodes: [node(OPEN, { usage_permission: "closed" })] };
  assert.deepEqual(await resolve([["node_attachment", uuid(50)]], changed), []);
});

test("不是成員就回傳 null,查詢失敗就中止", async () => {
  const refs = [{ kind: "node_attachment" as const, id: uuid(50) }];
  assert.equal(
    await resolveExportFiles(fakeClient({ ...tables, world_memberships: [] }), WORLD, "me", refs),
    null,
  );
  for (const table of ["node_attachments", "nodes", "world_memberships"]) {
    await assert.rejects(
      resolveExportFiles(fakeClient(tables, table), WORLD, "me", refs),
      ExportQueryError,
    );
  }
});

test("只接受認得的種類和 uuid", () => {
  assert.deepEqual(parseFileKey(`node_avatar:${OPEN}`), { kind: "node_avatar", id: OPEN });
  for (const key of ["", "node_avatar", `message:${OPEN}`, "node_avatar:../x", `node_avatar:${OPEN}:x`]) {
    assert.equal(parseFileKey(key), null, key);
  }
});

test("檔案資訊不含路徑,副檔名取自路徑", () => {
  const ref = { kind: "node_attachment" as const, id: OPEN };
  const file = describeFile(ref, `${WORLD.id}/${OPEN}/1-a.pdf`, "設定集.exe", 10);
  assert.deepEqual(file, { ...ref, name: "設定集.exe", ext: "pdf", size: 10 });
  assert.equal(describeFile(ref, null), null);
});

test("只匯出我的創作:只拿得到自己上傳的", async () => {
  const mine = {
    ...tables,
    nodes: [node(OPEN), node(CLOSED, { creator_id: "me", characters: { owner_id: "me", avatar_path: `${CLOSED}/avatar-1.png`, illustration_path: null } })],
    node_attachments: [
      attachment(50, OPEN),
      attachment(51, OPEN, { uploader_id: "me" }),
      attachment(52, CLOSED, { uploader_id: "me", visibility: "staff" }),
      attachment(53, CLOSED),
    ],
  };
  const refs: [ExportFileKind, string][] = [
    ["world_banner", WORLD.id],
    ["map_layer", uuid(30)],
    ["announcement_image", uuid(60)],
    ["node_avatar", OPEN],
    ["node_avatar", CLOSED],
    ["node_attachment", uuid(50)],
    ["node_attachment", uuid(51)],
    ["node_attachment", uuid(52)],
    ["node_attachment", uuid(53)],
  ];
  assert.deepEqual(await resolve(refs, mine, "mine"), [
    `node-media/${CLOSED}/avatar-1.png`,
    `node-attachments/${WORLD.id}/${OPEN}/51-a.pdf`,
    `node-attachments/${WORLD.id}/${CLOSED}/52-a.pdf`,
  ]);
});
