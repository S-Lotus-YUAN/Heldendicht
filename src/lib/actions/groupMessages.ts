"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { unwrapRelation } from "@/lib/unwrapRelation";
import {
  MESSAGE_ATTACHMENTS_BUCKET,
  MESSAGE_ATTACHMENT_MAX_BYTES,
  MESSAGE_ATTACHMENT_ALLOWED_TYPES,
  GROUP_MESSAGE_PAGE_SIZE,
  getMessageAttachmentSignedUrl,
} from "@/lib/messageAttachments";
import { isOwnedStoragePath } from "@/lib/storagePath";
import type { AttachmentKind } from "@/lib/supabase/database.types";

const UuidSchema = z.uuid();
const GroupNameSchema = z
  .string()
  .trim()
  .min(1, { error: "群組名稱不能是空的" })
  .max(80, { error: "群組名稱最多 80 字" });

export type DisplayGroupAttachment = {
  id: string;
  kind: AttachmentKind;
  fileName: string;
  url: string | null;
  fileSize: number;
};

export type DisplayGroupMessage = {
  id: string;
  isMine: boolean;
  senderId: string;
  senderLabel: string;
  senderAvatarUrl: string | null;
  content: string;
  displayTime: string;
  createdAtIso: string;
  attachments: DisplayGroupAttachment[];
  pending?: boolean;
};

export type RawGroupMessageRow = {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  sender:
    | {
        display_name: string | null;
        username: string | null;
        avatar_path: string | null;
      }
    | {
        display_name: string | null;
        username: string | null;
        avatar_path: string | null;
      }[]
    | null;
  group_message_attachments: {
    id: string;
    storage_path: string;
    file_name: string;
    content_type: string;
    file_size: number;
    kind: AttachmentKind;
  }[];
};

function formatGroupMessageTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function resolveGroupMessagesForDisplay(
  rows: RawGroupMessageRow[],
  currentUserId: string,
): Promise<DisplayGroupMessage[]> {
  return Promise.all(
    rows.map(async (m) => {
      const sender = unwrapRelation(m.sender);
      const attachments = await Promise.all(
        (m.group_message_attachments ?? []).map(async (a) => {
          const url = await getMessageAttachmentSignedUrl(
            a.storage_path,
            a.kind === "file" ? a.file_name : undefined,
          );
          return {
            id: a.id,
            kind: a.kind,
            fileName: a.file_name,
            url,
            fileSize: a.file_size,
          };
        }),
      );
      return {
        id: m.id,
        isMine: m.sender_id === currentUserId,
        senderId: m.sender_id,
        senderLabel: sender?.display_name || sender?.username || "未知使用者",
        senderAvatarUrl: getProfileMediaPublicUrl(sender?.avatar_path ?? null),
        content: m.content,
        displayTime: formatGroupMessageTime(m.created_at),
        createdAtIso: m.created_at,
        attachments,
      };
    }),
  );
}

const MAX_GROUP_INVITE_BATCH = 50;
const MAX_ATTACHMENTS_PER_MESSAGE = 10;

export async function createMessageGroup(
  name: string,
  memberIds: string[],
): Promise<{ error: string } | { groupId: string }> {
  const user = await requireUser();

  const parsedName = GroupNameSchema.safeParse(name);
  if (!parsedName.success) {
    return { error: parsedName.error.issues[0].message };
  }

  const uniqueMembers = Array.from(
    new Set(memberIds.filter((id) => UuidSchema.safeParse(id).success && id !== user.id)),
  );
  if (uniqueMembers.length === 0) {
    return { error: "請至少選擇一位其他成員" };
  }
  if (uniqueMembers.length > MAX_GROUP_INVITE_BATCH) {
    return { error: `單次最多邀請 ${MAX_GROUP_INVITE_BATCH} 位成員` };
  }

  const supabase = await createClient();
  const { data: group, error: groupError } = await supabase
    .from("message_groups")
    .insert({ name: parsedName.data, created_by: user.id })
    .select("id")
    .single();

  if (groupError || !group) {
    return { error: "建立群組失敗，請稍後再試" };
  }

  const rows = [user.id, ...uniqueMembers].map((uid) => ({
    group_id: group.id,
    user_id: uid,
  }));
  const { error: membersError } = await supabase
    .from("message_group_members")
    .insert(rows);

  if (membersError) {
    const admin = createAdminClient();
    await admin.from("message_groups").delete().eq("id", group.id);
    return { error: "加入群組成員失敗，請稍後再試" };
  }

  revalidatePath("/dashboard/messages");
  return { groupId: group.id };
}

