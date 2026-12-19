"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import {
  MESSAGE_ATTACHMENTS_BUCKET,
  MESSAGE_ATTACHMENT_MAX_BYTES,
  MESSAGE_ATTACHMENT_ALLOWED_TYPES,
  MESSAGE_PAGE_SIZE,
  getMessageAttachmentSignedUrl,
} from "@/lib/messageAttachments";
import { isOwnedStoragePath } from "@/lib/storagePath";

type RawMessageRow = {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  direct_message_attachments: {
    id: string;
    storage_path: string;
    file_name: string;
    content_type: string;
    file_size: number;
    kind: "image" | "file";
  }[];
};

export type ResolvedMessage = {
  id: string;
  isMine: boolean;
  content: string;
  /** 已經格式化好、可以直接顯示的時間字串,原因見 MessageThread.tsx 的說明。 */
  displayTime: string;
  /** 分頁用的原始時間戳記(ISO),不是給畫面顯示的。 */
  createdAtIso: string;
  attachments: {
    id: string;
    kind: "image" | "file";
    fileName: string;
    url: string | null;
    fileSize: number;
  }[];
};

/**
 * 把查出來的訊息列 + 附件簽名 URL 一起組成畫面要的格式。page.tsx(第一頁)
 * 跟 loadOlderMessages(往前翻頁)共用這段邏輯,避免兩邊各寫一次。
 */
export async function resolveMessagesForDisplay(
  rows: RawMessageRow[],
  myUserId: string,
): Promise<ResolvedMessage[]> {
  const withUrls = await Promise.all(
    rows.map(async (m) => ({
      ...m,
      attachments: await Promise.all(
        m.direct_message_attachments.map(async (a) => ({
          ...a,
          url: await getMessageAttachmentSignedUrl(
            a.storage_path,
            a.kind === "file" ? a.file_name : undefined,
          ),
        })),
      ),
    })),
  );

  return withUrls.map((m) => ({
    id: m.id,
    isMine: m.sender_id === myUserId,
    content: m.content,
    displayTime: new Date(m.created_at).toLocaleString("zh-TW"),
    createdAtIso: m.created_at,
    attachments: m.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      fileName: a.file_name,
      url: a.url,
      fileSize: a.file_size,
    })),
  }));
}

export type SendMessageState =
  | { error: string }
  | { success: true }
  | undefined;

const MAX_ATTACHMENTS_PER_MESSAGE = 10;

const AttachmentSchema = z.object({
  path: z.string().min(1),
  fileName: z.string().min(1).max(255),
  contentType: z
    .string()
    .refine((t) => Object.hasOwn(MESSAGE_ATTACHMENT_ALLOWED_TYPES, t), {
      error: "不支援的附件格式,只接受 PNG / JPEG / WebP 圖片或 PDF 文件",
    }),
  fileSize: z
    .number()
    .int()
    .positive()
    .max(MESSAGE_ATTACHMENT_MAX_BYTES, { error: "單一附件不能超過 10MB" }),
});

const SendMessageSchema = z
  .object({
    recipientId: z.uuid(),
    content: z.string().trim().max(4000, { error: "訊息最多 4000 字" }),
    attachments: z
      .array(AttachmentSchema)
      .max(MAX_ATTACHMENTS_PER_MESSAGE, { error: "單則訊息最多附加 10 個檔案" })
      .refine((arr) => new Set(arr.map((a) => a.path)).size === arr.length, {
        error: "附件路徑重複,請重新選擇檔案",
      }),
  })
  .refine((v) => v.content.length > 0 || v.attachments.length > 0, {
    error: "訊息不能是空的,至少要有文字或一個附件",
  });

/**
 * 傳送站內私訊,可以附加圖片/檔案——瀏覽器已經透過兩段式簽名上傳把檔案
 * 傳到 message-attachments bucket(見 createMessageAttachmentUploadTicket),
 * 這裡只需要建立訊息本身,再用剛拿到的 id 把附件 metadata 寫進
 * direct_message_attachments。「不能傳給自己」由 direct_messages 的
 * check constraint 把關,這裡的檢查只是提早給好懂的錯誤訊息。
 */
export async function sendMessage(
  _prevState: SendMessageState,
  formData: FormData,
): Promise<SendMessageState> {
  const user = await requireUser();

  let attachments: z.infer<typeof AttachmentSchema>[] = [];
  const attachmentsRaw = formData.get("attachments");
  if (typeof attachmentsRaw === "string" && attachmentsRaw) {
    try {
      attachments = JSON.parse(attachmentsRaw);
    } catch {
      return { error: "附件資料格式錯誤,請重新選擇檔案" };
    }
  }

  const parsed = SendMessageSchema.safeParse({
    recipientId: formData.get("recipientId"),
    content: formData.get("content") ?? "",
    attachments,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "訊息不能是空的" };
  }
  if (parsed.data.recipientId === user.id) {
    return { error: "不能傳訊息給自己" };
  }

  const expectedPrefix = `${user.id}/${parsed.data.recipientId}/`;
  if (parsed.data.attachments.some((a) => !isOwnedStoragePath(a.path, expectedPrefix))) {
    return { error: "無效的附件路徑,請重新選擇檔案" };
  }

  const supabase = await createClient();
  const { data: message, error } = await supabase
    .from("direct_messages")
    .insert({
      sender_id: user.id,
      recipient_id: parsed.data.recipientId,
      content: parsed.data.content,
    })
    .select("id")
    .single();
  if (error || !message) {
    return { error: "傳送失敗,請稍後再試" };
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
      .from("direct_message_attachments")
      .insert(rows);
    if (attachError) {
      const admin = createAdminClient();
      await admin.storage
        .from(MESSAGE_ATTACHMENTS_BUCKET)
        .remove(rows.map((r) => r.storage_path));
      return { error: "訊息已送出,但附件儲存失敗,請重新傳送附件" };
    }
  }

  revalidatePath(`/dashboard/messages/${parsed.data.recipientId}`);
  revalidatePath("/dashboard/messages");
  return { success: true };
}

