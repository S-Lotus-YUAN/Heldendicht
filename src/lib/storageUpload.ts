import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type SignedUploadTicketResult =
  | { path: string; token: string }
  | { error: string };

/**
 * 兩段式簽名上傳共用的 server-side 簽發票券與清理工具，集中使用
 * service_role（createAdminClient），避免各個 Server Action 重複寫同一段
 * createSignedUploadUrl / remove 樣板碼。
 */
export async function createSignedUploadTicket(
  bucket: string,
  path: string,
): Promise<SignedUploadTicketResult> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(bucket)
    .createSignedUploadUrl(path);
  if (error || !data) {
    return { error: "無法建立上傳票券,請稍後再試" };
  }
  return { path: data.path, token: data.token };
}

export async function removeStorageObjects(
  bucket: string,
  paths: string[],
): Promise<void> {
  const filtered = paths.filter(Boolean);
  if (filtered.length === 0) return;
  const admin = createAdminClient();
  await admin.storage.from(bucket).remove(filtered);
}
