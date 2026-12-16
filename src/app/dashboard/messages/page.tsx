import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { UserSearchBox } from "@/components/UserSearchBox";
import { Avatar } from "@/components/Avatar";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";

export const metadata: Metadata = { title: "私訊" };

type ProfileSummary = {
  id: string;
  username: string | null;
  display_name: string | null;
  email: string | null;
  avatar_path: string | null;
};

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

type MessageRow = {
  sender_id: string;
  recipient_id: string;
  content: string;
  created_at: string;
  read_at: string | null;
  sender: ProfileSummary | ProfileSummary[] | null;
  recipient: ProfileSummary | ProfileSummary[] | null;
};

/** 收件匣預覽最多往回掃這麼多則訊息來分組——見下面的說明。 */
const INBOX_SCAN_LIMIT = 500;

/**
 * 站內私訊收件匣。direct_messages 沒有另外的 conversations 表,這裡直接
 * 撈出「跟我有關的最近 INBOX_SCAN_LIMIT 則訊息」(RLS 已經保證只會拿到我是
 * 寄件人或收件人的那些,不用另外加 .or 過濾),在應用層依對話對象分組,
 * 取每組最新一則當預覽、算未讀數。
 *
 * 這不是完美的分頁(沒有「上一頁/下一頁」),只是把原本「撈出這輩子所有
 * 私訊」的查詢設一個上限,避免隨著訊息量成長而越查越慢。代價是:如果某個
 * 對話的未讀數超過這個掃描範圍、或某個對話完全沒有落在最近 500 則裡,
 * 可能會被少算/漏掉——真要做到準確無上限,需要另外一張 conversations
 * 摘要表,這裡先不做這麼大的 schema 改動。
 */
export default async function MessagesInboxPage() {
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

  const list = Array.from(conversations.entries());

  return (
    <div>
      <h1 className="text-2xl font-semibold">私訊</h1>

      <div className="mt-6">
        <UserSearchBox />
      </div>

      {list.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          目前還沒有任何對話。用上面的搜尋找人,或到別人的個人頁面點「私訊」就可以開始。
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-2">
          {list.map(([counterpartId, convo]) => {
            const label =
              convo.counterpart.display_name ||
              convo.counterpart.username ||
              convo.counterpart.email ||
              "未知使用者";
            const unread = convo.unreadCount > 0;
            return (
              <Link
                key={counterpartId}
                href={`/dashboard/messages/${counterpartId}`}
                className={
                  "flex items-center justify-between gap-3 rounded-lg border px-4 py-3 transition hover:border-primary/50 " +
                  (unread ? "border-primary/40 bg-primary/5" : "border-border bg-surface")
                }
              >
                <div className="relative shrink-0">
                  <Avatar url={getProfileMediaPublicUrl(convo.counterpart.avatar_path)} />
                  {unread && (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-badge-danger-bg ring-2 ring-background" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className={unread ? "font-semibold" : "font-medium"}>{label}</p>
                  <p
                    className={
                      "truncate text-sm " +
                      (unread ? "font-medium text-foreground" : "text-muted-foreground")
                    }
                  >
                    {convo.lastContent || "[附件]"}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span
                    className={
                      "text-xs " + (unread ? "font-medium text-foreground" : "text-muted-foreground")
                    }
                  >
                    {formatConversationDate(convo.lastAt)}
                  </span>
                  {unread && (
                    <span className="rounded-full bg-badge-danger-bg px-2 py-0.5 text-xs text-badge-danger-fg">
                      {convo.unreadCount} 則未讀
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
