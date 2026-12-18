"use client";

import { useOptimistic, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { ScrollToBottom } from "@/components/ScrollToBottom";
import {
  loadOlderGroupMessages,
  type DisplayGroupMessage,
} from "@/lib/actions/groupMessages";
import { GroupComposeForm } from "./GroupComposeForm";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function GroupThread({
  groupId,
  initialMessages,
  hasMoreInitially,
  myId,
  myLabel,
  myAvatarUrl,
}: {
  groupId: string;
  initialMessages: DisplayGroupMessage[];
  hasMoreInitially: boolean;
  myId: string;
  myLabel: string;
  myAvatarUrl: string | null;
}) {
  const [earlierMessages, setEarlierMessages] = useState<DisplayGroupMessage[]>([]);
  const [hasMore, setHasMore] = useState(hasMoreInitially);
  const [loadingMore, setLoadingMore] = useState(false);

  const baseMessages = earlierMessages.concat(initialMessages);

  const [messages, addOptimisticMessage] = useOptimistic(
    baseMessages,
    (state, newMessage: DisplayGroupMessage) => [...state, newMessage],
  );

  async function loadMore() {
    const cursor = baseMessages[0]?.createdAtIso;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const res = await loadOlderGroupMessages(groupId, cursor);
      setEarlierMessages((prev) => [...res.messages, ...prev]);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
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
          <p className="m-auto text-sm text-muted-foreground">
            還沒有訊息，打個招呼吧！
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={
                "flex items-end gap-2 " + (m.isMine ? "flex-row-reverse" : "flex-row")
              }
            >
              <Avatar url={m.isMine ? myAvatarUrl : m.senderAvatarUrl} />
              <div
                className={
                  "flex max-w-md flex-col gap-1 " +
                  (m.isMine ? "items-end" : "items-start")
                }
              >
                {!m.isMine && (
                  <span className="px-1 text-[11px] text-muted-foreground">
                    {m.senderLabel}
                  </span>
                )}
                <div
                  className={
                    "whitespace-pre-wrap rounded-lg px-3 py-2 text-sm " +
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
                                (m.isMine
                                  ? "border-primary-foreground/30"
                                  : "border-border")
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
                              (m.isMine
                                ? "border-primary-foreground/30"
                                : "border-border")
                            }
                          >
                            <span className="truncate">{a.fileName}</span>
                            <span className="shrink-0 opacity-70">
                              {formatSize(a.fileSize)}
                            </span>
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
            </div>
          ))
        )}
        <ScrollToBottom key={messages.length - earlierMessages.length} />
      </div>

      <GroupComposeForm
        groupId={groupId}
        myId={myId}
        myLabel={myLabel}
        myAvatarUrl={myAvatarUrl}
        addOptimisticMessage={addOptimisticMessage}
      />
    </div>
  );
}
