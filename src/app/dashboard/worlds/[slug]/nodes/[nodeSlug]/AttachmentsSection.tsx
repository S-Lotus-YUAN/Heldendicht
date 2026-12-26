"use client";
import { uploadToSignedTicket } from "@/lib/clientUpload";

import { useRef, useState } from "react";
import {
  createNodeAttachmentUploadTicket,
  finalizeNodeAttachmentUpload,
  toggleNodeAttachmentSpoiler,
  deleteNodeAttachment,
} from "@/lib/actions/attachments";
import { insertTextAtCursor } from "@/lib/insertAtCursor";
import { FilePickerField } from "@/components/FilePickerField";
import { VisibilityBadge } from "@/components/VisibilityBadge";
import { VisibilityControl } from "@/components/VisibilityControl";
import { VisibilitySelect } from "@/components/VisibilitySelect";
import { parseVisibility, type ContentVisibility } from "@/lib/contentVisibility";
import { formatTaipei } from "@/lib/taipeiTime";

const NODE_ATTACHMENTS_BUCKET = "node-attachments";

export type AttachmentItem = {
  id: string;
  fileName: string;
  fileSize: number;
  kind: "image" | "file";
  url: string;
  uploaderLabel: string;
  createdAt: string;
  isSpoiler: boolean;
  /** 沒有值代表資料庫還沒支援可見範圍。 */
  access?: {
    visibility: ContentVisibility;
    viewers: { id: string; name: string }[];
    isAuthor: boolean;
  };
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentsSection({
  nodeId,
  worldSlug,
  nodeSlug,
  canEdit,
  attachments,
  isStaff,
  isSolo,
  createVisibilities,
}: {
  nodeId: string;
  worldSlug: string;
  nodeSlug: string;
  canEdit: boolean;
  attachments: AttachmentItem[];
  isStaff: boolean;
  isSolo: boolean;
  createVisibilities: ContentVisibility[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);
  const [insertError, setInsertError] = useState<string | null>(null);

  /**
   * 直接把 {{image:id}} 語法插到內文欄位目前的游標位置,不用使用者自己
   * 「複製」再切去內文欄位「貼上」——內文的 textarea 有固定的 id="content",
   * 這裡跨元件直接用 DOM API 操作,不需要額外把 ref 往上提。
   */
  function handleInsert(id: string) {
    const textarea = document.getElementById("content") as HTMLTextAreaElement | null;
    if (!textarea) {
      setInsertError("找不到內文欄位,請確認你有編輯權限");
      return;
    }
    insertTextAtCursor(textarea, `{{image:${id}}}`);
    textarea.focus();
    setInsertError(null);
    setInsertedId(id);
    setTimeout(() => setInsertedId((cur) => (cur === id ? null : cur)), 1500);
  }

  // 兩段式上傳(見 lib/actions/attachments.ts 的說明):先要簽名上傳票券,
  // 瀏覽器直接把檔案傳到 Supabase Storage,不經過我們自己的 server,不受
  // Vercel serverless function 的 request body 大小限制影響。
  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fileInput = e.currentTarget.elements.namedItem(
      "file",
    ) as HTMLInputElement;
    const file = fileInput.files?.[0];
    if (!file) {
      setError("請選擇一個檔案");
      return;
    }

    const isSpoiler = (
      e.currentTarget.elements.namedItem("isSpoiler") as HTMLInputElement | null
    )?.checked ?? false;
    const visibility = parseVisibility(new FormData(e.currentTarget).get("visibility"));

    setError(null);
    setPending(true);
    try {
      const ticket = await createNodeAttachmentUploadTicket(
        nodeId,
        file.type,
        file.size,
      );
      if ("error" in ticket) {
        setError(ticket.error);
        return;
      }

      const { error: uploadError } = await uploadToSignedTicket(NODE_ATTACHMENTS_BUCKET, ticket, file);
      if (uploadError) {
        setError("上傳失敗,請稍後再試");
        return;
      }

      const result = await finalizeNodeAttachmentUpload(
        nodeId,
        worldSlug,
        nodeSlug,
        ticket.path,
        file.name,
        file.type,
        file.size,
        isSpoiler,
        visibility,
      );
      if ("error" in result) {
        setError(result.error);
        return;
      }

      formRef.current?.reset();
    } catch {
      setError("上傳失敗,請稍後再試");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">附件</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        圖片點「插入到內文」就會直接放到上面內文欄位游標所在的位置(先點一下內文決定要插在哪裡,再回來點這個按鈕);也可以直接把圖片複製貼上到內文欄位裡,像貼到一般電子郵件一樣會自動上傳並插入。PDF 等文件只會列在這裡,不能嵌入內文。
      </p>
      {insertError && <p className="mt-1 text-sm text-danger">{insertError}</p>}

      {canEdit && (
        <form
          ref={formRef}
          onSubmit={handleUpload}
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          <FilePickerField
            name="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            required
          />
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="isSpoiler" />
            標記防雷
          </label>
          {createVisibilities.length > 0 && (
            <VisibilitySelect options={createVisibilities} isSolo={isSolo} />
          )}
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
          >
            {pending ? "上傳中…" : "上傳附件"}
          </button>
          {error && <span className="text-sm text-danger">{error}</span>}
        </form>
      )}

      {attachments.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">目前還沒有附件。</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {attachments.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-2"
            >
              {a.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
                <img
                  src={a.url}
                  alt={a.fileName}
                  className="h-16 w-16 rounded-md object-cover"
                />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">
                  PDF
                </span>
              )}

              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">
                  {a.fileName}
                  {a.isSpoiler && (
                    <span className="ml-1.5 rounded-full bg-badge-pending-bg px-2 py-0.5 text-xs text-badge-pending-fg">
                      防雷
                    </span>
                  )}
                  {a.access && (
                    <span className="ml-1.5">
                      <VisibilityBadge visibility={a.access.visibility} isSolo={isSolo} />
                    </span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatSize(a.fileSize)} · {a.uploaderLabel} ·{" "}
                  {/* client component,SSR/hydrate 都會跑格式化——不指定 timeZone
                      的話伺服器(通常 UTC)跟使用者瀏覽器算出來的文字會不一樣,
                      觸發 hydration mismatch。 */}
                  {formatTaipei(a.createdAt, { year: "numeric", month: "numeric", day: "numeric" })}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm">
                {a.kind === "image" && canEdit && (
                  <button
                    type="button"
                    onClick={() => handleInsert(a.id)}
                    className="underline"
                  >
                    {insertedId === a.id ? "已插入!" : "插入到內文"}
                  </button>
                )}
                <a href={a.url} target="_blank" rel="noreferrer" className="underline">
                  {a.kind === "image" ? "開啟原圖" : "下載"}
                </a>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      void toggleNodeAttachmentSpoiler(
                        a.id,
                        worldSlug,
                        nodeSlug,
                        !a.isSpoiler,
                      )
                    }
                    className="underline"
                  >
                    {a.isSpoiler ? "取消防雷" : "標記防雷"}
                  </button>
                )}
                {canEdit && (
                  <form action={deleteNodeAttachment.bind(null, a.id, worldSlug, nodeSlug)}>
                    <button type="submit" className="text-danger underline">
                      刪除
                    </button>
                  </form>
                )}
              </div>
              {a.access && (
                <div className="basis-full empty:hidden">
                  <VisibilityControl
                    target={{ kind: "attachment", id: a.id, nodeId, worldSlug, nodeSlug }}
                    visibility={a.access.visibility}
                    viewers={a.access.viewers}
                    isAuthor={a.access.isAuthor}
                    isStaff={isStaff}
                    isSolo={isSolo}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
