import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import * as z from "zod";
import { requireUser, getCurrentProfile } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { unwrapRelation } from "@/lib/unwrapRelation";
import {
  GROUP_MESSAGE_PAGE_SIZE,
  formatGroupMessageTime,
  type DisplayGroupMessage,
} from "@/lib/actions/groupMessages";
import { GroupThread } from "./GroupThread";
import { MarkGroupReadOnMount } from "./MarkGroupReadOnMount";
import { GroupMembersPanel, type GroupMemberItem } from "./GroupMembersPanel";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/messages/groups/[groupId]">): Promise<Metadata> {
  const { groupId } = await params;
  if (!z.uuid().safeParse(groupId).success) return {};
  const supabase = await createClient();
  const { data: group } = await supabase
    .from("message_groups")
    .select("name")
    .eq("id", groupId)
    .maybeSingle();
  if (!group) return {};
  return { title: `${group.name} ｜ 訊息` };
}

export default async function GroupThreadPage({
  params,
}: PageProps<"/dashboard/messages/groups/[groupId]">) {
  const { groupId } = await params;
  if (!z.uuid().safeParse(groupId).success) notFound();

  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: group }, { data: memberRows }, myProfile, { data: messageRows }] =
    await Promise.all([
      supabase
        .from("message_groups")
        .select("id, name")
        .eq("id", groupId)
        .maybeSingle(),
      supabase
        .from("message_group_members")
        .select(
          "user_id, profile:profiles!message_group_members_user_id_fkey(id, display_name, username, email, avatar_path)",
        )
        .eq("group_id", groupId),
      getCurrentProfile(),
      supabase
        .from("group_messages")
        .select(
          "id, sender_id, content, created_at, sender:profiles!group_messages_sender_id_fkey(display_name, username, email, avatar_path)",
        )
        .eq("group_id", groupId)
        .order("created_at", { ascending: false })
        .limit(GROUP_MESSAGE_PAGE_SIZE + 1),
    ]);

  if (!group) notFound();

  const members: GroupMemberItem[] = (memberRows ?? []).flatMap((r) => {
    const p = unwrapRelation(r.profile);
    if (!p) return [];
    return [
      {
        id: p.id,
        label: p.display_name || p.username || p.email || "未知使用者",
        avatarUrl: getProfileMediaPublicUrl(p.avatar_path),
      },
    ];
  });

  const allRows = messageRows ?? [];
  const hasMoreInitially = allRows.length > GROUP_MESSAGE_PAGE_SIZE;
  const firstPage = allRows.slice(0, GROUP_MESSAGE_PAGE_SIZE).reverse();

  const initialMessages: DisplayGroupMessage[] = firstPage.map((m) => {
    const sender = unwrapRelation(m.sender);
    return {
      id: m.id,
      isMine: m.sender_id === user.id,
      senderId: m.sender_id,
      senderLabel:
        sender?.display_name || sender?.username || sender?.email || "未知使用者",
      senderAvatarUrl: getProfileMediaPublicUrl(sender?.avatar_path ?? null),
      content: m.content,
      displayTime: formatGroupMessageTime(m.created_at),
      createdAtIso: m.created_at,
    };
  });

  const myLabel =
    myProfile?.display_name || myProfile?.username || myProfile?.email || "我";
  const myAvatarUrl = getProfileMediaPublicUrl(myProfile?.avatar_path ?? null);

  return (
    <div className="flex h-full flex-col rounded-lg border border-border bg-surface">
      <MarkGroupReadOnMount groupId={group.id} />
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-4">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/dashboard/messages"
            aria-label="返回訊息列表"
            className="mr-1 text-muted-foreground hover:text-foreground md:hidden"
          >
            ←
          </Link>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-semibold">
            群
          </div>
          <h2 className="truncate font-semibold">{group.name}</h2>
        </div>
        <GroupMembersPanel groupId={group.id} members={members} />
      </div>

      <GroupThread
        groupId={group.id}
        initialMessages={initialMessages}
        hasMoreInitially={hasMoreInitially}
        myId={user.id}
        myLabel={myLabel}
        myAvatarUrl={myAvatarUrl}
      />
    </div>
  );
}