export type SendGroupMessageState =
  | { error: string }
  | { success: true }
  | undefined;

const AttachmentSchema = z.object({
  path: z.string().min(1),
  fileName: z.string().min(1).max(255),
  contentType: z
    .string()
    .refine((t) => Object.hasOwn(MESSAGE_ATTACHMENT_ALLOWED_TYPES, t), {
      error: "不支援的附件格式，只接受 PNG / JPEG / WebP 圖片或 PDF 文件",
    }),
  fileSize: z
    .number()
    .int()
    .positive()
    .max(MESSAGE_ATTACHMENT_MAX_BYTES, { error: "單一附件不能超過 10MB" }),
});

const SendGroupMessageSchema = z
  .object({
    groupId: z.uuid(),
    content: z.string().trim().max(4000, { error: "訊息最多 4000 字" }),
    attachments: z
      .array(AttachmentSchema)
      .max(MAX_ATTACHMENTS_PER_MESSAGE, { error: "單則訊息最多附加 10 個檔案" })
      .refine((arr) => new Set(arr.map((a) => a.path)).size === arr.length, {
        error: "附件路徑重複，請重新選擇檔案",
      }),
  })
  .refine((v) => v.content.length > 0 || v.attachments.length > 0, {
    error: "訊息不能是空的，至少要有文字或一個附件",
  });

export async function sendGroupMessage(
  _prevState: SendGroupMessageState,
  formData: FormData,
): Promise<SendGroupMessageState> {
  const user = await requireUser();

  let attachments: z.infer<typeof AttachmentSchema>[] = [];
  const attachmentsRaw = formData.get("attachments");
  if (typeof attachmentsRaw === "string" && attachmentsRaw) {
    try {
      attachments = JSON.parse(attachmentsRaw);
    } catch {
      return { error: "附件資料格式錯誤，請重新選擇檔案" };
    }
  }

  const parsed = SendGroupMessageSchema.safeParse({
    groupId: formData.get("groupId"),
    content: formData.get("content") ?? "",
    attachments,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "訊息不能是空的" };
  }

  const expectedPrefix = `${user.id}/group-${parsed.data.groupId}/`;
  if (parsed.data.attachments.some((a) => !isOwnedStoragePath(a.path, expectedPrefix))) {
    return { error: "無效的附件路徑，請重新選擇檔案" };
  }

  const supabase = await createClient();
  const { data: message, error } = await supabase
    .from("group_messages")
    .insert({
      group_id: parsed.data.groupId,
      sender_id: user.id,
      content: parsed.data.content,
    })
    .select("id")
    .single();

  if (error || !message) {
    return { error: "傳送失敗，請確認你仍是群組成員" };
  }

  if (parsed.data.attachments.length > 0) {
    const rows = parsed.data.attachments.flatMap((a) => {
      const typeInfo = MESSAGE_ATTACHMENT_ALLOWED_TYPES[a.contentType];
      if (!typeInfo) return [];
      return [
        {
          message_id: message.id,
          storage_path: a.path,
          file_name: a.fileName,
          content_type: a.contentType,
          file_size: a.fileSize,
          kind: typeInfo.kind,
          uploader_id: user.id,
        },
      ];
    });
    const { error: attachError } = await supabase
      .from("group_message_attachments")
      .insert(rows);
    if (attachError) {
      const admin = createAdminClient();
      await admin.storage
        .from(MESSAGE_ATTACHMENTS_BUCKET)
        .remove(rows.map((r) => r.storage_path));
      return { error: "訊息已送出，但附件儲存失敗，請重新傳送附件" };
    }
  }

  await supabase
    .from("message_group_members")
    .update({ last_read_at: new Date().toISOString() })
    .eq("group_id", parsed.data.groupId)
    .eq("user_id", user.id);

  revalidatePath("/dashboard/messages");
  revalidatePath(`/dashboard/messages/groups/${parsed.data.groupId}`);
  return { success: true };
}

