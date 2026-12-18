"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { unwrapRelation } from "@/lib/unwrapRelation";

export const GROUP_MESSAGE_PAGE_SIZE = 30;

const UuidSchema = z.uuid();
const GroupNameSchema = z
  .string()
  .trim()
  .min(1, { error: "群組名稱不能是空的" })
  .max(80, { error: "群組名稱最多 80 字" });
const GroupContentSchema = z
  .string()
  .trim()
  .min(1, { error: "訊息不能是空的" })
  .max(4000, { error: "訊息最多 4000 字" });

export type DisplayGroupMessage = {
  id: string;
  isMine: boolean;
  senderId: string;
  senderLabel: string;
  senderAvatarUrl: string | null;
  content: string;
  displayTime: string;
  createdAtIso: string;
  pending?: boolean;
};

export function formatGroupMessageTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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
    return { error: "加入群組成員失敗，請稍後再試" };
  }

  revalidatePath("/dashboard/messages");
  return { groupId: group.id };
}

export async function sendGroupMessage(
  groupId: string,
  content: string,
): Promise<{ error?: string }> {
  const user = await requireUser();

  if (!UuidSchema.safeParse(groupId).success) {
    return { error: "無效的群組 ID" };
  }
  const parsed = GroupContentSchema.safeParse(content);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("group_messages")
    .insert({
      group_id: groupId,
      sender_id: user.id,
      content: parsed.data,
    });

  if (error) {
    return { error: "傳送失敗，請確認你仍是群組成員" };
  }

  await supabase
    .from("message_group_members")
    .update({ last_read_at: new Date().toISOString() })
    .eq("group_id", groupId)
    .eq("user_id", user.id);

  revalidatePath("/dashboard/messages");
  revalidatePath(`/dashboard/messages/groups/${groupId}`);
  return {};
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
      "id, sender_id, content, created_at, sender:profiles!group_messages_sender_id_fkey(display_name, username, email, avatar_path)",
    )
    .eq("group_id", groupId)
    .lt("created_at", beforeIso)
    .order("created_at", { ascending: false })
    .limit(GROUP_MESSAGE_PAGE_SIZE + 1);

  const rows = data ?? [];
  const hasMore = rows.length > GROUP_MESSAGE_PAGE_SIZE;
  const page = rows.slice(0, GROUP_MESSAGE_PAGE_SIZE).reverse();

  const messages: DisplayGroupMessage[] = page.map((m) => {
    const sender = unwrapRelation(m.sender);
    return {
      id: m.id,
      isMine: m.sender_id === user.id,
      senderId: m.sender_id,
      senderLabel: sender?.display_name || sender?.username || sender?.email || "未知使用者",
      senderAvatarUrl: getProfileMediaPublicUrl(sender?.avatar_path ?? null),
      content: m.content,
      displayTime: formatGroupMessageTime(m.created_at),
      createdAtIso: m.created_at,
    };
  });

  return { messages, hasMore };
}
