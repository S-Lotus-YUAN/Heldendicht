"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import {
  NODE_ATTACHMENTS_BUCKET,
  NODE_ATTACHMENT_MAX_BYTES,
  NODE_ATTACHMENT_ALLOWED_TYPES,
} from "@/lib/attachments";
import { isOwnedStoragePath } from "@/lib/storagePath";
import { createSignedUploadTicket } from "@/lib/storageUpload";
import { parseVisibility, type ContentVisibility } from "@/lib/contentVisibility";

export type AttachmentFormState = { error: string } | undefined;

export type FinalizeAttachmentResult = { error: string } | { id: string };

export type AttachmentUploadTicketResult =
  | { error: string }
  | { path: string; token: string };

/**
 * 節點附件(圖片/PDF,上限 10MB)改成跟世界地圖底圖一樣的兩段式上傳:
 * 先跟 Server Action 要一張簽名上傳票券,瀏覽器直接把檔案傳到 Supabase
 * Storage,不經過我們自己的 server——原因見 lib/actions/worldmap.ts 裡
 * createWorldMapUploadTicket 的說明,Vercel 對 serverless function 的
 * request body 大小有平台層級的硬限制,10MB 的檔案很容易撞到。
 *
 * 誰能上傳完全比照「誰能編輯這個節點的內文」(can_edit_node),不是限
 * staff —— 跟世界地圖底圖(限 admin)不一樣。
 */
export async function createNodeAttachmentUploadTicket(
  nodeId: string,
  contentType: string,
  fileSize: number,
): Promise<AttachmentUploadTicketResult> {
  await requireUser();

  if (fileSize <= 0) {
    return { error: "請選擇一個檔案" };
  }
  if (fileSize > NODE_ATTACHMENT_MAX_BYTES) {
    return { error: "檔案不能超過 10MB" };
  }
  const typeInfo = NODE_ATTACHMENT_ALLOWED_TYPES[contentType];
  if (!typeInfo) {
    return { error: "只接受 PNG / JPEG / WebP 圖片或 PDF 文件" };
  }

  const supabase = await createClient();
  const { data: canEdit } = await supabase.rpc("can_edit_node", {
    p_node_id: nodeId,
  });
  if (!canEdit) {
    return { error: "你沒有權限編輯這個條目,無法上傳附件" };
  }

  const { data: node } = await supabase
    .from("nodes")
    .select("world_id")
    .eq("id", nodeId)
    .maybeSingle();
  if (!node) {
    return { error: "找不到這個條目" };
  }

  const path = `${node.world_id}/${nodeId}/${Date.now()}-${crypto.randomUUID()}.${typeInfo.ext}`;
  return createSignedUploadTicket(NODE_ATTACHMENTS_BUCKET, path);
}

/**
 * 瀏覽器直接把檔案傳到 Supabase Storage 成功後,呼叫這裡寫入附件的 metadata。
 * 回傳新附件的 id,讓呼叫端(例如貼上圖片直接嵌入內文)可以立刻組出
 * `{{image:<id>}}` 語法插入內文,不用使用者自己再多一步操作。
 */
export async function finalizeNodeAttachmentUpload(
  nodeId: string,
  worldSlug: string,
  nodeSlug: string,
  path: string,
  fileName: string,
  contentType: string,
  fileSize: number,
  isSpoiler: boolean,
  requestedVisibility: ContentVisibility = "public",
): Promise<FinalizeAttachmentResult> {
  const user = await requireUser();

  const typeInfo = NODE_ATTACHMENT_ALLOWED_TYPES[contentType];
  if (!typeInfo) {
    return { error: "只接受 PNG / JPEG / WebP 圖片或 PDF 文件" };
  }

  const supabase = await createClient();
  const { data: canEdit } = await supabase.rpc("can_edit_node", {
    p_node_id: nodeId,
  });
  const { data: node } = await supabase
    .from("nodes")
    .select("world_id")
    .eq("id", nodeId)
    .maybeSingle();
  if (!canEdit || !node) {
    return { error: "你沒有權限編輯這個條目,無法上傳附件" };
  }
  if (!isOwnedStoragePath(path, `${node.world_id}/${nodeId}/`)) {
    return { error: "無效的檔案路徑,請重新上傳" };
  }

  // 公開是預設值,不用帶;非公開要在寫入的當下就生效,不能先公開再收回。
  const visibility = parseVisibility(requestedVisibility);
  const { data: attachment, error: insertError } = await supabase
    .from("node_attachments")
    .insert({
      node_id: nodeId,
      world_id: node.world_id,
      storage_path: path,
      file_name: fileName || `檔案.${typeInfo.ext}`,
      content_type: contentType,
      file_size: fileSize,
      kind: typeInfo.kind,
      uploader_id: user.id,
      is_spoiler: isSpoiler,
      ...(visibility !== "public" && { visibility }),
    })
    .select("id")
    .single();

  if (insertError || !attachment) {
    const admin = createAdminClient();
    await admin.storage.from(NODE_ATTACHMENTS_BUCKET).remove([path]);
    return { error: "儲存附件資料失敗,請稍後再試" };
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  return { id: attachment.id };
}

/** 切換附件的防雷標記。權限一樣是 can_edit_node,不限上傳者本人,由 node_attachments_update RLS policy 把關。 */
export async function toggleNodeAttachmentSpoiler(
  attachmentId: string,
  worldSlug: string,
  nodeSlug: string,
  isSpoiler: boolean,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { error, count } = await supabase
    .from("node_attachments")
    .update({ is_spoiler: isSpoiler }, { count: "exact" })
    .eq("id", attachmentId);

  if (error || count === 0) {
    throw new Error(error?.message ?? "你沒有權限修改這個附件");
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/worlds/${worldSlug}/nodes/${nodeSlug}`);
}

/** 刪除節點附件。權限一樣是 can_edit_node,不限上傳者本人,由 node_attachments_delete RLS policy 把關。 */
export async function deleteNodeAttachment(
  attachmentId: string,
  worldSlug: string,
  nodeSlug: string,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { data: attachment } = await supabase
    .from("node_attachments")
    .select("storage_path")
    .eq("id", attachmentId)
    .maybeSingle();

  const { error, count } = await supabase
    .from("node_attachments")
    .delete({ count: "exact" })
    .eq("id", attachmentId);

  if (error || count === 0) {
    throw new Error(error?.message ?? "你沒有權限刪除這個附件");
  }

  if (attachment?.storage_path) {
    const admin = createAdminClient();
    await admin.storage
      .from(NODE_ATTACHMENTS_BUCKET)
      .remove([attachment.storage_path]);
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
}
