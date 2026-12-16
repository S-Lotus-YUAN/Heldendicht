"use client";

import { useOptimistic, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { ScrollToBottom } from "@/components/ScrollToBottom";
import { loadOlderMessages } from "@/lib/actions/messages";
import { MessageComposeForm } from "./MessageComposeForm";

export type DisplayAttachment = {
  id: string;
  kind: "image" | "file";
  fileName: string;
  url: string | null;
  fileSize: number;
};

export type DisplayMessage = {
  id: string;
  isMine: boolean;
  content: string;
  /**
   * 已經格式化好、可以直接顯示的時間字串(由伺服器端算好再傳進來)。
   * 不能在這個 client component 裡用 new Date().toLocaleString() 現算,
   * 否則伺服器跟瀏覽器的 ICU 在地化資料不一定一致,會讓 hydration 對不起來
   * (React error #418)。樂觀訊息因為 pending 時不會顯示這欄,留空字串即可。
   */
  displayTime: string;
  /** 分頁用的原始時間戳記(ISO),「載入更早的訊息」要靠它當游標。 */
  createdAtIso: string;
  attachments: DisplayAttachment[];
  /** 只有樂觀新增、還沒真的送出成功的訊息才會是 true。 */
  pending?: boolean;
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * 訊息串本體+樂觀更新:按下傳送的當下就把訊息插進畫面(見
 * MessageComposeForm 怎麼呼叫 addOptimisticMessage),不用等
 * server action 跑完、頁面重新整理才看到自己剛打的字。真正送出
 * 成功後,sendMessage 裡的 revalidatePath 會讓 initialMessages
 * 換成含有新訊息的最新資料,這個暫時的樂觀項目就會被換掉——不是
 * 消失再出現,是無縫接上同一則訊息的「真版本」。
 */
export function MessageThread({
  initialMessages,
  hasMoreInitially,
  recipientId,
  myAvatarUrl,
  counterpartAvatarUrl,
}: {
  initialMessages: DisplayMessage[];
  hasMoreInitially: boolean;
  recipientId: string;
  myAvatarUrl: string | null;
  counterpartAvatarUrl: string | null;
}) {
  const [earlierMessages, setEarlierMessages] = useState<DisplayMessage[]>([]);
  const [hasMore, setHasMore] = useState(hasMoreInitially);
  const [loadingMore, setLoadingMore] = useState(false);

  const baseMessages = earlierMessages.concat(initialMessages);

  const [messages, addOptimisticMessage] = useOptimistic(
    baseMessages,
    (state, newMessage: DisplayMessage) => [...state, newMessage],
  );

  async function loadMore() {
    const cursor = baseMessages[0]?.createdAtIso;
    if (!cursor) return;
    setLoadingMore(true);
    const result = await loadOlderMessages(recipientId, cursor);
    setEarlierMessages((prev) => [...result.messages, ...prev]);
    setHasMore(result.hasMore);
    setLoadingMore(false);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
        {hasMore && (
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="self-center rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground transition hover:bg-muted disabled:opacity-50"
          >
            {loadingMore ? "載入中…" : "載入更早的訊息"}
          </button>
        )}
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">目前還沒有訊息,傳第一則打招呼吧。</p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={"flex items-end gap-2 " + (m.isMine ? "flex-row-reverse" : "flex-row")}
            >
              <Avatar url={m.isMine ? myAvatarUrl : counterpartAvatarUrl} />
              <div
                className={
                  "max-w-md whitespace-pre-wrap rounded-lg px-3 py-2 text-sm " +
                  (m.isMine
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-surface") +
                  (m.pending ? " opacity-70" : "")
                }
              >
                {m.content && <p>{m.content}</p>}
                {m.attachments.length > 0 && (
                  <div className={"flex flex-wrap gap-2" + (m.content ? " mt-2" : "")}>
                    {m.attachments.map((a) => {
                      if (!a.url) {
                        return (
                          <span
                            key={a.id}
                            className={
                              "flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs " +
                              (m.isMine ? "border-primary-foreground/30" : "border-border")
                            }
                          >
                            <span className="truncate">{a.fileName}</span>
                          </span>
                        );
                      }
                      return a.kind === "image" ? (
                        <a key={a.id} href={a.url} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域 */}
                          <img
                            src={a.url}
                            alt={a.fileName}
                            className="h-32 w-32 rounded-md object-cover"
                          />
                        </a>
                      ) : (
                        <a
                          key={a.id}
                          href={a.url}
                          target="_blank"
                          rel="noreferrer"
                          className={
                            "flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs underline " +
                            (m.isMine ? "border-primary-foreground/30" : "border-border")
                          }
                        >
                          <span className="truncate">{a.fileName}</span>
                          <span className="shrink-0 opacity-70">{formatSize(a.fileSize)}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
                <p
                  className={
                    "mt-1 text-[10px] " +
                    (m.isMine ? "text-primary-foreground/70" : "text-muted-foreground")
                  }
                >
                  {m.pending ? "傳送中…" : m.displayTime}
                </p>
              </div>
            </div>
          ))
        )}
        {/* key 刻意扣掉 earlierMessages.length——往前翻頁載入更早的訊息時
            不該被拉回底部,只有新訊息(樂觀或真的)加到尾端時才要捲到底。
            這個錨點留在可捲動區域「裡面」,捲的是訊息清單本身,不是整頁。 */}
        <ScrollToBottom key={messages.length - earlierMessages.length} />
      </div>

      <MessageComposeForm recipientId={recipientId} addOptimisticMessage={addOptimisticMessage} />
    </div>
  );
}
