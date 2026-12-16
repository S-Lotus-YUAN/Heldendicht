"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";

export type ConversationSummaryForDisplay = {
  id: string;
  label: string;
  avatarUrl: string | null;
  lastPreview: string;
  /** 已經格式化好的時間字串,原因跟 MessageThread.tsx 的 displayTime 一樣——避免 hydration 不對起來。 */
  lastAtDisplay: string;
  unreadCount: number;
};

/**
 * 私訊側欄:對話清單。跟右側的訊息串掛在同一個 layout 底下,換對話
 * 不會讓這個清單跟著重新掛載或重新查詢——只有右側的內容換掉。
 */
export function ConversationSidebar({
  conversations,
}: {
  conversations: ConversationSummaryForDisplay[];
}) {
  const activeId = useSelectedLayoutSegment();
  const [filter, setFilter] = useState("");

  const trimmed = filter.trim().toLowerCase();
  const filtered = trimmed
    ? conversations.filter((c) => c.label.toLowerCase().includes(trimmed))
    : conversations;

  return (
    <div className="flex h-full flex-col rounded-lg border border-border bg-surface">
      <div className="shrink-0 border-b border-border p-4">
        <h1 className="text-xl font-semibold">私訊</h1>
        {conversations.length > 0 && (
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="搜尋對話…"
            className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          />
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {conversations.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">
            目前還沒有任何對話。到別人的個人頁面點「私訊」就可以開始。
          </p>
        ) : filtered.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">沒有符合的對話。</p>
        ) : (
          <div className="flex flex-col gap-1">
            {filtered.map((c) => {
              const active = c.id === activeId;
              const unread = c.unreadCount > 0;
              return (
                <Link
                  key={c.id}
                  href={`/dashboard/messages/${c.id}`}
                  className={
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 transition hover:bg-muted " +
                    (active ? "bg-muted" : unread ? "bg-primary/5" : "")
                  }
                >
                  <div className="relative shrink-0">
                    <Avatar url={c.avatarUrl} />
                    {unread && (
                      <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-badge-danger-bg ring-2 ring-surface" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={"truncate text-sm " + (unread ? "font-semibold" : "font-medium")}>
                      {c.label}
                    </p>
                    <p
                      className={
                        "truncate text-xs " +
                        (unread ? "font-medium text-foreground" : "text-muted-foreground")
                      }
                    >
                      {c.lastPreview}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={
                        "text-[10px] " + (unread ? "font-medium text-foreground" : "text-muted-foreground")
                      }
                    >
                      {c.lastAtDisplay}
                    </span>
                    {unread && (
                      <span className="rounded-full bg-badge-danger-bg px-1.5 py-0.5 text-[10px] text-badge-danger-fg">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
