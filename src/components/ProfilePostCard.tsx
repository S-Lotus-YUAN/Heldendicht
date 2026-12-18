"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import * as motion from "motion/react-client";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { formatRelativeTime } from "@/lib/formatRelativeTime";
import { MarkdownText, type MarkdownImage } from "@/components/MarkdownText";
import { MarkdownToolbar, type MarkdownImageUploadResult } from "@/components/MarkdownToolbar";
import { createClient } from "@/lib/supabase/client";
import {
  likePost,
  unlikePost,
  loadComments,
  addComment,
  deleteComment,
  updateProfilePost,
  type ProfilePostWithMeta,
  type ProfilePostComment,
} from "@/lib/actions/profilePosts";
import {
  createProfilePostAttachmentUploadTicket,
  finalizeProfilePostAttachmentUpload,
} from "@/lib/actions/profilePostAttachments";
import type { PostVisibility } from "@/lib/supabase/database.types";

const VISIBILITY_LABEL = { public: "公開", followers: "僅追蹤者" } as const;
const PROFILE_POST_ATTACHMENTS_BUCKET = "profile-post-attachments";

/**
 * 一則動態的顯示卡,給「我的動態」管理頁、公開檔案頁跟「關注動態」彙整
 * 頁共用。讚/留言/編輯都是前端局部更新(不整頁 revalidate)——這幾個清單
 * 元件(ProfilePostsManager/ProfilePostsList/FollowingFeedList)各自用
 * client state 管著自己撈到的那批貼文,不是直接吃 server 重新整頁後的
 * 新 props,所以編輯/上傳圖片的結果要直接反映在這張卡片自己的 state 上,
 * 不能依賴 revalidatePath 讓父層重新渲染。
 */
