"use client";

import { useState, useTransition } from "react";
import {
  deleteProfilePost,
  loadProfilePosts,
  type ProfilePostWithMeta,
} from "@/lib/actions/profilePosts";
import { ProfilePostCard } from "@/components/ProfilePostCard";
import type { MarkdownImage } from "@/components/MarkdownText";

/**
 * 純瀏覽用的動態清單(公開檔案頁的摘要區塊、/u/[username]/posts 整頁、
 * 關注動態彙整頁都共用),跟 dashboard 的 ProfilePostsManager 差在這裡
 * 沒有發文表單——只有清單 + 游標翻頁。
 */
export function ProfilePostsList({
  authorId,
  initialPosts,
  initialHasMore,
  initialImages,
  viewerId,
  emptyMessage = "還沒有發布任何動態。",
}: {
  authorId: string;
  initialPosts: ProfilePostWithMeta[];
  initialHasMore: boolean;
  initialImages?: Map<string, MarkdownImage>;
  viewerId?: string;
  emptyMessage?: string;
}) {
  const [posts, setPosts] = useState(initialPosts);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [images, setImages] = useState(initialImages ?? new Map<string, MarkdownImage>());
  const [isLoadingMore, startLoadMore] = useTransition();

  function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    startLoadMore(async () => {
      const result = await loadProfilePosts(authorId, last.created_at);
      setPosts((prev) => [...prev, ...result.posts]);
      setHasMore(result.hasMore);
      setImages((prev) => new Map([...prev, ...result.images]));
    });
  }

  async function handleDelete(postId: string) {
    await deleteProfilePost(postId);
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }

  if (posts.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {posts.map((post) => (
        <ProfilePostCard
          key={post.id}
          post={post}
          images={images}
          viewerId={viewerId}
          canDelete={viewerId != null && viewerId === post.author_id}
          canEdit={viewerId != null && viewerId === post.author_id}
          onDelete={handleDelete}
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
