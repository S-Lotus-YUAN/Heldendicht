"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { searchUsers, type UserSearchResult } from "@/lib/actions/userSearch";
import { createMessageGroup } from "@/lib/actions/groupMessages";

export function CreateGroupModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [selected, setSelected] = useState<UserSearchResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [submitting, startSubmit] = useTransition();

  if (!open) return null;

  function handleQueryChange(next: string) {
    setQuery(next);
    if (!next.trim()) {
      setResults([]);
      return;
    }
    startSearch(async () => {
      const list = await searchUsers(next);
      setResults(list);
    });
  }

  function toggleUser(u: UserSearchResult) {
    setSelected((prev) =>
      prev.some((x) => x.id === u.id)
        ? prev.filter((x) => x.id !== u.id)
        : [...prev, u],
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startSubmit(async () => {
      const res = await createMessageGroup(
        name,
        selected.map((u) => u.id),
      );
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setName("");
      setQuery("");
      setResults([]);
      setSelected([]);
      onClose();
      router.push(`/dashboard/messages/groups/${res.groupId}`);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="建立群組"
        className="w-full max-w-md rounded-lg border border-border bg-surface p-5 shadow-lg"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">建立群組</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="new-group-name" className="text-sm font-medium">
              群組名稱
            </label>
            <input
              id="new-group-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：跑團討論室"
              maxLength={80}
              required
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="new-group-search" className="text-sm font-medium">
              邀請成員
            </label>
            <input
              id="new-group-search"
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="搜尋使用者名稱或代號…"
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
          </div>

          {selected.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selected.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleUser(u)}
                  className="rounded-full bg-primary/15 px-2.5 py-1 text-xs text-foreground hover:bg-primary/25"
                >
                  {u.display_name || u.username || "使用者"} ✕
                </button>
              ))}
            </div>
          )}

          {query.trim() && (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-border bg-background p-1.5">
              {searching ? (
                <p className="p-2 text-xs text-muted-foreground">搜尋中…</p>
              ) : results.length === 0 ? (
                <p className="p-2 text-xs text-muted-foreground">找不到符合的使用者。</p>
              ) : (
                results.map((u) => {
                  const picked = selected.some((x) => x.id === u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleUser(u)}
                      className={
                        "flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-sm hover:bg-muted " +
                        (picked ? "bg-muted font-medium" : "")
                      }
                    >
                      <span className="truncate">
                        {u.display_name || u.username || "未知使用者"}
                        {u.username && (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            @{u.username}
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-primary">
                        {picked ? "已選" : "+ 加入"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {error && <p className="text-sm text-danger">{error}</p>}

          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-primary px-4 py-1.5 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {submitting ? "建立中…" : "建立群組"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
