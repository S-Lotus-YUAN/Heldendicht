import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types.ts";
import { isOwnedStoragePath } from "../storagePath.ts";
import { unwrapRelation } from "../unwrapRelation.ts";
import { fileKey, type ExportFileKind, type FileRef } from "./fileRef.ts";
import { decideNode, isOwnSupplement, shouldIncludePart, type ExportMode } from "./policy.ts";
import { ExportQueryError, loadExportContext } from "./query.ts";

/** 跟各個上傳功能用的 bucket 一致(lib/attachments.ts、nodeMedia.ts、worldMedia.ts、worldmap.ts)。 */
const BUCKET: Record<ExportFileKind, string> = {
  world_banner: "world-media",
  world_icon: "world-media",
  map_layer: "world-maps",
  node_image: "node-media",
  node_avatar: "node-media",
  node_illustration: "node-media",
  timeline_image: "node-media",
  node_attachment: "node-attachments",
  announcement_image: "announcement-attachments",
};

export type ResolvedFile = { key: string; bucket: string; path: string };

/**
 * 把瀏覽器要的檔案換成可以簽名的路徑。用使用者自己的 client 重查,再跑一次收錄
 * 規則;不該給的就不在結果裡。不是成員時回傳 null。
 *
 * 簽名用的是 service_role,會略過所有權限,所以路徑一定要核對屬於該筆資料。
 */
export async function resolveExportFiles(
  supabase: SupabaseClient<Database>,
  world: { id: string; is_solo: boolean },
  userId: string,
  refs: FileRef[],
  mode: ExportMode = "world",
): Promise<ResolvedFile[] | null> {
  const ctx = await loadExportContext(supabase, world, userId, mode);
  if (!ctx) return null;

  const idsOf = (...kinds: ExportFileKind[]) => [
    ...new Set(refs.filter((r) => kinds.includes(r.kind)).map((r) => r.id)),
  ];
  const worldIds = idsOf("world_banner", "world_icon").filter((id) => id === world.id);
  const layerIds = idsOf("map_layer");
  const timelineIds = idsOf("timeline_image");
  const attachmentIds = idsOf("node_attachment");
  const announcementIds = idsOf("announcement_image");
  const none = { data: [], error: null };

  const [worlds, layers, timeline, attachments, announcements] = await Promise.all([
    worldIds.length > 0
      ? supabase.from("worlds").select("id, banner_path, icon_path").in("id", worldIds)
      : none,
    layerIds.length > 0
      ? supabase
          .from("world_map_layers")
          .select("id, image_path")
          .eq("world_id", world.id)
          .in("id", layerIds)
      : none,
    timelineIds.length > 0
      ? supabase
          .from("character_timeline_events")
          .select("id, node_id, image_path")
          .in("id", timelineIds)
      : none,
    attachmentIds.length > 0
      ? supabase
          .from("node_attachments")
          .select("id, node_id, visibility, uploader_id, storage_path")
          .eq("world_id", world.id)
          .in("id", attachmentIds)
      : none,
    announcementIds.length > 0
      ? supabase
          .from("announcement_attachments")
          .select("id, announcement_id, storage_path")
          .eq("world_id", world.id)
          .in("id", announcementIds)
      : none,
  ]);
  if (worlds.error) throw new ExportQueryError("worlds", worlds.error);
  if (layers.error) throw new ExportQueryError("world_map_layers", layers.error);
  if (timeline.error) throw new ExportQueryError("character_timeline_events", timeline.error);
  if (attachments.error) throw new ExportQueryError("node_attachments", attachments.error);
  if (announcements.error) {
    throw new ExportQueryError("announcement_attachments", announcements.error);
  }

  const nodeIds = [
    ...new Set([
      ...idsOf("node_image", "node_avatar", "node_illustration"),
      ...timeline.data.map((t) => t.node_id),
      ...attachments.data.map((a) => a.node_id),
    ]),
  ];
  const nodes =
    nodeIds.length > 0
      ? await supabase
          .from("nodes")
          .select(
            "id, node_type, status, is_placeholder, visibility, is_official, usage_permission, creator_id, image_path, characters(owner_id, avatar_path, illustration_path)",
          )
          .eq("world_id", world.id)
          .in("id", nodeIds)
      : none;
  if (nodes.error) throw new ExportQueryError("nodes", nodes.error);
  const allNodes = new Map(
    nodes.data.map((row) => {
      const character = unwrapRelation(row.characters);
      return [row.id, { ...row, character, owner_id: character?.owner_id ?? null }] as const;
    }),
  );
  const includedNodes = new Map([...allNodes].filter(([, node]) => decideNode(node, ctx).included));

  const candidates: { ref: FileRef; path: string | null; prefix: string }[] = [];
  const add = (kind: ExportFileKind, id: string, path: string | null, prefix: string) =>
    candidates.push({ ref: { kind, id }, path, prefix });

  // 世界觀本身的圖片不是匯出者的創作。
  const isWorldMode = ctx.mode === "world";
  for (const w of isWorldMode ? worlds.data : []) {
    add("world_banner", w.id, w.banner_path, `${w.id}/`);
    add("world_icon", w.id, w.icon_path, `${w.id}/`);
  }
  for (const l of isWorldMode ? layers.data : []) add("map_layer", l.id, l.image_path, `${world.id}/`);
  for (const n of includedNodes.values()) {
    add("node_image", n.id, n.image_path, `${n.id}/`);
    add("node_avatar", n.id, n.character?.avatar_path ?? null, `${n.id}/`);
    add("node_illustration", n.id, n.character?.illustration_path ?? null, `${n.id}/`);
  }
  for (const t of timeline.data) {
    if (includedNodes.has(t.node_id)) {
      add("timeline_image", t.id, t.image_path, `${t.node_id}/`);
    }
  }
  for (const a of attachments.data) {
    const node = allNodes.get(a.node_id);
    const part = { ...a, kind: "attachment" as const, author_id: a.uploader_id };
    if (node && (shouldIncludePart(part, node, ctx) || isOwnSupplement(part, node, ctx))) {
      add("node_attachment", a.id, a.storage_path, `${world.id}/${a.node_id}/`);
    }
  }
  for (const a of isWorldMode ? announcements.data : []) {
    add("announcement_image", a.id, a.storage_path, `${world.id}/${a.announcement_id}/`);
  }

  const wanted = new Set(refs.map(fileKey));
  return candidates.flatMap(({ ref, path, prefix }) => {
    const key = fileKey(ref);
    return wanted.has(key) && path && isOwnedStoragePath(path, prefix)
      ? [{ key, bucket: BUCKET[ref.kind], path }]
      : [];
  });
}
