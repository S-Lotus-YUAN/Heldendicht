"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import {
  ANNOUNCEMENT_ATTACHMENTS_BUCKET,
  ANNOUNCEMENT_ATTACHMENT_MAX_BYTES,
  ANNOUNCEMENT_ATTACHMENT_ALLOWED_TYPES,
} from "@/lib/attachments";
import { isOwnedStoragePath } from "@/lib/storagePath";

export type FinalizeAnnouncementAttachmentResult =
  | { error: string }
  | { id: string };

export type AnnouncementAttachmentUploadTicketResult =
  | { error: string }
  | { path: string; token: string };

/**
 * 公告內文嵌入圖片,跟節點附件(lib/actions/attachments.ts)同一套兩段式
 * 上傳手法,但權限比照「誰是這個世界觀的 staff」(is_world_staff),不是
 * can_edit_node——公告本來就只有 staff 能發布/編輯。
 */
export async function createAnnouncementAttachmentUploadTicket(
  announcementId: string,
  contentType: string,
  fileSize: number,
): Promise<AnnouncementAttachmentUploadTicketResult> {
  await requireUser();

  if (fileSize <= 0) {
    return { error: "請選擇一個檔案" };
  }
  if (fileSize > ANNOUNCEMENT_ATTACHMENT_MAX_BYTES) {
    return { error: "檔案不能超過 10MB" };
  }
  const typeInfo = ANNOUNCEMENT_ATTACHMENT_ALLOWED_TYPES[contentType];
  if (!typeInfo) {
    return { error: "只接受 PNG / JPEG / WebP 圖片" };
  }

  const supabase = await createClient();
  const { data: announcement } = await supabase
    .from("world_announcements")
    .select("world_id")
    .eq("id", announcementId)
    .maybeSingle();
  if (!announcement) {
    return { error: "找不到這則公告" };
  }

  const { data: isStaff } = await supabase.rpc("is_world_staff", {
    p_world_id: announcement.world_id,
  });
  if (!isStaff) {
    return { error: "你沒有權限編輯這則公告,無法上傳圖片" };
  }

  const admin = createAdminClient();
  const path = `${announcement.world_id}/${announcementId}/${Date.now()}-${crypto.randomUUID()}.${typeInfo.ext}`;
  const { data, error } = await admin.storage
    .from(ANNOUNCEMENT_ATTACHMENTS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    return { error: "無法建立上傳票券,請稍後再試" };
  }

  return { path: data.path, token: data.token };
}

/**
 * 瀏覽器直接把檔案傳到 Supabase Storage 成功後,呼叫這裡寫入附件的 metadata。
 * 回傳新附件的 id,讓呼叫端組出 `{{image:<id>}}` 語法插入公告內文。
 */
export async function finalizeAnnouncementAttachmentUpload(
  announcementId: string,
  worldSlug: string,
  path: string,
  fileName: string,
  contentType: string,
  fileSize: number,
): Promise<FinalizeAnnouncementAttachmentResult> {
  const user = await requireUser();

  const typeInfo = ANNOUNCEMENT_ATTACHMENT_ALLOWED_TYPES[contentType];
  if (!typeInfo) {
    return { error: "只接受 PNG / JPEG / WebP 圖片" };
  }

  const supabase = await createClient();
  const { data: announcement } = await supabase
    .from("world_announcements")
    .select("world_id")
    .eq("id", announcementId)
    .maybeSingle();

  const { data: isStaff } = announcement
    ? await supabase.rpc("is_world_staff", {
        p_world_id: announcement.world_id,
      })
    : { data: false };

  if (!announcement || !isStaff) {
    return { error: "你沒有權限編輯這則公告,無法上傳圖片" };
  }
  if (!isOwnedStoragePath(path, `${announcement.world_id}/${announcementId}/`)) {
    return { error: "無效的檔案路徑,請重新上傳" };
  }

  const { data: attachment, error: insertError } = await supabase
    .from("announcement_attachments")
    .insert({
      announcement_id: announcementId,
      world_id: announcement.world_id,
      storage_path: path,
      file_name: fileName || `圖片.${typeInfo.ext}`,
      content_type: contentType,
      file_size: fileSize,
      uploader_id: user.id,
    })
    .select("id")
    .single();

  if (insertError || !attachment) {
    const admin = createAdminClient();
    await admin.storage.from(ANNOUNCEMENT_ATTACHMENTS_BUCKET).remove([path]);
    return { error: "儲存圖片資料失敗,請稍後再試" };
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}`);
  revalidatePath(`/worlds/${worldSlug}`);
  return { id: attachment.id };
}
