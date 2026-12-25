"use client";
import { uploadToSignedTicket } from "@/lib/clientUpload";

import { useActionState, useState } from "react";
import { updateNodeContent } from "@/lib/actions/nodes";
import {
  createNodeAttachmentUploadTicket,
  finalizeNodeAttachmentUpload,
} from "@/lib/actions/attachments";
import { insertTextAtCursor } from "@/lib/insertAtCursor";
import { CategorySelectOptions } from "@/components/CategorySelectOptions";
import { ConvertToCharacterForm } from "./ConvertToCharacterForm";

const NODE_ATTACHMENTS_BUCKET = "node-attachments";

export function EditNodeForm({
  nodeId,
  worldSlug,
  nodeSlug,
  title,
  content,
  isPlaceholder,
  canConvert,
  nodeType,
  categories,
  currentCategoryId,
  isStaff,
  canCreateItems,
}: {
  nodeId: string;
  worldSlug: string;
  nodeSlug: string;
  title: string;
  content: string;
  isPlaceholder: boolean;
  /** 能不能把待撰寫條目轉換成角色,只有建立者、主辦/編輯與被指派的人可以。 */
  canConvert: boolean;
  nodeType: string;
  categories: { id: string; name: string; accepts_submissions: boolean; parent_id: string | null }[];
  currentCategoryId: string | null;
  isStaff: boolean;
  /** 待撰寫條目能不能補完成物產,規則跟新增物產相同。 */
  canCreateItems: boolean;
}) {
  // 一般節點(不含角色)一定要選一個分類才能保留/建立(見
  // guard_node_category trigger),不能改回「不掛分類」——角色節點的分類
  // 本來就是選填的裝飾用途,不受這條限制。主辦建立、原本就沒有分類的條目
  // 也不強制,不然被指派填寫的人要先幫它選分類才能儲存內文。
  const categoryRequired =
    !isStaff && nodeType !== "character" && (isPlaceholder || currentCategoryId !== null);
  const [state, formAction, pending] = useActionState(
    updateNodeContent,
    undefined,
  );
  const [pasteUploading, setPasteUploading] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);

  /**
   * 讓貼圖片到內文欄位就像貼到一般電子郵件一樣直接嵌入,不用先手動上傳
   * 附件、再另外複製語法貼回來。貼上的是圖片時攔截預設貼上行為,改成
   * 上傳成附件後把 {{image:id}} 插到游標位置(用當初上傳附件同一套
   * 兩段式簽名上傳流程,detail 見 lib/actions/attachments.ts)。
   */
  async function handleContentPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const item = Array.from(e.clipboardData.items).find((i) =>
      i.type.startsWith("image/"),
    );
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;

    e.preventDefault();
    setPasteError(null);
    setPasteUploading(true);
    const textarea = e.currentTarget;
    try {
      const ticket = await createNodeAttachmentUploadTicket(
        nodeId,
        file.type,
        file.size,
      );
      if ("error" in ticket) {
        setPasteError(ticket.error);
        return;
      }

      const { error: uploadError } = await uploadToSignedTicket(NODE_ATTACHMENTS_BUCKET, ticket, file);
      if (uploadError) {
        setPasteError("上傳失敗,請稍後再試");
        return;
      }

      const result = await finalizeNodeAttachmentUpload(
        nodeId,
        worldSlug,
        nodeSlug,
        ticket.path,
        file.name || "貼上的圖片",
        file.type,
        file.size,
        false,
      );
      if ("error" in result) {
        setPasteError(result.error);
        return;
      }

      insertTextAtCursor(textarea, `{{image:${result.id}}}`);
    } catch {
      setPasteError("上傳失敗,請稍後再試");
    } finally {
      setPasteUploading(false);
    }
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="nodeId" value={nodeId} />
      <input type="hidden" name="worldSlug" value={worldSlug} />
      <input type="hidden" name="nodeSlug" value={nodeSlug} />

      {isPlaceholder && (
        <div className="rounded-lg border border-badge-pending-fg/30 bg-badge-pending-bg p-3 text-sm">
          <p className="text-badge-pending-fg">
            這是 WikiLink 自動建立的待撰寫條目,請補上正確類型跟內容。
          </p>
          <div className="mt-2 flex flex-col gap-1">
            <label htmlFor="node_type" className="text-sm font-medium">
              類型
            </label>
            {/* name 故意不叫 nodeType:瀏覽器對這個駝峰命名的欄位名稱有
                我們抓不到規律的自動填值行為,hydrate 後會非同步改掉這個
                select 的值,觸發 hydration mismatch,連帶洗掉 <html
                data-art-theme>。改用底線命名就不會觸發,成因不明,只能繞開。 */}
            <select
              id="node_type"
              name="node_type"
              defaultValue={nodeType === "unspecified" ? "" : nodeType}
              required
              className="w-40 rounded-lg border border-border bg-surface px-3 py-2"
            >
              <option value="" disabled>
                選擇類型
              </option>
              <option value="location">地點</option>
              {canCreateItems && <option value="item">物產</option>}
              <option value="faction">勢力</option>
              <option value="concept">概念</option>
              <option value="event">事件</option>
              <option value="article">文章</option>
            </select>
          </div>
          {canConvert && (
            <ConvertToCharacterForm nodeId={nodeId} worldSlug={worldSlug} nodeSlug={nodeSlug} />
          )}
        </div>
      )}

      {categories.length > 0 && (
        <div className="flex flex-col gap-1">
          <label htmlFor="categoryId" className="text-sm font-medium">
            內容分類{categoryRequired ? "" : "(選填)"}
          </label>
          {/* 第一次存完分類後,React 會把表單還原成存檔前的預設值(還沒選分類),
              換 key 讓它用新的分類重建,不然接著再存會被必填擋下。 */}
          <select
            key={currentCategoryId ?? ""}
            id="categoryId"
            name="categoryId"
            required={categoryRequired}
            defaultValue={currentCategoryId ?? ""}
            className="w-56 rounded-lg border border-border bg-surface px-3 py-2"
          >
            <option value="" disabled={categoryRequired}>
              {categoryRequired ? "請選擇分類" : "不掛分類"}
            </option>
            <CategorySelectOptions categories={categories} />
          </select>
          {categoryRequired && (
            <p className="text-xs text-muted-foreground">
              一般條目一定要選一個開放投稿的分類,不能改回不掛分類。
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="title" className="text-sm font-medium">
          標題
        </label>
        <input
          id="title"
          name="title"
          defaultValue={title}
          required
          className="rounded-lg border border-border bg-surface px-3 py-2"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="content" className="text-sm font-medium">
          內文
        </label>
        <textarea
          id="content"
          name="content"
          rows={10}
          defaultValue={content}
          onPaste={handleContentPaste}
          placeholder="可以用 [[名稱]] 建立 WikiLink;直接貼上圖片(像貼到一般電子郵件一樣)就會自動上傳並嵌入"
          className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm"
        />
        {pasteUploading && (
          <p className="text-xs text-muted-foreground">圖片上傳中…</p>
        )}
        {pasteError && <p className="text-xs text-danger">{pasteError}</p>}
      </div>

      {state && "error" in state && (
        <p className="text-sm text-danger">{state.error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-fit rounded-lg bg-primary px-4 py-2 text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
      >
        {pending ? "儲存中…" : "儲存"}
      </button>
    </form>
  );
}
