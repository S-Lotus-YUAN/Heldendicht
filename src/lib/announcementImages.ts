import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { ANNOUNCEMENT_ATTACHMENTS_BUCKET } from "@/lib/attachments";
import { createSignedUrlMap } from "@/lib/storageSigning";
import type { MarkdownImage } from "@/components/MarkdownText";

/**
 * 幫一批公告(傳 id 清單,通常是同一個世界觀底下的所有公告)的
 * `{{image:<id>}}` 內嵌圖片一次簽好 signed URL,組成 MarkdownText 要吃的
 * Map——用 announcement_id 去查 announcement_attachments(透過一般
 * RLS-gated client,policy 比照 world_announcements 本身的可見性),不是
 * 去解析內文抓 id 清單再查,这样找不到的 id(附件已刪除,或內文根本是
 * 無效語法)自然留在 Map 外,渲染端照 WikiLinkContent 的慣例原樣顯示。
 */
export async function resolveAnnouncementImages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  announcementIds: string[],
): Promise<Map<string, MarkdownImage>> {
  if (announcementIds.length === 0) return new Map();

  const { data: attachments } = await supabase
    .from("announcement_attachments")
    .select("id, storage_path, file_name")
    .in("announcement_id", announcementIds);

  const urlMap = await createSignedUrlMap(
    ANNOUNCEMENT_ATTACHMENTS_BUCKET,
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