export type MessageAttachmentUploadTicketResult =
  | { error: string }
  | { path: string; token: string };

/**
 * 私訊附加圖片/檔案(上限 10MB)的兩段式上傳——先跟這裡要簽名上傳票券,
 * 瀏覽器直接把檔案傳到 Supabase Storage,不經過我們自己的 server,原因
 * 見 lib/actions/attachments.ts createNodeAttachmentUploadTicket 的說明。
 *
 * 這時訊息本身還沒建立(使用者可能正在打字、還沒按傳送),所以路徑用
 * 「自己 id / 對方 id / 時間戳記」定位這次對話,不是用 message_id——
 * 附件真正寫進資料庫、綁定某一則訊息,要等 sendMessage 建立訊息之後。
 */
export async function createMessageAttachmentUploadTicket(
  recipientId: string,
  contentType: string,
  fileSize: number,
): Promise<MessageAttachmentUploadTicketResult> {
  const user = await requireUser();

  if (!z.uuid().safeParse(recipientId).success || recipientId === user.id) {
    return { error: "無效的收件者" };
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

  const admin = createAdminClient();
  const path = `${user.id}/${recipientId}/${Date.now()}-${crypto.randomUUID()}.${typeInfo.ext}`;
  const { data, error } = await admin.storage
    .from(MESSAGE_ATTACHMENTS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    return { error: "無法建立上傳票券,請稍後再試" };
  }

  return { path: data.path, token: data.token };
}

/**
 * 進到對話串就把對方傳給我、還沒讀的訊息標記已讀。獨立成 server action
 * (而不是像之前那樣直接在 [userId]/page.tsx render 時呼叫 supabase
 * update)是因為現在私訊側欄的對話清單搬到 layout.tsx,同一個 layout
 * 在同一組對話之間切換時不會重新 fetch(Next.js 把它當共用的父層
 * segment 重用,見官方文件 guides/prefetching 的說明)。要讓側欄的未讀數
 * 即時反映「剛剛點進來已經讀了」,必須透過 Server Action 呼叫
 * revalidatePath——這個函式只能在 Server Action/Route Handler 裡呼叫,
 * 不能直接在 Server Component render 過程中呼叫,所以改成由
 * MarkThreadReadOnMount 這個 client component 在 mount 時呼叫它。
 */
export async function markThreadRead(counterpartId: string): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();

  await supabase
    .from("direct_messages")
    .update({ read_at: new Date().toISOString() })
    .eq("sender_id", counterpartId)
    .eq("recipient_id", user.id)
    .is("read_at", null);

  revalidatePath("/dashboard/messages");
}

export type LoadOlderMessagesResult = {
  messages: ResolvedMessage[];
  hasMore: boolean;
};

/**
 * 對話串往前翻頁——頁面第一次載入只撈最近 MESSAGE_PAGE_SIZE 則(見
 * page.tsx),按「載入更早的訊息」才用這裡再往前撈一批,帶 beforeCreatedAt
 * (目前畫面上最舊一則的時間戳記)當游標。避免整串對話不管多長每次都要
 * 整個撈出來。
 */
export async function loadOlderMessages(
  counterpartId: string,
  beforeCreatedAt: string,
): Promise<LoadOlderMessagesResult> {
  const user = await requireUser();
  if (!z.uuid().safeParse(counterpartId).success) {
    return { messages: [], hasMore: false };
  }
  const supabase = await createClient();

  const { data: rows } = await supabase
    .from("direct_messages")
    .select(
      "id, sender_id, content, created_at, direct_message_attachments(id, storage_path, file_name, content_type, file_size, kind)",
    )
    .or(
      `and(sender_id.eq.${user.id},recipient_id.eq.${counterpartId}),and(sender_id.eq.${counterpartId},recipient_id.eq.${user.id})`,
    )
    .lt("created_at", beforeCreatedAt)
    .order("created_at", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE + 1);

  const allRows = rows ?? [];
  const hasMore = allRows.length > MESSAGE_PAGE_SIZE;
  const page = allRows.slice(0, MESSAGE_PAGE_SIZE).reverse();

  return { messages: await resolveMessagesForDisplay(page, user.id), hasMore };
}
