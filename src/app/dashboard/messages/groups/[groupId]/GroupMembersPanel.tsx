"use client";

import { useState, useTransition } from "react";
import { Avatar } from "@/components/Avatar";
import { searchUsers, type UserSearchResult } from "@/lib/actions/userSearch";
import { addGroupMembers, leaveMessageGroup } from "@/lib/actions/groupMessages";

export type GroupMemberItem = {
  id: string;
  label: string;
  avatarUrl: string | null;
};

export function GroupMembersPanel({
  groupId,
  members,
}: {
  groupId: string;
  members: GroupMemberItem[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [inviting, startInvite] = useTransition();
  const [leaving, startLeave] = useTransition();

  const existingIds = new Set(members.map((m) => m.id));

  function handleSearch(next: string) {
    setQuery(next);
    setFeedback(null);
    if (!next.trim()) {
      setResults([]);
      return;
    }
    startSearch(async () => {
      const list = await searchUsers(next);
      setResults(list.filter((u) => !existingIds.has(u.id)));
    });
  }

  function handleInvite(userId: string) {
    setFeedback(null);
    startInvite(async () => {
      const res = await addGroupMembers(groupId, [userId]);
      if (res.error) {
        setFeedback(res.error);
      } else {
        setQuery("");
        setResults([]);
        setFeedback("已邀請加入群組");
      }
    });
  }

  function handleLeave() {
    startLeave(async () => {
      await leaveMessageGroup(groupId);
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-muted"
      >
        成員 ({members.length})
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-72 rounded-lg border border-border bg-surface p-3 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">群組成員 ({members.length})</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              ✕
            </button>
          </div>

          <ul className="mt-2 flex max-h-40 flex-col gap-1.5 overflow-y-auto">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 text-xs">
                <Avatar url={m.avatarUrl} />
                <span className="truncate">{m.label}</span>
              </li>
            ))}
          </ul>

          <div className="mt-3 border-t border-border pt-3">
            <label htmlFor="group-invite-input" className="text-xs font-medium">
              邀請新成員
            </label>
            <input
              id="group-invite-input"
              type="text"
              value={query}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder="搜尋使用者…"
              className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 text-xs"
            />
            {query.trim() && (
              <div className="mt-1.5 max-h-32 overflow-y-auto rounded border border-border bg-background p-1">
                {searching ? (
                  <p className="p-1.5 text-xs text-muted-foreground">搜尋中…</p>
                ) : results.length === 0 ? (
                  <p className="p-1.5 text-xs text-muted-foreground">沒有可邀請的使用者。</p>
                ) : (
                  results.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      disabled={inviting}
                      onClick={() => handleInvite(u.id)}
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs hover:bg-muted disabled:opacity-50"
                    >
                      <span className="truncate">
                        {u.display_name || u.username || "使用者"}
                      </span>
                      <span className="text-primary">+ 邀請</span>
                    </button>
                  ))
                )}
              </div>
            )}
            {feedback && <p className="mt-1 text-xs text-muted-foreground">{feedback}</p>}
          </div>

          <div className="mt-3 border-t border-border pt-2">
            <button
              type="button"
              disabled={leaving}
              onClick={handleLeave}
              className="w-full rounded border border-danger/40 px-2.5 py-1 text-xs text-danger hover:bg-danger/10 disabled:opacity-50"
            >
              {leaving ? "退出中…" : "退出群組"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
