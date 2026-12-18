"use client";

import { useRef, useState, useTransition } from "react";
import {
  createProfilePost,
  deleteProfilePost,
  loadProfilePosts,
  type ProfilePostWithMeta,
} from "@/lib/actions/profilePosts";
import { ProfilePostCard } from "@/components/ProfilePostCard";
import type { MarkdownImage } from "@/components/MarkdownText";

/**
 * Dashboard「我的動態」管理頁——跟 WorldAnnouncementsEditor 同一種結構
 * (發文表單 + 清單),但動態是帳號層級的個人牆,不是世界觀公告,而且
 * 支援讚/留言,所以清單部分直接共用 ProfilePostCard(跟公開檔案頁、
 * 關注動態彙整頁同一個元件),這裡只負責發文表單跟「載入更多」游標翻頁。
 */
export function ProfilePostsManager({
  userId,
  initialPosts,
  initialHasMore,
  initialImages,
}: {
  userId: string;
  initialPosts: ProfilePostWithMeta[];
  initialHasMore: boolean;
  initialImages: Map<string, MarkdownImage>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createPending, setCreatePending] = useState(false);

  const [posts, setPosts] = useState(initialPosts);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [images, setImages] = useState(initialImages);
  const [isLoadingMore, startLoadMore] = useTransition();

  async function submitCreate(formData: FormData) {
    setCreatePending(true);
    setCreateError(null);
    const result = await createProfilePost(undefined, formData);
    if (result && "error" in result) {
      setCreateError(result.error);
    } else if (result && "fieldErrors" in result) {
      setCreateError(Object.values(result.fieldErrors).flat()[0]);
    } else if (result && "post" in result) {
      setPosts((prev) => [result.post, ...prev]);
      formRef.current?.reset();
    }
    setCreatePending(false);
  }

  function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    startLoadMore(async () => {
      const result = await loadProfilePosts(userId, last.created_at);
      setPosts((prev) => [...prev, ...result.posts]);
      setHasMore(result.hasMore);
      setImages((prev) => new Map([...prev, ...result.images]));
    });
  }

  async function handleDelete(postId: string) {
    await deleteProfilePost(postId);
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        ref={formRef}
        action={(formData) => {
          void submitCreate(formData);
        }}
        className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3"
      >
        <label htmlFor="new-post-content" className="text-sm font-medium">
          發布動態
        </label>
        <textarea
          id="new-post-content"
          name="content"
          placeholder="分享一些近況…"
          required
          rows={3}
          className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm"
        />
        <fieldset className="flex gap-4 text-sm">
          <label className="flex items-center gap-1">
            <input type="radio" name="visibility" value="public" defaultChecked />
            公開
          </label>
          <label className="flex items-center gap-1">
            <input type="radio" name="visibility" value="followers" />
            僅追蹤者
          </label>
        </fieldset>
        <button
          type="submit"
          disabled={createPending}
          className="w-fit rounded-lg bg-primary px-4 py-1.5 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {createPending ? "發布中…" : "+ 發布"}
        </button>
        {createError && <p className="text-sm text-danger">{createError}</p>}
      </form>

      {posts.length === 0 && (
        <p className="text-sm text-muted-foreground">還沒有發布任何動態。</p>
      )}

      {posts.map((post) => (
        <ProfilePostCard
          key={post.id}
          post={post}
          images={images}
          canDelete
          canEdit
          onDelete={handleDelete}
          viewerId={userId}
        />
      ))}

      {hasMore && (
        <button
          type="button"
          onClick={loadMore}
          disabled={isLoadingMore}
          className="w-fit text-sm text-muted-foreground underline disabled:opacity-50"
        >
          {isLoadingMore ? "載入中…" : "載入更多"}
        </button>
      )}
    </div>
  );
}
