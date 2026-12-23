"use client";

import { useEffect, useState, useTransition } from "react";
import {
  addContentViewer,
  removeContentViewer,
  setContentVisibility,
  type VisibilityTarget,
} from "@/lib/actions/contentVisibility";
import { searchUsers, type UserSearchResult } from "@/lib/actions/userSearch";
import {
  describeVisibility,
  visibilityLabel,
  visibilityOptions,
  type ContentVisibility,
} from "@/lib/contentVisibility";

const DEBOUNCE_MS = 300;

/** 條目、補充區塊、附件共用的可見範圍選單,「限指定玩家」時可以管理名單。 */
export function VisibilityControl({
  target,
  visibility,
  viewers,
  isAuthor,
  isStaff,
  isSolo,
}: {
  target: VisibilityTarget;
  visibility: ContentVisibility;
  viewers: { id: string; name: string }[];
  isAuthor: boolean;
  isStaff: boolean;
  isSolo: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);

  const options = visibilityOptions({ current: visibility, isAuthor, isStaff, isSolo });
  const showViewers = visibility === "selected" && !isSolo && (isAuthor || isStaff);

  function run(action: () => Promise<{ error: string } | undefined>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result) setError(result.error);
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

  if (options.length === 0 && !showViewers) return null;

  const viewerIds = new Set(viewers.map((v) => v.id));
  const candidates = query.trim() ? results.filter((r) => !viewerIds.has(r.id)).slice(0, 8) : [];

  return (
    <div className="flex flex-col gap-2 text-sm">
      {options.length > 0 && (
        <label className="flex flex-wrap items-center gap-2">
          <span className="font-medium">可見範圍</span>
          <select
            value={visibility}
            disabled={pending}
            onChange={(e) => {
              const next = options.find((v) => v === e.target.value);
              if (next) run(() => setContentVisibility(target, next));
            }}
            className="rounded-lg border border-border bg-background px-3 py-1.5"
          >
            {options.map((v) => (
              <option key={v} value={v}>
                {visibilityLabel(v, isSolo)}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="text-xs text-muted-foreground">
        {describeVisibility(visibility, target.kind, isSolo)}
      </p>

      {showViewers && (
        <div className="flex flex-col gap-2">
          {viewers.length > 0 ? (
            <ul className="flex flex-col gap-1" aria-label="看得到的玩家">
              {viewers.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-2">
                  <span>{v.name}</span>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`把 ${v.name} 移出名單`}
                    onClick={() => run(() => removeContentViewer(target, v.id))}
                    className="text-xs text-danger underline disabled:opacity-50"
                  >
                    移除
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">名單還是空的,目前沒有其他玩家看得到。</p>
          )}
          {isAuthor && (
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋成員(暱稱或帳號)…"
              aria-label="搜尋要加入名單的成員"
              autoComplete="off"
              className="rounded-lg border border-border bg-background px-3 py-1.5"
            />
          )}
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
                onClick={() => run(() => addContentViewer(target, c.id))}
                className="text-xs underline disabled:opacity-50"
              >
                加入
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
    </div>
  );
}
