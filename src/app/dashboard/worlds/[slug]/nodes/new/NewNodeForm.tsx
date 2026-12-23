"use client";

import { useActionState, useState } from "react";
import { createNode } from "@/lib/actions/nodes";
import { CategorySelectOptions } from "@/components/CategorySelectOptions";
import { VisibilitySelect } from "@/components/VisibilitySelect";
import type { ContentVisibility } from "@/lib/contentVisibility";
import { DynamicFieldInput } from "@/components/DynamicFieldInput";
import { NODE_TYPE_LABEL } from "@/lib/nodeTypeLabels";
import type { NodeType } from "@/lib/supabase/database.types";
import { NodeTemplatePreview } from "./NodeTemplatePreview";

type CategoryFieldOption = {
  id: string;
  label: string;
  exampleValue: string;
  isRequired: boolean;
  fieldType: "text" | "select" | "range";
  options: string[];
  rangeMin: number | null;
  rangeMax: number | null;
  rangeStep: number | null;
};

export function NewNodeForm({
  worldId,
  worldSlug,
  categories,
  fieldsByCategory,
  isStaff,
  canCreateItems,
  visibilityOptions,
  isSolo,
}: {
  worldId: string;
  worldSlug: string;
  categories: { id: string; name: string; accepts_submissions: boolean; parent_id: string | null }[];
  fieldsByCategory: Record<string, CategoryFieldOption[]>;
  isStaff: boolean;
  /** 物產預設不開放一般成員新增,由主辦在世界觀設定開啟。 */
  canCreateItems: boolean;
  /** 空陣列代表資料庫還沒支援可見範圍,不顯示這個欄位。 */
  visibilityOptions: ContentVisibility[];
  isSolo: boolean;
}) {
  const [state, formAction, pending] = useActionState(createNode, undefined);
  const [categoryId, setCategoryId] = useState("");
  const [nodeType, setNodeType] = useState<NodeType>("location");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const categoryFields = fieldsByCategory[categoryId] ?? [];

  // 一般成員一定要選一個開放投稿的分類才能建立節點(見 guard_node_category
  // trigger),不能不選——如果這個世界觀連一個開放投稿的分類都沒有,一般
  // 成員在這裡就直接建立不了,顯示提示而不是讓他們送出去被資料庫擋下來。
  if (!isStaff && categories.length === 0) {
    return (
      <p className="mt-6 max-w-xl rounded-lg border border-border bg-surface p-4 text-sm text-muted-foreground">
        目前沒有開放投稿的分類,暫時無法建立條目,請聯絡這個世界觀的主辦或編輯。
      </p>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
    <form action={formAction} className="flex max-w-xl flex-1 flex-col gap-4">
      <input type="hidden" name="worldId" value={worldId} />
      <input type="hidden" name="worldSlug" value={worldSlug} />

      <div className="flex flex-col gap-1">
        <label htmlFor="node_type" className="text-sm font-medium">
          類型
        </label>
        {/* name 故意不叫 nodeType,見 EditNodeForm.tsx 同樣欄位旁的註解。 */}
        <select
          id="node_type"
          name="node_type"
          value={nodeType}
          onChange={(e) => setNodeType(e.target.value as NodeType)}
          className="w-40 rounded-lg border border-border bg-surface px-3 py-2"
        >
          <option value="location">地點</option>
          {canCreateItems && <option value="item">物產</option>}
          <option value="faction">勢力</option>
          <option value="concept">概念</option>
          <option value="event">事件</option>
          <option value="article">文章</option>
        </select>
      </div>

      {categories.length > 0 && (
        <div className="flex flex-col gap-1">
          <label htmlFor="categoryId" className="text-sm font-medium">
            分類{isStaff ? "(選填)" : ""}
          </label>
          <select
            id="categoryId"
            name="categoryId"
            required={!isStaff}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-56 rounded-lg border border-border bg-surface px-3 py-2"
          >
            <option value="" disabled={!isStaff}>
              {isStaff ? "不掛分類" : "請選擇分類"}
            </option>
            <CategorySelectOptions categories={categories} />
          </select>
          {!isStaff && (
            <p className="text-xs text-muted-foreground">
              一般成員建立條目一定要選一個開放投稿的分類。
            </p>
          )}
        </div>
      )}

      <NodeTemplatePreview
        fields={categoryFields.map((f) => ({ label: f.label, exampleValue: f.exampleValue }))}
      />

      {categoryFields.length > 0 && (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3">
          <p className="text-sm font-medium">這個分類要求填以下欄位</p>
          {categoryFields.map((f) => (
            <div key={f.id} className="flex flex-col gap-1">
              <label htmlFor={`field_${f.id}`} className="text-sm font-medium">
                {f.label}
                {f.isRequired ? (
                  <span className="ml-1 text-danger">*</span>
                ) : (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">(選填)</span>
                )}
              </label>
              <DynamicFieldInput
                id={`field_${f.id}`}
                name={`field_${f.id}`}
                defaultValue=""
                required={f.isRequired}
                fieldType={f.fieldType}
                options={f.options}
                rangeMin={f.rangeMin}
                rangeMax={f.rangeMax}
                rangeStep={f.rangeStep}
                multiline
              />
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="title" className="text-sm font-medium">
          標題
        </label>
        <input
          id="title"
          name="title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-lg border border-border bg-surface px-3 py-2"
        />
        {state && "fieldErrors" in state && state.fieldErrors.title && (
          <p className="text-sm text-danger">{state.fieldErrors.title[0]}</p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="content" className="text-sm font-medium">
          內文
        </label>
        <textarea
          id="content"
          name="content"
          rows={8}
          placeholder="可以用 [[名稱]] 建立 WikiLink"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="rounded-lg border border-border bg-surface px-3 py-2"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="editMode" className="text-sm font-medium">
          編輯權限
        </label>
        <select
          id="editMode"
          name="editMode"
          defaultValue="owner_only"
          className="w-56 rounded-lg border border-border bg-surface px-3 py-2"
        >
          <option value="owner_only">僅自己可改</option>
          <option value="collaborative">開放社群共筆</option>
        </select>
      </div>

      {visibilityOptions.length > 0 && (
        <div className="flex flex-col gap-1">
          <VisibilitySelect options={visibilityOptions} isSolo={isSolo} />
          {!isSolo && (
            <p className="text-xs text-muted-foreground">
              主辦/編輯一律看得到。選「限指定玩家」的話,建立後再到條目頁加入名單。
            </p>
          )}
        </div>
      )}

      {state && "error" in state && (
        <p className="text-sm text-danger">{state.error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-2 w-fit rounded-lg bg-primary px-4 py-2 text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
      >
        {pending ? "建立中…" : "建立條目"}
      </button>
    </form>

    <aside className="w-full shrink-0 lg:w-72">
      <p className="text-xs font-medium text-muted-foreground">即時預覽</p>
      <div className="mt-2 rounded-lg border border-border bg-surface p-4">
        <span className="w-fit rounded-full bg-badge-info-bg px-2 py-0.5 text-xs text-badge-info-fg">
          {NODE_TYPE_LABEL[nodeType]}
        </span>
        <h3 className="mt-2 text-lg font-semibold">{title || "未命名條目"}</h3>
        <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
          {content ? (content.length > 80 ? `${content.slice(0, 80)}…` : content) : "尚未填寫內文……"}
        </p>
      </div>
    </aside>
    </div>
  );
}
