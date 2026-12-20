import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSignedUrlMap } from "@/lib/storageSigning";
import type { AttachmentKind } from "@/lib/supabase/database.types";

export const NODE_ATTACHMENTS_BUCKET = "node-attachments";
export const NODE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const NODE_ATTACHMENT_ALLOWED_TYPES: Record<
  string,
  { ext: string; kind: AttachmentKind }
> = {
  "image/png": { ext: "png", kind: "image" },
  "image/jpeg": { ext: "jpg", kind: "image" },
  "image/webp": { ext: "webp", kind: "image" },
  "application/pdf": { ext: "pdf", kind: "file" },
};

/**
 * 世界觀公告內文可以嵌入的圖片——跟節點附件是分開的 bucket/資料表
 * (announcement_attachments,見 supabase 那份手動 migration SQL),因為
 * 權限模型不一樣:節點附件比照「誰能編輯這個節點」(can_edit_node),公告
 * 附件比照「誰是這個世界觀的 staff」(is_world_staff)。只接受圖片,不像
 * 節點附件還能傳 PDF——公告是嵌在內文裡的圖,不是給人下載的檔案。
 */
export const ANNOUNCEMENT_ATTACHMENTS_BUCKET = "announcement-attachments";
export const ANNOUNCEMENT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const ANNOUNCEMENT_ATTACHMENT_ALLOWED_TYPES: Record<string, { ext: string }> = {
  "image/png": { ext: "png" },
  "image/jpeg": { ext: "jpg" },
  "image/webp": { ext: "webp" },
};

/**
 * 個人動態(profile_posts)內文嵌入的圖片——跟公告附件同一套模式,只是
 * 權限比照「是不是這則動態的作者本人」,不是世界觀 staff。
 */
export const PROFILE_POST_ATTACHMENTS_BUCKET = "profile-post-attachments";
export const PROFILE_POST_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const PROFILE_POST_ATTACHMENT_ALLOWED_TYPES: Record<string, { ext: string }> = {
  "image/png": { ext: "png" },
  "image/jpeg": { ext: "jpg" },
  "image/webp": { ext: "webp" },
};

/**
 * node-attachments / announcement-attachments 這些 bucket 都是 private 的,
 * 沒有任何 anon/authenticated 的 storage RLS policy。呼叫這裡之前,呼叫端
 * 應該已經透過一般 RLS-gated client 讀過對應的資料表(SELECT policy 會先
 * 把不可見的附件濾掉),所以這裡只負責簽短效期(10 分鐘)的 signed URL,
 * 不重複判斷權限。
 *
 * `download` 帶檔名時,瀏覽器會強制下載而不是直接開啟(給一般檔案附件用);
 * 圖片不用帶,讓它可以直接當 <img src> 顯示。
 */
export async function getAttachmentSignedUrl(
  path: string,
  download?: string,
  bucket: string = NODE_ATTACHMENTS_BUCKET,
): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.storage
    .from(bucket)
    .createSignedUrl(path, 600, download ? { download } : undefined);
  return data?.signedUrl ?? null;
}

/**
 * 批次簽署附件 URL：純顯示用的圖片一次用 createSignedUrls 簽完；需要各別
 * 帶不同 download 檔名的檔案附件（createSignedUrls 只能共用同一個 download
 * 參數）才逐筆簽署。
 */
export async function getAttachmentSignedUrls(
  items: { storagePath: string; download?: string }[],
  bucket: string = NODE_ATTACHMENTS_BUCKET,
): Promise<Map<string, string>> {
  const inlinePaths = items.filter((i) => !i.download).map((i) => i.storagePath);
  const downloadItems = items.filter((i) => Boolean(i.download));

  const [inlineMap, downloadPairs] = await Promise.all([
    createSignedUrlMap(bucket, inlinePaths, 600),
    Promise.all(
      downloadItems.map(async (i) => [
        i.storagePath,
        await getAttachmentSignedUrl(i.storagePath, i.download, bucket),
      ] as const),
    ),
  ]);

  for (const [path, url] of downloadPairs) {
    if (url) inlineMap.set(path, url);
  }
  return inlineMap;
}
