"use client";

import { useRef, useState, useTransition } from "react";
import {
  createProfilePost,
  deleteProfilePost,
  loadProfilePosts,
  type ProfilePostWithMeta,
} from "@/lib/actions/profilePosts";
import {
  createProfilePostAttachmentUploadTicket,
  finalizeProfilePostAttachmentUpload,
} from "@/lib/actions/profilePostAttachments";
import { updateProfilePost } from "@/lib/actions/profilePosts";
import { createClient } from "@/lib/supabase/client";
import { ProfilePostCard } from "@/components/ProfilePostCard";
import { FilePickerField } from "@/components/FilePickerField";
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [posts, setPosts] = useState(initialPosts);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [images, setImages] = useState(initialImages);
  const [isLoadingMore, startLoadMore] = useTransition();

  async function uploadImage(
    postId: string,
    file: File,
  ): Promise<{ error: string } | { id: string; url: string; fileName: string }> {
    const ticket = await createProfilePostAttachmentUploadTicket(postId, file.type, file.size);
    if ("error" in ticket) return ticket;
    const supabase = createClient();
    const { error: uploadError } = await supabase.storage
      .from("profile-post-attachments")
      .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
    if (uploadError) return { error: "上傳失敗,請稍後再試" };
    return finalizeProfilePostAttachmentUpload(postId, ticket.path, file.name, file.type, file.size);
  }

  async function submitCreate(formData: FormData) {
    setCreatePending(true);
    setCreateError(null);
    const files = Array.from(fileInputRef.current?.files ?? []);
    const result = await createProfilePost(undefined, formData);
    if (result && "error" in result) {
      setCreateError(result.error);
    } else if (result && "fieldErrors" in result) {
      setCreateError(Object.values(result.fieldErrors).flat()[0]);
    } else if (result && "post" in result) {
      let post = result.post;
      // 動態要先存在才有 post id 可以掛附件,所以先發文,再逐張上傳並把圖片語法補進內文。
      if (files.length > 0) {
        const tokens: string[] = [];
        const added = new Map<string, MarkdownImage>();
        let failure: string | null = null;
        for (const file of files) {
          const up = await uploadImage(post.id, file);
          if ("error" in up) {
            failure = up.error;
            break;
          }
          tokens.push(`{{image:${up.id}}}`);
          added.set(up.id, { url: up.url, fileName: up.fileName });
        }
        if (tokens.length > 0) {
          const newContent = `${post.content}\n\n${tokens.join("\n\n")}`;
          const fd = new FormData();
          fd.set("postId", post.id);
          fd.set("content", newContent);
          fd.set("visibility", post.visibility);
          const upd = await updateProfilePost(undefined, fd);
          if (upd && ("error" in upd || "fieldErrors" in upd)) {
            failure = "動態已發布,但圖片無法插入內文";
          } else {
            post = { ...post, content: newContent };
            setImages((prev) => new Map([...prev, ...added]));
          }
        }
        if (failure) setCreateError(`動態已發布,但有圖片上傳失敗:${failure}`);
      }
      setPosts((prev) => [post, ...prev]);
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
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">
            附加圖片（PNG / JPEG / WebP，每張 10MB 內）
          </span>
          <FilePickerField
            ref={fileInputRef}
            multiple
            accept="image/png,image/jpeg,image/webp"
            label="選擇圖片"
          />
        </div>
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
