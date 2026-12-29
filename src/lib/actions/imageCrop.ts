"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import { cropSuffix, type ImageCrop } from "@/lib/imageCrop";
import { isOwnedStoragePath } from "@/lib/storagePath";
import { WORLD_MEDIA_BUCKET } from "@/lib/worldMedia";
import { NODE_MEDIA_BUCKET } from "@/lib/nodeMedia";
import { PROFILE_MEDIA_BUCKET } from "@/lib/profileMedia";
import { finalizeWorldMediaUpload } from "@/lib/actions/worldMedia";
import { finalizeNodeMediaUpload } from "@/lib/actions/nodeMedia";
import { finalizeProfileMediaUpload } from "@/lib/actions/profile";
import { finalizePersonaAvatarUpload } from "@/lib/actions/personas";
import { finalizeTimelineEventImage } from "@/lib/actions/characterTimeline";

export type ImageCropTarget =
  | { type: "world"; kind: "banner" | "icon"; worldId: string; worldSlug: string }
  | { type: "node"; kind: "avatar" | "image"; nodeId: string; worldSlug: string; nodeSlug: string }
  | { type: "profile"; kind: "avatar" | "banner" }
  | { type: "persona"; personaId: string }
  | { type: "timeline"; eventId: string; worldSlug: string; nodeSlug: string };

type FinalizeResult = { error?: string } | object | undefined;
type Source = {
  bucket: string;
  prefix: string;
  path: string | null | undefined;
  finalize: (path: string) => Promise<FinalizeResult>;
};

/** 用使用者自己的身分查出目前的圖片;沒有編輯權限就回傳 null。 */
async function resolveSource(target: ImageCropTarget, userId: string): Promise<Source | null> {
  const supabase = await createClient();
  switch (target.type) {
    case "world": {
      const { worldId, worldSlug } = target;
      const kind = target.kind === "banner" ? "banner" : "icon";
      const [{ data: isAdmin }, { data }] = await Promise.all([
        supabase.rpc("is_world_admin", { p_world_id: worldId }),
        supabase.from("worlds").select("banner_path, icon_path").eq("id", worldId).maybeSingle(),
      ]);
      if (!isAdmin) return null;
      return {
        bucket: WORLD_MEDIA_BUCKET,
        prefix: `${worldId}/${kind}-`,
        path: kind === "banner" ? data?.banner_path : data?.icon_path,
        finalize: (path) => finalizeWorldMediaUpload(kind, worldId, worldSlug, path),
      };
    }
    case "node": {
      const { nodeId, worldSlug, nodeSlug } = target;
      const kind = target.kind === "avatar" ? "avatar" : "image";
      const { data: canEdit } = await supabase.rpc("can_edit_node", { p_node_id: nodeId });
      if (!canEdit) return null;
      const path =
        kind === "image"
          ? (await supabase.from("nodes").select("image_path").eq("id", nodeId).maybeSingle()).data
              ?.image_path
          : (
              await supabase
                .from("characters")
                .select("avatar_path")
                .eq("node_id", nodeId)
                .maybeSingle()
            ).data?.avatar_path;
      return {
        bucket: NODE_MEDIA_BUCKET,
        prefix: `${nodeId}/${kind}-`,
        path,
        finalize: (p) => finalizeNodeMediaUpload(kind, nodeId, worldSlug, nodeSlug, p),
      };
    }
    case "profile": {
      const kind = target.kind === "avatar" ? "avatar" : "banner";
      const { data } = await supabase
        .from("profiles")
        .select("avatar_path, banner_path")
        .eq("id", userId)
        .maybeSingle();
      return {
        bucket: PROFILE_MEDIA_BUCKET,
        prefix: `${userId}/${kind}_path-`,
        path: kind === "avatar" ? data?.avatar_path : data?.banner_path,
        finalize: (path) => finalizeProfileMediaUpload(kind, path),
      };
    }
    case "persona": {
      const { personaId } = target;
      const { data } = await supabase
        .from("character_personas")
        .select("owner_id, avatar_path")
        .eq("id", personaId)
        .maybeSingle();
      if (data?.owner_id !== userId) return null;
      return {
        bucket: PROFILE_MEDIA_BUCKET,
        prefix: `${userId}/persona-${personaId}-`,
        path: data.avatar_path,
        finalize: (path) => finalizePersonaAvatarUpload(personaId, path),
      };
    }
    case "timeline": {
      const { eventId, worldSlug, nodeSlug } = target;
      const { data } = await supabase
        .from("character_timeline_events")
        .select("node_id, image_path")
        .eq("id", eventId)
        .maybeSingle();
      if (!data) return null;
      const { data: canEdit } = await supabase.rpc("can_edit_node", { p_node_id: data.node_id });
      if (!canEdit) return null;
      return {
        bucket: NODE_MEDIA_BUCKET,
        prefix: `${data.node_id}/timeline-${eventId}-`,
        path: data.image_path,
        finalize: (path) => finalizeTimelineEventImage(eventId, worldSlug, nodeSlug, path),
      };
    }
    default:
      return null;
  }
}

/**
 * 儲存圖片的顯示範圍(crop 為 null 代表取消指定)。原圖內容不變:複製成
 * 帶有範圍標記的新檔名,再走跟「換圖」同一個 finalize——寫回路徑、刪掉
 * 舊檔名、更新頁面,資料庫端的權限與審核規則也因此跟換圖一致。
 */
export async function updateImageCrop(
  target: ImageCropTarget,
  crop: ImageCrop | null,
): Promise<{ error: string } | undefined> {
  const user = await requireUser();

  const suffix = cropSuffix(crop);
  if (suffix === undefined) return { error: "顯示範圍的數值不正確" };

  const source = await resolveSource(target, user.id);
  if (!source) return { error: "沒有修改這張圖片的權限" };
  const { bucket, prefix, path } = source;
  if (!path || !isOwnedStoragePath(path, prefix)) {
    return { error: "找不到這張圖片,請重新整理後再試" };
  }

  const ext = path.slice(path.lastIndexOf(".") + 1);
  const newPath = `${prefix}${Date.now()}${suffix}.${ext}`;
  const { error: copyError } = await createAdminClient()
    .storage.from(bucket)
    .copy(path, newPath);
  if (copyError) {
    console.error("updateImageCrop", copyError);
    return { error: "儲存失敗,請稍後再試" };
  }

  const result = await source.finalize(newPath);
  if (result && "error" in result && typeof result.error === "string") {
    return { error: result.error };
  }
  return undefined;
}
