"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import {
  PROFILE_POST_ATTACHMENTS_BUCKET,
  PROFILE_POST_ATTACHMENT_MAX_BYTES,
  PROFILE_POST_ATTACHMENT_ALLOWED_TYPES,
  getAttachmentSignedUrl,
} from "@/lib/attachments";
import { isOwnedStoragePath } from "@/lib/storagePath";

export type FinalizeProfilePostAttachmentResult =
  | { error: string }
  | { id: string; url: string; fileName: string };
export type ProfilePostAttachmentUploadTicketResult =
  | { error: string }
  | { path: string; token: string };

/**
 * 個人動態內文嵌入圖片,跟公告附件(lib/actions/announcementAttachments.ts)
 * 同一套兩段式上傳手法,但權限比照「是不是這則動態的作者本人」,不是
 * world staff。
 */
export async function createProfilePostAttachmentUploadTicket(
  postId: string,
  contentType: string,
  fileSize: number,
): Promise<ProfilePostAttachmentUploadTicketResult> {
  const user = await requireUser();

  if (fileSize <= 0) {
    return { error: "請選擇一個檔案" };
  }
  if (fileSize > PROFILE_POST_ATTACHMENT_MAX_BYTES) {
    return { error: "檔案不能超過 10MB" };
  }
  const typeInfo = PROFILE_POST_ATTACHMENT_ALLOWED_TYPES[contentType];
  if (!typeInfo) {
    return { error: "只接受 PNG / JPEG / WebP 圖片" };
  }

  const supabase = await createClient();
  const { data: post } = await supabase
    .from("profile_posts")
    .select("author_id")
    .eq("id", postId)
    .maybeSingle();
  if (!post || post.author_id !== user.id) {
    return { error: "你沒有權限編輯這則動態,無法上傳圖片" };
  }

  const admin = createAdminClient();
  const path = `${user.id}/${postId}/${Date.now()}-${crypto.randomUUID()}.${typeInfo.ext}`;
  const { data, error } = await admin.storage
    .from(PROFILE_POST_ATTACHMENTS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    return { error: "無法建立上傳票券,請稍後再試" };
  }

  return { path: data.path, token: data.token };
}

/**
 * 瀏覽器直接把檔案傳到 Supabase Storage 成功後,呼叫這裡寫入附件的
 * metadata。回傳新附件的 id,讓呼叫端組出 `{{image:<id>}}` 語法插入
 * 動態內文。
 */
export async function finalizeProfilePostAttachmentUpload(
  postId: string,
  path: string,
  fileName: string,
  contentType: string,
  fileSize: number,
): Promise<FinalizeProfilePostAttachmentResult> {
  const user = await requireUser();

  const typeInfo = PROFILE_POST_ATTACHMENT_ALLOWED_TYPES[contentType];
  if (!typeInfo) {
    return { error: "只接受 PNG / JPEG / WebP 圖片" };
  }

  const supabase = await createClient();
  const { data: post } = await supabase
    .from("profile_posts")
    .select("author_id")
    .eq("id", postId)
    .maybeSingle();

  if (!post || post.author_id !== user.id) {
    return { error: "你沒有權限編輯這則動態,無法上傳圖片" };
  }
  if (!isOwnedStoragePath(path, `${user.id}/${postId}/`)) {
    return { error: "無效的檔案路徑,請重新上傳" };
  }

  const { data: attachment, error: insertError } = await supabase
    .from("profile_post_attachments")
    .insert({
      post_id: postId,
      author_id: user.id,
      storage_path: path,
      file_name: fileName || `圖片.${typeInfo.ext}`,
      content_type: contentType,
      file_size: fileSize,
    })
    .select("id")
    .single();

  if (insertError || !attachment) {
    const admin = createAdminClient();
    await admin.storage.from(PROFILE_POST_ATTACHMENTS_BUCKET).remove([path]);
    return { error: "儲存圖片資料失敗,請稍後再試" };
  }

  revalidatePath("/dashboard/profile/posts");

  // 直接把簽好的 signed URL 一起回傳,讓呼叫端(編輯中的動態卡片,本身是
  // 獨立持有一份 posts 的 client state,不是直接吃 server 端 revalidate
  // 後的新 props)可以立刻把圖片加進畫面,不用等重新整頁撈一次資料。
  const url = await getAttachmentSignedUrl(path, undefined, PROFILE_POST_ATTACHMENTS_BUCKET);
  return { id: attachment.id, url: url ?? "", fileName: fileName || `圖片.${typeInfo.ext}` };
}
