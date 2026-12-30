"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { MarkdownText } from "./MarkdownText";
import { MarkdownToolbar, type MarkdownImageUploadResult } from "./MarkdownToolbar";

export type OrderedContentItem = { id: string; label: string; content: string };

type ContentFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | undefined;

/**
 * 全站規則(site_rule_fields)、世界觀規則(world_rule_fields)這兩組
 * 「標題+說明內容,可以上移/下移/刪除」的清單,UI 結構完全一樣,原本
 * 各自複製一份檔案(SiteRuleFieldsEditor.tsx / WorldRuleFieldsEditor.tsx),
 * 只有要不要多帶 worldId/worldSlug、呼叫的 Server Action 不同——抽成
 * 這個共用元件。
 *
 * 全站規則沒有世界觀範圍,onMove/onDelete 的參數量也跟世界觀規則不一樣
 * (少了 worldId/worldSlug),所以這裡不直接傳 Server Action 本身,而是
 * 由呼叫端各自包成統一的 (id, direction) => void / (id) => void,呼叫端
 * 的差異留在呼叫端處理,不逼共用元件遷就兩種不同的參數量。extraHiddenFields
 * 同理——世界觀規則的表單要多帶 worldId/worldSlug 兩個隱藏欄位,全站
 * 規則不用,由呼叫端決定要不要傳。
 */
export function OrderedContentEditor({
  items,
  extraHiddenFields,
  createAction,
  updateAction,
  onDelete,
  onMove,
  newLabel,
  newLabelPlaceholder,
  emptyText,
  allowImageUrl = false,
  onUploadImage,
  noun = "規則",
  contentPlaceholder = "規則的說明內容",
  contentRows = 4,
  itemHrefBase,
}: {
  items: OrderedContentItem[];
  extraHiddenFields?: ReactNode;
  createAction: (
    prevState: ContentFormState,
    formData: FormData,
  ) => Promise<ContentFormState>;
  updateAction: (
    prevState: ContentFormState,
    formData: FormData,
  ) => Promise<ContentFormState>;
  onDelete: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
  newLabel: string;
  newLabelPlaceholder: string;
  emptyText: string;
  allowImageUrl?: boolean;
  /** 有傳才會出現「插入圖片」(直接上傳檔案)。 */
  onUploadImage?: (file: File) => Promise<MarkdownImageUploadResult>;
  /** 刪除確認用的稱呼。 */
  noun?: string;
  contentPlaceholder?: string;
  contentRows?: number;
  /** 每一項有自己的公開頁面時,網址是 `${itemHrefBase}/${id}`。 */
  itemHrefBase?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  // 成功才清空表單:長文章被擋下來時,打好的內容要留著。
  const [createState, createAction_, createPending] = useActionState(
    async (prev: ContentFormState, formData: FormData) => {
      const result = await createAction(prev, formData);
      if (!result) formRef.current?.reset();
      return result;
    },
    undefined,
  );
  const contentRef = useRef<HTMLTextAreaElement>(null);

  return (
    <div className="mt-6">
      <div className="flex flex-col gap-2">
        {items.map((item, i) => (
          <OrderedContentItemRow
            key={item.id}
            item={item}
            index={i}
            total={items.length}
            extraHiddenFields={extraHiddenFields}
            updateAction={updateAction}
            onDelete={onDelete}
            onMove={onMove}
            allowImageUrl={allowImageUrl}
            onUploadImage={onUploadImage}
            noun={noun}
            contentRows={contentRows}
            itemHrefBase={itemHrefBase}
          />
        ))}
        {items.length === 0 && (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        )}
      </div>

      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          startTransition(() => createAction_(formData));
        }}
        className="mt-4 flex flex-col gap-2 rounded-lg border border-dashed border-border p-3"
      >
        {extraHiddenFields}
        <div className="flex flex-col gap-1">
          <label htmlFor="new-field-label" className="text-sm font-medium">
            {newLabel}
          </label>
          <input
            id="new-field-label"
            name="label"
            placeholder={newLabelPlaceholder}
            required
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm"
          />
        </div>
        <MarkdownToolbar textareaRef={contentRef} allowImageUrl={allowImageUrl} onUploadImage={onUploadImage} />
        <textarea
          ref={contentRef}
          name="content"
          placeholder={contentPlaceholder}
          required
          rows={contentRows}
          className="rounded-b-lg border border-border bg-surface px-3 py-1.5 text-sm"
        />
        <button
          type="submit"
          disabled={createPending}
          className="w-fit rounded-lg bg-primary px-4 py-1.5 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {createPending ? "新增中…" : "+ 新增"}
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

function OrderedContentItemRow({
  item,
  index,
  total,
  extraHiddenFields,
  updateAction,
  onDelete,
  onMove,
  allowImageUrl,
  onUploadImage,
  noun,
  contentRows,
  itemHrefBase,
}: {
  item: OrderedContentItem;
  index: number;
  total: number;
  extraHiddenFields?: ReactNode;
  updateAction: (
    prevState: ContentFormState,
    formData: FormData,
  ) => Promise<ContentFormState>;
  onDelete: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
  allowImageUrl?: boolean;
  onUploadImage?: (file: File) => Promise<MarkdownImageUploadResult>;
  noun: string;
  contentRows: number;
  itemHrefBase?: string;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (prev: ContentFormState, formData: FormData) => {
      const result = await updateAction(prev, formData);
      if (!result) setIsEditing(false);
      return result;
    },
    undefined,
  );
  const contentRef = useRef<HTMLTextAreaElement>(null);

  if (isEditing) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          startTransition(() => formAction(formData));
        }}
        className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3"
      >
        <input type="hidden" name="fieldId" value={item.id} />
        {extraHiddenFields}
        <input
          name="label"
          defaultValue={item.label}
          required
          className="rounded-lg border border-border bg-background px-2 py-1 text-sm font-medium"
        />
        <MarkdownToolbar textareaRef={contentRef} allowImageUrl={allowImageUrl} onUploadImage={onUploadImage} />
        <textarea
          ref={contentRef}
          name="content"
          defaultValue={item.content}
          required
          rows={contentRows}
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

  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium">{item.label}</span>
        <div className="ml-auto flex gap-3 text-xs">
          {itemHrefBase && (
            <Link href={`${itemHrefBase}/${item.id}`} className="underline">
              查看文章
            </Link>
          )}
          <button type="button" onClick={() => setIsEditing(true)} className="underline">
            編輯
          </button>
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(item.id, "up")}
            className="underline disabled:opacity-30"
          >
            上移
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(item.id, "down")}
            className="underline disabled:opacity-30"
          >
            下移
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm(`確定要刪除「${item.label}」這則${noun}嗎?`)) {
                onDelete(item.id);
              }
            }}
            className="text-danger underline"
          >
            刪除
          </button>
        </div>
      </div>
      <div className={itemHrefBase ? "mt-2 max-h-60 overflow-y-auto" : "mt-2"}>
        <MarkdownText text={item.content} />
      </div>
    </div>
  );
}