export function ProfilePostCard({
  post,
  images,
  showAuthor,
  canDelete,
  canEdit,
  onDelete,
  viewerId,
}: {
  post: ProfilePostWithMeta;
  images?: Map<string, MarkdownImage>;
  /** 混合多個作者的清單(例如關注動態彙整頁)才需要顯示是誰發的。 */
  showAuthor?: boolean;
  canDelete?: boolean;
  canEdit?: boolean;
  onDelete?: (postId: string) => void;
  /** 用來判斷留言的「刪除」按鈕該不該顯示(自己的留言,或這則動態的作者)。 */
  viewerId?: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  const [liked, setLiked] = useState(post.likedByViewer);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [likePending, setLikePending] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<ProfilePostComment[] | null>(null);
  const [commentCount, setCommentCount] = useState(post.commentCount);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentPending, setCommentPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [content, setContent] = useState(post.content);
  const [visibility, setVisibility] = useState<PostVisibility>(post.visibility);
  const [updatedAt, setUpdatedAt] = useState(post.updated_at);
  const [updatePending, setUpdatePending] = useState(false);
  const [newImages, setNewImages] = useState<Map<string, MarkdownImage>>(new Map());
  const editContentRef = useRef<HTMLTextAreaElement>(null);
  const mergedImages =
    newImages.size > 0 ? new Map([...(images ?? []), ...newImages]) : images;

  async function handleUploadImage(file: File): Promise<MarkdownImageUploadResult> {
    const ticket = await createProfilePostAttachmentUploadTicket(post.id, file.type, file.size);
    if ("error" in ticket) return ticket;

    const supabase = createClient();
    const { error: uploadError } = await supabase.storage
      .from(PROFILE_POST_ATTACHMENTS_BUCKET)
      .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
    if (uploadError) return { error: "上傳失敗,請稍後再試" };

    const result = await finalizeProfilePostAttachmentUpload(
      post.id,
      ticket.path,
      file.name,
      file.type,
      file.size,
    );
    if ("error" in result) return result;

    setNewImages((prev) => new Map(prev).set(result.id, { url: result.url, fileName: result.fileName }));
    return { token: `{{image:${result.id}}}` };
  }

  async function submitEdit(formData: FormData) {
    setUpdatePending(true);
    setError(null);
    const result = await updateProfilePost(undefined, formData);
    if (result && "error" in result) {
      setError(result.error);
    } else if (result && "fieldErrors" in result) {
      setError(Object.values(result.fieldErrors).flat()[0]);
    } else {
      const newContent = formData.get("content");
      const newVisibility = formData.get("visibility");
      if (typeof newContent === "string") setContent(newContent);
      if (newVisibility === "public" || newVisibility === "followers") {
        setVisibility(newVisibility);
      }
      setUpdatedAt(new Date().toISOString());
      setIsEditing(false);
    }
    setUpdatePending(false);
  }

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

  const edited = updatedAt !== post.created_at;
  const authorLabel = post.author?.display_name || post.author?.username || "使用者";

  return (
    <div className="sticky-note readable-note rounded-lg border border-border bg-surface p-3">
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
          {VISIBILITY_LABEL[visibility]}
        </span>
        <div className="ml-auto flex gap-3">
          {canEdit && !isEditing && (
            <button type="button" onClick={() => setIsEditing(true)} className="underline">
              編輯
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => {
                if (confirm("確定要刪除這則動態嗎?")) onDelete?.(post.id);
              }}
              className="text-danger underline"
            >
              刪除
            </button>
          )}
        </div>
      </div>

      {isEditing ? (
        <form
          action={(formData) => {
            void submitEdit(formData);
          }}
          className="mt-2 flex flex-col gap-2"
        >
          <input type="hidden" name="postId" value={post.id} />
          <MarkdownToolbar textareaRef={editContentRef} onUploadImage={handleUploadImage} />
          <textarea
            ref={editContentRef}
            name="content"
            defaultValue={content}
            required
            rows={3}
            className="rounded-b-lg border border-border bg-background px-2 py-1.5 text-sm"
          />
          <fieldset className="flex gap-4 text-sm">
            <label className="flex items-center gap-1">
              <input type="radio" name="visibility" value="public" defaultChecked={visibility === "public"} />
              公開
            </label>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                name="visibility"
                value="followers"
                defaultChecked={visibility === "followers"}
              />
              僅追蹤者
            </label>
          </fieldset>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={updatePending}
              className="w-fit rounded-lg bg-primary px-3 py-1 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {updatePending ? "儲存中…" : "儲存"}
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="text-sm text-muted-foreground underline"
            >
              取消
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-2">
          <MarkdownText text={content} images={mergedImages} size="base" />
        </div>
      )}

      {!isEditing && (
      <div className="mt-3 flex items-center gap-4 text-sm">
        <motion.button
          type="button"
          onClick={() => void toggleLike()}
          disabled={likePending}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.88 }}
          className={
            "relative flex items-center gap-1 overflow-hidden rounded-lg border px-2 py-1 transition disabled:opacity-50 " +
            (liked ? "border-primary/40 text-primary" : "border-border bg-background hover:bg-muted")
          }
        >
          <AnimatePresence initial={false}>
            {liked && (
              <motion.span
                aria-hidden
                className="absolute inset-0 bg-primary/10"
                initial={shouldReduceMotion ? false : { scale: 0, borderRadius: "50%" }}
                animate={
                  shouldReduceMotion
                    ? { scale: 1 }
                    : {
                        scale: [0, 1.3, 0.95, 1.05, 1],
                        borderRadius: ["50%", "45%", "35%", "30%", "0.5rem"],
                      }
                }
                exit={shouldReduceMotion ? { opacity: 0 } : { scale: 0, borderRadius: "50%" }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0.1 }
                    : { duration: 0.55, times: [0, 0.4, 0.65, 0.85, 1], ease: "easeOut" }
                }
              />
            )}
          </AnimatePresence>
          <motion.span
            className="relative"
            animate={!shouldReduceMotion && liked ? { scale: [1, 1.35, 1] } : undefined}
            transition={{ type: "spring", stiffness: 500, damping: 15 }}
          >
            {liked ? "已讚" : "讚"}
          </motion.span>
          {likeCount > 0 && (
            <motion.span
              key={likeCount}
              className="relative"
              initial={shouldReduceMotion ? false : { y: -6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 400, damping: 20 }}
            >
              {likeCount}
            </motion.span>
          )}
        </motion.button>
        <button
          type="button"
          onClick={() => void openComments()}
          className="text-muted-foreground underline"
        >
          留言 {commentCount > 0 && `(${commentCount})`}
        </button>
      </div>
      )}

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      {!isEditing && commentsOpen && (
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
