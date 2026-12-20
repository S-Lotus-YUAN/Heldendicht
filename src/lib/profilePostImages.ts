import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { PROFILE_POST_ATTACHMENTS_BUCKET } from "@/lib/attachments";
import { createSignedUrlMap } from "@/lib/storageSigning";
import type { MarkdownImage } from "@/components/MarkdownText";

/**
 * 跟 resolveAnnouncementImages 同一個做法,只是查 profile_post_attachments
 * ——幫一批動態的 `{{image:<id>}}` 內嵌圖片一次簽好 signed URL。
 */
export async function resolveProfilePostImages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  postIds: string[],
): Promise<Map<string, MarkdownImage>> {
  if (postIds.length === 0) return new Map();

  const { data: attachments } = await supabase
    .from("profile_post_attachments")
    .select("id, storage_path, file_name")
    .in("post_id", postIds);

  const urlMap = await createSignedUrlMap(
    PROFILE_POST_ATTACHMENTS_BUCKET,
    (attachments ?? []).map((a) => a.storage_path),
    600,
  );

  const images = new Map<string, MarkdownImage>();
  for (const attachment of attachments ?? []) {
    const url = urlMap.get(attachment.storage_path);
    if (url) {
      images.set(attachment.id, { url, fileName: attachment.file_name });
    }
  }
  return images;
}
