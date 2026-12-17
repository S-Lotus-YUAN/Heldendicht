"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { formatRelativeTime } from "@/lib/formatRelativeTime";
import { isLongAnnouncement, buildAnnouncementExcerpt } from "@/lib/announcementExcerpt";
import { MarkdownText, type MarkdownImage } from "@/components/MarkdownText";
import { MarkdownToolbar, type MarkdownImageUploadResult } from "@/components/MarkdownToolbar";
import { createClient } from "@/lib/supabase/client";
import {
  createWorldAnnouncement,
  updateWorldAnnouncement,
  deleteWorldAnnouncement,
  type AnnouncementFormState,
} from "@/lib/actions/worldAnnouncements";
import {
  createAnnouncementAttachmentUploadTicket,
  finalizeAnnouncementAttachmentUpload,
} from "@/lib/actions/announcementAttachments";
import type { WorldAnnouncement } from "@/app/(site)/worlds/[slug]/WorldAnnouncementsSection";

const ANNOUNCEMENT_ATTACHMENTS_BUCKET = "announcement-attachments";

/**
 * 世界觀公告的後台管理——跟 OrderedContentEditor(規則欄位用)外觀類似,
 * 但公告是「像部落格文章一樣不斷新增」的時間序紀錄,不能上移/下移,
 * 列表本身也多顯示發布時間/編輯狀態,所以另外做一份,不勉強共用那個
 * 元件。
 */
export function WorldAnnouncementsEditor({
  worldId,
  worldSlug,
  announcements,
  images,
}: {
  worldId: string;
  worldSlug: string;
  announcements: WorldAnnouncement[];
  images?: Map<string, MarkdownImage>;
}) {
  const [createState, createAction, createPending] = useActionState(
    createWorldAnnouncement,
    undefined,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const createContentRef = useRef<HTMLTextAreaElement>(null);

  return (
    <div className="flex flex-col gap-4">
      {announcements.map((a) => (
        <AnnouncementRow
          key={a.id}
          announcement={a}
          worldSlug={worldSlug}
          images={images}
          onDelete={deleteWorldAnnouncement.bind(null, worldSlug)}
        />
      ))}

      <form
        ref={formRef}
        action={async (formData) => {
          await createAction(formData);
          formRef.current?.reset();
        }}
        className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3"
      >
        <input type="hidden" name="worldId" value={worldId} />
        <input type="hidden" name="worldSlug" value={worldSlug} />
        <div className="flex flex-col gap-1">
          <label htmlFor="new-announcement-title" className="text-sm font-medium">
            發布公告
          </label>
          <input
            id="new-announcement-title"
            name="title"
            placeholder="例如「10 月活動公告」"
            required
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm"
          />
        </div>
        <MarkdownToolbar textareaRef={createContentRef} />
        <textarea
          ref={createContentRef}
          name="content"
          placeholder="公告內容"
          required
          rows={4}
          className="rounded-b-lg border border-border bg-surface px-3 py-1.5 text-sm"
        />
        <p className="text-xs text-muted-foreground">
          發布後可以點進「編輯」插入圖片。
        </p>
        <button
          type="submit"
          disabled={createPending}
          className="w-fit rounded-lg bg-primary px-4 py-1.5 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {createPending ? "發布中…" : "+ 發布"}
        </button>
        {createState && "error" in createState && (
          <p className="text-sm text-danger">{createState.error}</p>
        )}
        {createState && "fieldErrors" in createState && (
          <p className="text-sm text-danger">
            {Object.values(createState.fieldErrors).flat()[0]}
          </p>
        )}
      </form>
    </div>
  );
}

function AnnouncementRow({
  announcement,
  worldSlug,
  images,
  onDelete,
}: {
  announcement: WorldAnnouncement;
  worldSlug: string;
  images?: Map<string, MarkdownImage>;
  onDelete: (announcementId: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [state, formAction, pending] = useActionState<AnnouncementFormState, FormData>(
    updateWorldAnnouncement,
    undefined,
  );
  const editContentRef = useRef<HTMLTextAreaElement>(null);

  async function handleUploadImage(file: File): Promise<MarkdownImageUploadResult> {
    const ticket = await createAnnouncementAttachmentUploadTicket(
      announcement.id,
      file.type,
      file.size,
    );
    if ("error" in ticket) return ticket;

    const supabase = createClient();
    const { error: uploadError } = await supabase.storage
      .from(ANNOUNCEMENT_ATTACHMENTS_BUCKET)
      .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
    if (uploadError) return { error: "上傳失敗,請稍後再試" };

    const result = await finalizeAnnouncementAttachmentUpload(
      announcement.id,
      worldSlug,
      ticket.path,
      file.name,
      file.type,
      file.size,
    );
    if ("error" in result) return result;
    return { token: `{{image:${result.id}}}` };
  }

  if (isEditing) {
    return (
      <form
        action={async (formData) => {
          await formAction(formData);
          setIsEditing(false);
        }}
        className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3"
      >
        <input type="hidden" name="announcementId" value={announcement.id} />
        <input type="hidden" name="worldSlug" value={worldSlug} />
        <input
          name="title"
          defaultValue={announcement.title}
          required
          className="rounded-lg border border-border bg-background px-2 py-1 text-sm font-medium"
        />
        <MarkdownToolbar textareaRef={editContentRef} onUploadImage={handleUploadImage} />
        <textarea
          ref={editContentRef}
          name="content"
          defaultValue={announcement.content}
          required
          rows={4}
          className="rounded-b-lg border border-border bg-background px-2 py-1.5 text-sm"
        />
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-primary px-3 py-1 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            {pending ? "儲存中…" : "儲存"}
          </button>
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="text-sm text-muted-foreground underline"
          >
            取消
          </button>
        </div>
        {state && "error" in state && <p className="text-sm text-danger">{state.error}</p>}
        {state && "fieldErrors" in state && (
          <p className="text-sm text-danger">{Object.values(state.fieldErrors).flat()[0]}</p>
        )}
      </form>
    );
  }

  const edited = announcement.updated_at !== announcement.created_at;

  return (
    <div className="sticky-note announcement-note rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-display font-medium">{announcement.title}</span>
        <span className="text-xs text-muted-foreground">
          {formatRelativeTime(announcement.created_at)}
          {edited && " (已編輯)"}
        </span>
        <div className="ml-auto flex gap-3 text-xs">
          <button type="button" onClick={() => setIsEditing(true)} className="underline">
            編輯
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm(`確定要刪除「${announcement.title}」這則公告嗎?`)) {
                onDelete(announcement.id);
              }
            }}
            className="text-danger underline"
          >
            刪除
          </button>
        </div>
      </div>
      {isLongAnnouncement(announcement.content) ? (
        <div className="mt-2">
          <p className="whitespace-pre-wrap text-lg text-muted-foreground md:text-base">
            {buildAnnouncementExcerpt(announcement.content)}
          </p>
          <Link
            href={`/worlds/${worldSlug}/announcements/${announcement.id}`}
            className="mt-1 inline-block text-sm text-badge-info-fg underline decoration-badge-info-fg/50"
          >
            閱讀全文 →
          </Link>
        </div>
      ) : (
        <div className="mt-2">
          <MarkdownText text={announcement.content} images={images} size="base" />
        </div>
      )}
    </div>
  );
}
