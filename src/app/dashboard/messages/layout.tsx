import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { MessagesShell } from "./MessagesShell";
import { ConversationSidebar, type ConversationSummaryForDisplay } from "./ConversationSidebar";

type ProfileSummary = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
};

type MessageRow = {
  sender_id: string;
  recipient_id: string;
  content: string;
  created_at: string;
  read_at: string | null;
  sender: ProfileSummary | ProfileSummary[] | null;
  recipient: ProfileSummary | ProfileSummary[] | null;
};

/** 側欄對話清單預覽最多往回掃這麼多則訊息來分組——見下面的說明。 */
const INBOX_SCAN_LIMIT = 500;

/** 今天只顯示時間,今年顯示月/日,跨年才顯示完整日期——比起一律顯示完整日期更快掃過最近的對話。 */
function formatConversationDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" });
  }
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" });
  }
  return date.toLocaleDateString("zh-TW");
}

/**
 * 私訊版面的共用外殼:左側對話清單 + 右側訊息串(或還沒選對話時的
 * 空狀態),兩者掛在同一個 layout 底下,在 /dashboard/messages 跟
 * /dashboard/messages/[userId] 之間切換時左側不會重新卸載。
 *
 * 對話清單的撈法跟原本收件匣頁面一樣:direct_messages 沒有另外的
 * conversations 表,直接撈出「跟我有關的最近 INBOX_SCAN_LIMIT 則訊息」
 * (RLS 已經保證只會拿到我是寄件人或收件人的那些),在應用層依對話對象
 * 分組,取每組最新一則當預覽、算未讀數。這不是完美的分頁,只是把原本
 * 「撈出這輩子所有私訊」的查詢設一個上限,避免隨著訊息量成長而越查越慢
 * ——代價是極少數情況下很舊或未讀數很深的對話可能被少算,真要做到準確
 * 無上限需要另外一張 conversations 摘要表,這裡先不做這麼大的 schema 改動。
 */
export default async function MessagesLayout({
  children,
}: LayoutProps<"/dashboard/messages">) {
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: rows }, { data: groupMemberships }] = await Promise.all([
    supabase
      .from("direct_messages")
      .select(
        "sender_id, recipient_id, content, created_at, read_at, sender:profiles!direct_messages_sender_id_fkey(id, username, display_name, avatar_path), recipient:profiles!direct_messages_recipient_id_fkey(id, username, display_name, avatar_path)",
      )
      .order("created_at", { ascending: false })
      .limit(INBOX_SCAN_LIMIT)
      .returns<MessageRow[]>(),
    supabase
      .from("message_group_members")
      .select("group_id, last_read_at, message_groups(id, name, created_at)")
      .eq("user_id", user.id),
  ]);

  const conversations = new Map<
    string,
    { counterpart: ProfileSummary; lastContent: string; lastAt: string; unreadCount: number }
  >();

  for (const row of rows ?? []) {
    const isMine = row.sender_id === user.id;
    const counterpartId = isMine ? row.recipient_id : row.sender_id;
    const counterpartRaw = isMine ? row.recipient : row.sender;
    const counterpart = unwrapRelation(counterpartRaw);
    if (!counterpart) continue;

    if (!conversations.has(counterpartId)) {
      conversations.set(counterpartId, {
        counterpart,
        lastContent: row.content,
        lastAt: row.created_at,
        unreadCount: 0,
      });
    }
    if (!isMine && !row.read_at) {
      conversations.get(counterpartId)!.unreadCount += 1;
    }
  }

  const groupIds = (groupMemberships ?? []).map((m) => m.group_id);
  const groupMessagesMap = new Map<
    string,
    { lastContent: string; lastAt: string; unreadCount: number }
  >();
  if (groupIds.length > 0) {
    const lastReadByGroup = new Map(
      (groupMemberships ?? []).map((m) => [m.group_id, m.last_read_at]),
    );
    const { data: gRows } = await supabase
      .from("group_messages")
      .select("group_id, sender_id, content, created_at")
      .in("group_id", groupIds)
      .order("created_at", { ascending: false })
      .limit(INBOX_SCAN_LIMIT);

    for (const gm of gRows ?? []) {
      if (!groupMessagesMap.has(gm.group_id)) {
        groupMessagesMap.set(gm.group_id, {
          lastContent: gm.content,
          lastAt: gm.created_at,
          unreadCount: 0,
        });
      }
      const lastRead = lastReadByGroup.get(gm.group_id);
      if (gm.sender_id !== user.id && lastRead && gm.created_at > lastRead) {
        groupMessagesMap.get(gm.group_id)!.unreadCount += 1;
      }
    }
  }

  const combined: Array<{ item: ConversationSummaryForDisplay; sortAt: string }> = [
    ...Array.from(conversations.entries()).map(([id, c]) => ({
      sortAt: c.lastAt,
      item: {
        key: `dm:${id}`,
        kind: "dm" as const,
        href: `/dashboard/messages/${id}`,
        label: c.counterpart.display_name || c.counterpart.username || "未知使用者",
        avatarUrl: getProfileMediaPublicUrl(c.counterpart.avatar_path),
        lastPreview: c.lastContent || "[附件]",
        lastAtDisplay: formatConversationDate(c.lastAt),
        unreadCount: c.unreadCount,
      },
    })),
    ...(groupMemberships ?? []).flatMap((m) => {
      const group = unwrapRelation(m.message_groups);
      if (!group) return [];
      const stats = groupMessagesMap.get(group.id);
      const sortAt = stats?.lastAt ?? group.created_at;
      return [
        {
          sortAt,
          item: {
            key: `group:${group.id}`,
            kind: "group" as const,
            href: `/dashboard/messages/groups/${group.id}`,
            label: group.name,
            avatarUrl: null,
            lastPreview: stats ? (stats.lastContent || "[附件]") : "尚無訊息",
            lastAtDisplay: formatConversationDate(sortAt),
            unreadCount: stats?.unreadCount ?? 0,
          },
        },
      ];
    }),
  ].sort((a, b) => (a.sortAt < b.sortAt ? 1 : a.sortAt > b.sortAt ? -1 : 0));

  const summaries: ConversationSummaryForDisplay[] = combined.map((entry) => entry.item);

  return (
    <MessagesShell sidebar={<ConversationSidebar conversations={summaries} />}>
      {children}
    </MessagesShell>
  );
}
