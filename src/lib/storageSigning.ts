import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const SIGN_BATCH_SIZE = 100;

/**
 * 批次向 Supabase Storage 簽署多個物件的短效期 signed URL，回傳 path → signedUrl
 * 的對應表，避免在清單頁對每張圖各發一次 HTTP 請求（N+1）。
 */
export async function createSignedUrlMap(
  bucket: string,
  paths: (string | null | undefined)[],
  expiresIn: number,
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(
    new Set(paths.filter((p): p is string => Boolean(p))),
  );
  const result = new Map<string, string>();
  if (uniquePaths.length === 0) return result;

  const admin = createAdminClient();
  for (let i = 0; i < uniquePaths.length; i += SIGN_BATCH_SIZE) {
    const chunk = uniquePaths.slice(i, i + SIGN_BATCH_SIZE);
    const { data } = await admin.storage
      .from(bucket)
      .createSignedUrls(chunk, expiresIn);

    for (const item of data ?? []) {
      if (item.path && item.signedUrl && !item.error) {
        result.set(item.path, item.signedUrl);
      }
    }
  }
  return result;
}
