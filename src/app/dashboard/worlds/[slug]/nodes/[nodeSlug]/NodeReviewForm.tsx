"use client";

import { useState } from "react";
import { requestNodeChange, reviewNode } from "@/lib/actions/nodes";

/**
 * staff 審核節點用的表單——核准/駁回/(已核准的話)打回審核中,搭配一個
 * 選填的審核意見留言給建立者看。決定的動作是直接呼叫 Server Action,
 * 不是傳統 <form action> 綁定,因為要一起把 textarea 的內容送出去。
 */
export function NodeReviewForm({
  nodeId,
  worldSlug,
  nodeSlug,
  status,
  existingNote,
  isPlaceholder,
  canRequestChange,
}: {
  nodeId: string;
  worldSlug: string;
  nodeSlug: string;
  status: "pending" | "approved" | "rejected";
  existingNote: string | null;
  /** WikiLink 自動建立、還沒補完類型/內文的待撰寫節點——核准按鈕先停用,
   * 避免 staff 誤核准一個還沒有內容的佔位節點。 */
  isPlaceholder: boolean;
  /** 非官方條目可以要求建立者修改或刪除。 */
  canRequestChange: boolean;
}) {
  const [note, setNote] = useState(existingNote ?? "");
  const [pending, setPending] = useState(false);

  async function handle(decision: "approved" | "rejected" | "pending") {
    setPending(true);
    try {
      await reviewNode(nodeId, worldSlug, nodeSlug, decision, note);
    } finally {
      setPending(false);
    }
  }

  async function request(kind: "modify" | "delete") {
    setPending(true);
    try {
      await requestNodeChange(nodeId, worldSlug, nodeSlug, kind, note);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
      <label htmlFor="review-note" className="text-sm font-medium">
        {canRequestChange ? "審核意見(要求修改或刪除時必填,會顯示給建立者看)" : "審核意見(選填,會顯示給建立者看)"}
      </label>
      <textarea
        id="review-note"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="例如「這段設定跟世界觀衝突,請修改」"
        className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
      />
      {isPlaceholder && status !== "approved" && (
        <p className="text-xs text-muted-foreground">
          這是 WikiLink 自動建立的待撰寫條目,請先請建立者補上類型跟內文才能核准。
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {status !== "approved" && (
          <button
            type="button"
            disabled={pending || isPlaceholder}
            onClick={() => void handle("approved")}
            className="rounded-lg bg-success px-3 py-1.5 text-sm text-success-foreground transition hover:bg-success-hover disabled:opacity-50"
          >
            核准
          </button>
        )}
        {status !== "rejected" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => void handle("rejected")}
            className="rounded-lg bg-danger px-3 py-1.5 text-sm text-danger-foreground transition hover:bg-danger-hover disabled:opacity-50"
          >
            駁回
          </button>
        )}
        {canRequestChange &&
          (["modify", "delete"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              disabled={pending || !note.trim()}
              onClick={() => void request(kind)}
              className="rounded-lg border border-danger px-3 py-1.5 text-sm text-danger hover:bg-muted disabled:opacity-50"
            >
              {kind === "modify" ? "要求修改" : "要求刪除"}
            </button>
          ))}
        {status === "approved" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => void handle("pending")}
            className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
          >
            打回審核中
          </button>
        )}
      </div>
    </div>
  );
}
