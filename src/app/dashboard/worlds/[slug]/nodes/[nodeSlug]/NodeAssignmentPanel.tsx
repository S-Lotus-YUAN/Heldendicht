"use client";

import { useEffect, useState, useTransition } from "react";
import {
  assignNode,
  removeNodeAssignment,
  requestNodeAssignment,
  respondNodeAssignment,
  type AssignmentTarget,
} from "@/lib/actions/nodeAssignments";
import { searchUsers, type UserSearchResult } from "@/lib/actions/userSearch";
import type { NodeAssignments } from "@/lib/nodeAssignmentQuery";

const DEBOUNCE_MS = 300;
const PRIMARY =
  "rounded-lg bg-primary px-3 py-1.5 text-primary-foreground hover:bg-primary-hover disabled:opacity-50";
const LINK = "text-xs underline disabled:opacity-50";

/**
 * 條目頁的「填寫人員」。能決定的人在這裡指派、同意或收回;其他成員在這裡申請。
 * 按鈕要不要顯示只是畫面上的判斷,真正的權限在資料庫函式裡。
 */
export function NodeAssignmentPanel({
  target,
  assignments,
  isStaff,
  canRequest,
  isPlaceholder,
  convertOnly,
}: {
  target: AssignmentTarget;
  assignments: NodeAssignments;
  isStaff: boolean;
  canRequest: boolean;
  isPlaceholder: boolean;
  /** Paro 的一般成員指派時,對方只能把待撰寫的條目轉換成角色。 */
  convertOnly: boolean;
}) {
  const { mine, others, canManage } = assignments;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);

  function run(action: () => Promise<{ error: string } | undefined>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result) setError(result.error);
      else onDone?.();
    });
  }

  useEffect(() => {
    if (!query.trim()) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const found = await searchUsers(query);
      if (!cancelled) setResults(found);
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const requests = others.filter((a) => a.status === "requested");
  const active = others.filter((a) => a.status === "active");
  // 待撰寫以外的條目在 Paro 是鎖住的,一般成員指派了對方也不能改。
  const canAssign = canManage && (isPlaceholder || !convertOnly);
  const showRequest = canRequest && !canManage && !mine;
  const listedIds = new Set(active.map((a) => a.userId));
  const candidates = query.trim() ? results.filter((r) => !listedIds.has(r.id)).slice(0, 8) : [];

  if (!mine && !showRequest && !canAssign && others.length === 0) return null;

  return (
    <section className="mt-4 flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
      <h2 className="font-medium">填寫人員</h2>

      {mine && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            {mine.status === "requested"
              ? "你已經申請填寫,等對方同意。"
              : assignments.isAssignee
                ? "你被指派填寫這個條目。"
                : "你被指派填寫這個條目,但目前沒有生效。"}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (mine.status === "requested" || confirm("退出後就不能再編輯這個條目,確定嗎?")) {
                run(() => removeNodeAssignment(target, mine.id));
              }
            }}
            className={LINK}
          >
            {mine.status === "requested" ? "撤回申請" : "退出"}
          </button>
        </div>
      )}

      {showRequest && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => requestNodeAssignment(target, note),
              () => setNote(""),
            );
          }}
        >
          <p className="text-muted-foreground">
            想寫這個條目嗎?
            {isPlaceholder ? "同意後你可以補完內容,或把它轉換成你的角色。" : "同意後你就可以編輯。"}
          </p>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="想怎麼寫(選填)"
            aria-label="申請說明"
            className="rounded-lg border border-border bg-background px-3 py-1.5"
          />
          <button type="submit" disabled={pending} className={`${PRIMARY} self-start`}>
            申請填寫
          </button>
        </form>
      )}

      {requests.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="填寫申請">
          {requests.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <p>
                <span className="font-medium">{a.name}</span> 申請填寫
                {!canManage && ",由條目作者決定"}
              </p>
              {a.note && <p className="whitespace-pre-wrap text-muted-foreground">說明:{a.note}</p>}
              {canManage && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => respondNodeAssignment(target, a.id, true))}
                    className={PRIMARY}
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`婉拒 ${a.name} 的申請`}
                    onClick={() => run(() => respondNodeAssignment(target, a.id, false))}
                    className={LINK}
                  >
                    婉拒
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {active.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="可以填寫的成員">
          {active.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span>{a.name}</span>
              {(canManage || isStaff) && (
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`收回 ${a.name} 的指派`}
                  onClick={() => run(() => removeNodeAssignment(target, a.id))}
                  className={`${LINK} text-danger`}
                >
                  收回
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canAssign && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            {convertOnly
              ? "被指派的成員可以把這個條目轉換成角色。"
              : "被指派的成員可以編輯這個條目,看不到的區塊仍然看不到。"}
            {isPlaceholder && "轉換成角色後,對方會成為建立者,之後不能收回。"}
          </p>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋要指派的成員(暱稱或帳號)…"
            aria-label="搜尋要指派的成員"
            autoComplete="off"
            className="rounded-lg border border-border bg-background px-3 py-1.5"
          />
          {candidates.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2">
              <span>
                {c.display_name || c.username || "未知玩家"}
                {c.username && (
                  <span className="ml-1 text-xs text-muted-foreground">@{c.username}</span>
                )}
              </span>
              <button
                type="button"
                disabled={pending}
                aria-label={`指派 ${c.display_name || c.username || "未知玩家"}`}
                onClick={() =>
                  run(
                    () => assignNode(target, c.id),
                    () => setQuery(""),
                  )
                }
                className={LINK}
              >
                指派
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