export async function createGroupMessageAttachmentUploadTicket(
  groupId: string,
  contentType: string,
  fileSize: number,
): Promise<{ error: string } | { path: string; token: string }> {
  const user = await requireUser();

  if (!UuidSchema.safeParse(groupId).success) {
    return { error: "無效的群組" };
  }
  if (fileSize <= 0) {
    return { error: "請選擇一個檔案" };
  }
  if (fileSize > MESSAGE_ATTACHMENT_MAX_BYTES) {
    return { error: "檔案不能超過 10MB" };
  }
  const typeInfo = MESSAGE_ATTACHMENT_ALLOWED_TYPES[contentType];
  if (!typeInfo) {
    return { error: "只接受 PNG / JPEG / WebP 圖片或 PDF 文件" };
  }

  const supabase = await createClient();
  const { data: membership } = await supabase
    .from("message_group_members")
    .select("group_id")
    .eq("group_id", groupId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) {
    return { error: "你不是這個群組的成員，無法上傳附件" };
  }

  const admin = createAdminClient();
  const path = `${user.id}/group-${groupId}/${Date.now()}-${crypto.randomUUID()}.${typeInfo.ext}`;
  const { data, error } = await admin.storage
    .from(MESSAGE_ATTACHMENTS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    return { error: "無法建立上傳票券，請稍後再試" };
  }

  return { path: data.path, token: data.token };
}

export async function markGroupRead(groupId: string): Promise<void> {
  const user = await requireUser();
  if (!UuidSchema.safeParse(groupId).success) return;

  const supabase = await createClient();
  await supabase
    .from("message_group_members")
    .update({ last_read_at: new Date().toISOString() })
    .eq("group_id", groupId)
    .eq("user_id", user.id);

  revalidatePath("/dashboard/messages");
}

export async function addGroupMembers(
  groupId: string,
  memberIds: string[],
): Promise<{ error?: string }> {
  await requireUser();
  if (!UuidSchema.safeParse(groupId).success) {
    return { error: "無效的群組 ID" };
  }
  const validIds = Array.from(
    new Set(memberIds.filter((id) => UuidSchema.safeParse(id).success)),
  );
  if (validIds.length === 0) {
    return { error: "請選擇要邀請的使用者" };
  }
  if (validIds.length > MAX_GROUP_INVITE_BATCH) {
    return { error: `單次最多邀請 ${MAX_GROUP_INVITE_BATCH} 位成員` };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("message_group_members")
    .upsert(
      validIds.map((uid) => ({ group_id: groupId, user_id: uid })),
      { onConflict: "group_id,user_id", ignoreDuplicates: true },
    );

  if (error) {
    return { error: "邀請失敗，請稍後再試" };
  }

  revalidatePath(`/dashboard/messages/groups/${groupId}`);
  revalidatePath("/dashboard/messages");
  return {};
}

export async function leaveMessageGroup(groupId: string): Promise<void> {
  const user = await requireUser();
  if (!UuidSchema.safeParse(groupId).success) return;

  const supabase = await createClient();
  await supabase
    .from("message_group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", user.id);

  revalidatePath("/dashboard/messages");
  redirect("/dashboard/messages");
}

export async function loadOlderGroupMessages(
  groupId: string,
  beforeIso: string,
): Promise<{ messages: DisplayGroupMessage[]; hasMore: boolean }> {
  const user = await requireUser();
  if (!UuidSchema.safeParse(groupId).success) {
    return { messages: [], hasMore: false };
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("group_messages")
    .select(
      "id, sender_id, content, created_at, sender:profiles!group_messages_sender_id_fkey(display_name, username, avatar_path), group_message_attachments(id, storage_path, file_name, content_type, file_size, kind)",
    )
    .eq("group_id", groupId)
    .lt("created_at", beforeIso)
    .order("created_at", { ascending: false })
    .limit(GROUP_MESSAGE_PAGE_SIZE + 1)
    .returns<RawGroupMessageRow[]>();

  const rows = data ?? [];
  const hasMore = rows.length > GROUP_MESSAGE_PAGE_SIZE;
  const page = rows.slice(0, GROUP_MESSAGE_PAGE_SIZE).reverse();

  return {
    messages: await resolveGroupMessagesForDisplay(page, user.id),
    hasMore,
  };
}
