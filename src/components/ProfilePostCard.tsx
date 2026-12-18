"use client";

import { useState } from "react";
import Link from "next/link";
import { formatRelativeTime } from "@/lib/formatRelativeTime";
import { MarkdownText, type MarkdownImage } from "@/components/MarkdownText";
import {
  likePost,
  unlikePost,
  loadComments,
  addComment,
  deleteComment,
  type ProfilePostWithMeta,
  type ProfilePostComment,
} from "@/lib/actions/profilePosts";

const VISIBILITY_LABEL = { public: "公開", followers: "僅追蹤者" } as const;

/**
 * 一則動態的顯示卡,給「我的動態」管理頁、公開檔案頁跟「關注動態」彙整
 * 頁共用。讚/留言都是前端局部更新(不整頁 revalidate),跟 FollowButton
 * 同一種樂觀更新手法。
 */
export function ProfilePostCard({
  post,
  images,
  showAuthor,
  canDelete,
  onDelete,
  viewerId,
}: {
  post: ProfilePostWithMeta;
  images?: Map<string, MarkdownImage>;
  /** 混合多個作者的清單(例如關注動態彙整頁)才需要顯示是誰發的。 */
  showAuthor?: boolean;
  canDelete?: boolean;
  onDelete?: (postId: string) => void;
  /** 用來判斷留言的「刪除」按鈕該不該顯示(自己的留言,或這則動態的作者)。 */
  viewerId?: string;
}) {
  const [liked, setLiked] = useState(post.likedByViewer);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [likePending, setLikePending] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<ProfilePostComment[] | null>(null);
  const [commentCount, setCommentCount] = useState(post.commentCount);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentPending, setCommentPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggleLike() {
    setLikePending(true);
    setError(null);
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikeCount((n) => n + (wasLiked ? -1 : 1));
    const result = wasLiked ? await unlikePost(post.id) : await likePost(post.id);
    if ("error" in result) {
      setLiked(wasLiked);
      setLikeCount((n) => n + (wasLiked ? 1 : -1));
      setError(result.error);
    }
    setLikePending(false);
  }

  async function openComments() {
    setCommentsOpen((v) => !v);
    if (!commentsOpen && comments === null) {
      setComments(await loadComments(post.id));
    }
  }

  async function submitComment() {
    const content = commentDraft.trim();
    if (!content) return;
    setCommentPending(true);
    setError(null);
    const result = await addComment(post.id, content);
    if ("error" in result) {
      setError(result.error);
    } else {
      setComments((prev) => [...(prev ?? []), result.comment]);
      setCommentCount((n) => n + 1);
      setCommentDraft("");
    }
    setCommentPending(false);
  }

  async function removeComment(commentId: string) {
    if (!confirm("確定要刪除這則留言嗎?")) return;
    try {
      await deleteComment(commentId);
      setComments((prev) => (prev ?? []).filter((c) => c.id !== commentId));
      setCommentCount((n) => Math.max(0, n - 1));
    } catch {
      setError("刪除留言失敗,或你沒有權限");
    }
  }

  const edited = post.updated_at !== post.created_at;
  const authorLabel = post.author?.display_name || post.author?.username || "使用者";

  return (
    <div className="sticky-note rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {showAuthor &&
          (post.author?.username ? (
            <Link
              href={`/u/${post.author.username}`}
              className="font-medium text-foreground hover:underline"
            >
              {authorLabel}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{authorLabel}</span>
          ))}
        <span>{formatRelativeTime(post.created_at)}</span>
        {edited && <span>(已編輯)</span>}
        <span className="rounded-full bg-badge-neutral-bg px-2 py-0.5 text-badge-neutral-fg">
          {VISIBILITY_LABEL[post.visibility]}
        </span>
        {canDelete && (
          <button
            type="button"
            onClick={() => {
              if (confirm("確定要刪除這則動態嗎?")) onDelete?.(post.id);
            }}
            className="ml-auto text-danger underline"
          >
            刪除
          </button>
        )}
      </div>

      <div className="mt-2">
        <MarkdownText text={post.content} images={images} size="base" />
      </div>

      <div className="mt-3 flex items-center gap-4 text-sm">
        <button
          type="button"
          onClick={() => void toggleLike()}
          disabled={likePending}
          className={
            "flex items-center gap-1 rounded-lg border px-2 py-1 transition disabled:opacity-50 " +
            (liked
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-background hover:bg-muted")
          }
        >
          {liked ? "已讚" : "讚"} {likeCount > 0 && likeCount}
        </button>
        <button
          type="button"
          onClick={() => void openComments()}
          className="text-muted-foreground underline"
        >
          留言 {commentCount > 0 && `(${commentCount})`}
        </button>
      </div>

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      {commentsOpen && (
        <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          {comments === null ? (
            <p className="text-xs text-muted-foreground">載入中…</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-muted-foreground">還沒有留言。</p>
          ) : (
            comments.map((c) => {
              const canDeleteComment =
                viewerId != null && (c.author_id === viewerId || post.author_id === viewerId);
              return (
                <div key={c.id} className="flex items-start justify-between gap-2 text-sm">
                  <p>
                    <span className="font-medium">
                      {c.author?.display_name || c.author?.username || "使用者"}
                    </span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {formatRelativeTime(c.created_at)}
                    </span>
                    <span className="block whitespace-pre-wrap text-muted-foreground">
                      {c.content}
                    </span>
                  </p>
                  {canDeleteComment && (
                    <button
                      type="button"
                      onClick={() => void removeComment(c.id)}
                      className="shrink-0 text-xs text-danger underline"
                    >
                      刪除
                    </button>
                  )}
                </div>
              );
            })
          )}

          <div className="mt-1 flex gap-2">
            <input
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              placeholder="留言…"
              className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
            />
            <button
              type="button"
              onClick={() => void submitComment()}
              disabled={commentPending || !commentDraft.trim()}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              送出
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
