"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Avatar } from "@/components/Avatar";
import { ScrollToBottom } from "@/components/ScrollToBottom";
import {
  loadOlderGroupMessages,
  sendGroupMessage,
  type DisplayGroupMessage,
} from "@/lib/actions/groupMessages";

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
  const [olderMessages, setOlderMessages] = useState<DisplayGroupMessage[]>([]);
  const [hasMore, setHasMore] = useState(hasMoreInitially);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [, startSend] = useTransition();

  const [optimisticLatest, addOptimistic] = useOptimistic<
    DisplayGroupMessage[],
    string
  >(initialMessages, (state, content) => [
    ...state,
    {
      id: `optimistic-${Date.now()}`,
      isMine: true,
      senderId: myId,
      senderLabel: myLabel,
      senderAvatarUrl: myAvatarUrl,
      content,
      displayTime: "",
      createdAtIso: new Date().toISOString(),
      pending: true,
    },
  ]);

  const messages = [...olderMessages, ...optimisticLatest];

  async function handleLoadOlder() {
    const oldest = messages[0];
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await loadOlderGroupMessages(groupId, oldest.createdAtIso);
      setOlderMessages((prev) => [...res.messages, ...prev]);
      setHasMore(res.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setError(null);
    setDraft("");

    startSend(async () => {
      addOptimistic(trimmed);
      const res = await sendGroupMessage(groupId, trimmed);
      if (res.error) {
        setError(res.error);
        setDraft(trimmed);
      }
    });
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {hasMore && (
          <button
            type="button"
            onClick={handleLoadOlder}
            disabled={loadingOlder}
            className="mx-auto text-xs text-muted-foreground underline disabled:opacity-50"
          >
            {loadingOlder ? "載入中…" : "載入更早的訊息"}
          </button>
        )}

        {messages.length === 0 && (
          <p className="m-auto text-sm text-muted-foreground">
            還沒有訊息，打個招呼吧！
          </p>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={
              "flex items-end gap-2 " +
              (m.isMine ? "flex-row-reverse" : "flex-row")
            }
          >
            <Avatar url={m.isMine ? myAvatarUrl : m.senderAvatarUrl} />
            <div
              className={
                "flex max-w-[75%] flex-col gap-1 " +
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
                  "rounded-lg px-3 py-2 text-sm whitespace-pre-wrap break-words " +
                  (m.isMine
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background") +
                  (m.pending ? " opacity-70" : "")
                }
              >
                {m.content}
              </div>
              {m.displayTime && (
                <span className="px-1 text-[10px] text-muted-foreground">
                  {m.displayTime}
                </span>
              )}
            </div>
          </div>
        ))}
        <ScrollToBottom />
      </div>

      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-border p-3"
      >
        {error && <p className="mb-1.5 text-xs text-danger">{error}</p>}
        <div className="flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="輸入群組訊息…"
            maxLength={4000}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="shrink-0 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            傳送
          </button>
        </div>
      </form>
    </>
  );
}
