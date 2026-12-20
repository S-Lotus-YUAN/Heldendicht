import { createClient } from "@/lib/supabase/client";

/**
 * 瀏覽器端共用的兩段式簽名上傳執行器：拿到 Server Action 簽發的
 * `{ path, token }` 後，直接把檔案 PUT 到 Supabase Storage。
 */
export async function uploadToSignedTicket(
  bucket: string,
  ticket: { path: string; token: string },
  file: File,
): Promise<{ error: string | null }> {
  const supabase = createClient();
  const { error } = await supabase.storage
    .from(bucket)
    .uploadToSignedUrl(ticket.path, ticket.token, file, {
      contentType: file.type,
    });
  return { error: error ? "上傳失敗，請稍後再試" : null };
}
