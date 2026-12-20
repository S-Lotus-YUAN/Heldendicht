import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSignedUrlMap } from "@/lib/storageSigning";

export const NODE_MEDIA_BUCKET = "node-media";
export const NODE_ILLUSTRATION_MAX_BYTES = 8 * 1024 * 1024;
export const NODE_AVATAR_MAX_BYTES = 3 * 1024 * 1024;
export const NODE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const NODE_TIMELINE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const NODE_MEDIA_ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * node-media bucket 是 private 的,沒有任何 anon/authenticated 的
 * storage RLS policy,所以一般使用者沒辦法自己組 URL 讀到頭貼/立繪/代表圖
 * ——一定要先在呼叫端確認過使用者「看得到這個節點」(nodes 表的
 * nodes_select_visible RLS 已經幫這件事把關,只要是透過 RLS-gated client
 * 查到 node row,就代表看得到),才呼叫這裡簽一個短效期(5 分鐘)的
 * signed URL。
 */
export async function getNodeMediaSignedUrl(
  path: string | null,
): Promise<string | null> {
  if (!path) return null;
  const admin = createAdminClient();
  const { data } = await admin.storage
    .from(NODE_MEDIA_BUCKET)
    .createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

export async function getNodeMediaSignedUrls(
  paths: (string | null | undefined)[],
): Promise<Map<string, string>> {
  return createSignedUrlMap(NODE_MEDIA_BUCKET, paths, 300);
}

/**
 * 專門給 og:image 用的簽名 URL——效期比一般的 5 分鐘長很多(1 小時),
 * 理由跟 getWorldOgImageUrl 一樣:分享連結被 Discord/搜尋引擎等外部
 * 服務抓取的時間點不可預期,5 分鐘太容易過期變成破圖。只給「所屬世界觀
 * 公開」的節點圖片呼叫這個函式。
 */
export async function getNodeOgImageUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const admin = createAdminClient();
  const { data } = await admin.storage.from(NODE_MEDIA_BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
