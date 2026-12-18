"use client";

import { useState, useTransition } from "react";
import {
  deleteProfilePost,
  loadFollowingFeed,
  type ProfilePostWithMeta,
} from "@/lib/actions/profilePosts";
import { ProfilePostCard } from "@/components/ProfilePostCard";
import type { MarkdownImage } from "@/components/MarkdownText";

export function FollowingFeedList({
  viewerId,
  initialPosts,
  initialHasMore,
  initialImages,
}: {
  viewerId: string;
  initialPosts: ProfilePostWithMeta[];
  initialHasMore: boolean;
  initialImages: Map<string, MarkdownImage>;
}) {
  const [posts, setPosts] = useState(initialPosts);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [images, setImages] = useState(initialImages);
  const [isLoadingMore, startLoadMore] = useTransition();

  function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    startLoadMore(async () => {
      const result = await loadFollowingFeed(last.created_at);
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
    return (
      <p className="text-sm text-muted-foreground">
        還沒有任何動態——發一篇自己的,或去追蹤一些人看看吧。
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {posts.map((post) => (
        <ProfilePostCard
          key={post.id}
          post={post}
          images={images}
          showAuthor
          viewerId={viewerId}
          canDelete={post.author_id === viewerId}
          canEdit={post.author_id === viewerId}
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
