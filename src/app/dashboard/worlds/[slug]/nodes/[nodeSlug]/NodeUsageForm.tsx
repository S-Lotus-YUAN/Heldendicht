"use client";

import { useEffect, useState, useTransition } from "react";
import {
  grantNodeUsage,
  revokeNodeUsage,
  setNodeOfficial,
  setUsagePermission,
} from "@/lib/actions/nodeUsage";
import { searchUsers, type UserSearchResult } from "@/lib/actions/userSearch";
import {
  USAGE_PERMISSIONS,
  USAGE_PERMISSION_LABEL,
  describeNodeUsage,
  type NodeUsage,
} from "@/lib/nodeUsage";

const DEBOUNCE_MS = 300;

/**
 * 條目的官方/非官方與授權設定。官方開關給主辦/編輯,授權範圍給建立者,
 * 其他人只看得到說明文字。
 */
export function NodeUsageForm({
  nodeId,
  worldSlug,
  nodeSlug,
  usage,
  canSetOfficial,
  canSetPermission,
  viewerIsGranted,
  grantees,
}: {
  nodeId: string;
  worldSlug: string;
  nodeSlug: string;
  usage: NodeUsage;
  canSetOfficial: boolean;
  canSetPermission: boolean;
  viewerIsGranted: boolean;
  grantees: { id: string; name: string }[];
}) {
  const target = { nodeId, worldSlug, nodeSlug };
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);

  const permission = usage.kind === "unofficial" ? usage.permission : null;
  const showGrants = canSetPermission && permission === "granted";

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

  const grantedIds = new Set(grantees.map((g) => g.id));
  const candidates = query.trim() ? results.filter((r) => !grantedIds.has(r.id)).slice(0, 8) : [];

  return (
    <section className="mt-4 rounded-lg border border-border bg-surface p-4 text-sm">
      <h2 className="font-medium">使用授權</h2>
      <p className="mt-1 text-muted-foreground">{describeNodeUsage(usage, viewerIsGranted)}</p>

      {canSetOfficial && (
        <label className="mt-3 flex items-center gap-2">
          <input
            type="checkbox"
            checked={usage.kind === "official"}
            disabled={pending}
            onChange={(e) => {
              const next = e.target.checked;
              run(() => setNodeOfficial(target, next));
            }}
          />
          官方條目(一般玩家可以自由取用)
        </label>
      )}

      {canSetPermission && permission && (
        <div className="mt-3 flex flex-col gap-1">
          <label htmlFor="usage_permission" className="font-medium">
            誰可以使用這個設定
          </label>
          <select
            id="usage_permission"
            value={permission}
            disabled={pending}
            onChange={(e) => {
              const next = USAGE_PERMISSIONS.find((p) => p === e.target.value);
              if (next) run(() => setUsagePermission(target, next));
            }}
            className="w-56 rounded-lg border border-border bg-background px-3 py-2"
          >
            {USAGE_PERMISSIONS.map((p) => (
              <option key={p} value={p}>
                {USAGE_PERMISSION_LABEL[p]}
              </option>
            ))}
          </select>
        </div>
      )}

      {showGrants && (
        <div className="mt-3 flex flex-col gap-2">
          {grantees.length > 0 ? (
            <ul className="flex flex-col gap-1" aria-label="已授權的人">
              {grantees.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-2">
                  <span>{g.name}</span>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`收回 ${g.name} 的授權`}
                    onClick={() => run(() => revokeNodeUsage(target, g.id))}
                    className="text-xs text-danger underline disabled:opacity-50"
                  >
                    收回
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">還沒有授權給任何人。</p>
          )}
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋要授權的人(暱稱或帳號)…"
            aria-label="搜尋要授權的人"
            autoComplete="off"
            className="rounded-lg border border-border bg-background px-3 py-2"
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
                onClick={() => run(() => grantNodeUsage(target, c.id))}
                className="text-xs underline disabled:opacity-50"
              >
                授權
              </button>
            </div>
          ))}
        </div>
      )}

      {error && <p className="mt-2 text-danger">{error}</p>}
    </section>
  );
}
