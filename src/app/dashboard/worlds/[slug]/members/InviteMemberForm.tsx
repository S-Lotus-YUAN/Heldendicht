"use client";

import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import {
  addMember,
  searchInviteCandidates,
  type InviteCandidate,
  type InviteSearchResult,
} from "@/lib/actions/memberships";
import { Avatar } from "@/components/Avatar";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";

/**
 * 用暱稱或網址代號搜尋(debounce),從清單裡選一個人再送出。不支援 Email,
 * 因為「查得到/查不到」本身就能拿來試探某個 Email 有沒有註冊過帳號。
 */
export function InviteMemberForm({
  worldId,
  worldSlug,
}: {
  worldId: string;
  worldSlug: string;
}) {
  const [state, formAction, pending] = useActionState(addMember, undefined);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<{ term: string; result: InviteSearchResult } | null>(null);
  const [selected, setSelected] = useState<InviteCandidate | null>(null);
  const [role, setRole] = useState<"member" | "editor" | "admin">("member");
  const wasPending = useRef(false);

  useEffect(() => {
    const hasError = Boolean(state && ("error" in state || "fieldErrors" in state));
    if (wasPending.current && !pending && !hasError) {
      setSelected(null);
      setQuery("");
      setSearch(null); // 剛加入的人要重新查,才會標成已是成員
    }
    wasPending.current = pending;
  }, [pending, state]);

  const term = query.trim();
  // 開頭的 @ 是網址代號的寫法,中間有 @ 才是 Email
  const looksLikeEmail = term.lastIndexOf("@") > 0;
  const canSearch = !selected && term.replace(/^@/, "") !== "" && !looksLikeEmail;

  useEffect(() => {
    if (!canSearch) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await searchInviteCandidates(worldId, term).catch(() => ({
        error: "搜尋失敗,請稍後再試",
      }));
      // 比較晚回來的舊查詢不能蓋掉新的結果
      if (!cancelled) setSearch({ term, result });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, canSearch, worldId]);

  // 只顯示跟目前輸入相符的結果;還沒回來之前視為搜尋中
  const result = canSearch && search?.term === term ? search.result : null;
  const candidates = result && "candidates" in result ? result.candidates : [];
  const names = candidates.map((c) => c.displayName || c.username);
  const hasSameName = new Set(names).size < names.length;

  function pick(candidate: InviteCandidate) {
    setSelected(candidate);
  }

  function reset() {
    setSelected(null);
    setQuery("");
  }

  return (
    <form
      action={formAction}
      className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <input type="hidden" name="worldId" value={worldId} />
      <input type="hidden" name="worldSlug" value={worldSlug} />
      {selected && <input type="hidden" name="userId" value={selected.id} />}

      <div className="relative flex flex-col gap-1">
        <label htmlFor="username-search" className="text-sm font-medium">
          暱稱或網址代號
        </label>
        {selected ? (
          <div className="flex w-80 max-w-full items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
            <CandidateInfo candidate={selected} />
            <button type="button" onClick={reset} className="shrink-0 text-xs text-muted-foreground underline">
              重新選擇
            </button>
          </div>
        ) : (
          <>
            <input
              id="username-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="輸入對方的暱稱或網址代號"
              autoComplete="off"
              className="w-80 max-w-full rounded-lg border border-border bg-surface px-3 py-2"
            />
            {candidates.length > 0 && (
              <ul className="absolute top-full z-10 mt-1 max-h-72 w-80 max-w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
                {hasSameName && (
                  <li className="border-b border-border px-3 py-2 text-xs text-muted-foreground">
                    有同名的人,請看頭貼、自介和註冊日期。不確定的話,請對方設定網址代號再搜尋。
                  </li>
                )}
                {candidates.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => pick(c)}
                      disabled={c.isMember}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted disabled:cursor-not-allowed disabled:hover:bg-transparent"
                    >
                      <CandidateInfo candidate={c} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="role" className="text-sm font-medium">
          角色
        </label>
        <select
          id="role"
          name="role"
          value={role}
          onChange={(e) => setRole(e.target.value as "member" | "editor" | "admin")}
          className="rounded-lg border border-border bg-surface px-3 py-2"
        >
          <option value="member">一般成員</option>
          <option value="editor">編輯</option>
          <option value="admin">主辦</option>
        </select>
      </div>

      <button
        type="submit"
        disabled={pending || !selected}
        className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
      >
        {pending ? "加入中…" : "加入這個世界觀"}
      </button>

      <div role="status" className="w-full text-sm text-muted-foreground empty:hidden">
        {!selected && looksLikeEmail && "不能用 Email 搜尋,請輸入對方的暱稱或網址代號。"}
        {canSearch && !result && "搜尋中…"}
        {result && "error" in result && result.error}
        {result && "candidates" in result && candidates.length === 0 && (
          <>
            找不到「{term}」。新帳號預設沒有暱稱和網址代號,請對方登入後點右上角自己的名稱,在「個人頁面」至少設定其中一個,就搜尋得到了。
          </>
        )}
      </div>

      {state && "error" in state && (
        <p className="w-full text-sm text-danger">{state.error}</p>
      )}
      {state && "fieldErrors" in state && (
        <p className="w-full text-sm text-danger">
          {Object.values(state.fieldErrors).flat()[0]}
        </p>
      )}
    </form>
  );
}

/** 候選人的一列資料。同名的人要靠頭貼、網址代號、自介和註冊日期分辨。 */
function CandidateInfo({ candidate }: { candidate: InviteCandidate }) {
  return (
    <>
      <Avatar url={getProfileMediaPublicUrl(candidate.avatarPath)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">
          {candidate.displayName || candidate.username}
          {candidate.username && (
            <span className="ml-1 text-xs text-muted-foreground">@{candidate.username}</span>
          )}
          {candidate.isMember && (
            <span className="ml-2 text-xs text-muted-foreground">已經是成員</span>
          )}
        </span>
        {candidate.bio && (
          <span className="block truncate text-xs text-muted-foreground">{candidate.bio}</span>
        )}
        <span className="block text-xs text-muted-foreground">
          {new Date(candidate.createdAt).toLocaleDateString("zh-TW")} 註冊
        </span>
      </span>
    </>
  );
}
