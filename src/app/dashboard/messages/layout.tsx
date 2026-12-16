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
  email: string | null;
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

  const { data: rows } = await supabase
    .from("direct_messages")
    .select(
      "sender_id, recipient_id, content, created_at, read_at, sender:profiles!direct_messages_sender_id_fkey(id, username, display_name, email, avatar_path), recipient:profiles!direct_messages_recipient_id_fkey(id, username, display_name, email, avatar_path)",
    )
    .order("created_at", { ascending: false })
    .limit(INBOX_SCAN_LIMIT)
    .returns<MessageRow[]>();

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

  const summaries: ConversationSummaryForDisplay[] = Array.from(conversations.entries()).map(
    ([id, c]) => ({
      id,
      label: c.counterpart.display_name || c.counterpart.username || c.counterpart.email || "未知使用者",
      avatarUrl: getProfileMediaPublicUrl(c.counterpart.avatar_path),
      lastPreview: c.lastContent || "[附件]",
      lastAtDisplay: formatConversationDate(c.lastAt),
      unreadCount: c.unreadCount,
    }),
  );

  return (
    <MessagesShell sidebar={<ConversationSidebar conversations={summaries} />}>
      {children}
    </MessagesShell>
  );
}
