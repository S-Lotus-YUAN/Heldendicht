"use client";

import { useActionState, useRef, useState } from "react";
import {
  createNodeSection,
  deleteNodeSection,
  moveNodeSection,
  updateNodeSection,
} from "@/lib/actions/nodeSections";
import { VisibilityBadge } from "@/components/VisibilityBadge";
import { VisibilityControl } from "@/components/VisibilityControl";
import { VisibilitySelect } from "@/components/VisibilitySelect";
import type { ContentVisibility } from "@/lib/contentVisibility";

export type NodeSectionItem = {
  id: string;
  title: string;
  content: string;
  is_spoiler: boolean;
  /** 沒有值代表資料庫還沒支援可見範圍。 */
  access?: {
    visibility: ContentVisibility;
    viewers: { id: string; name: string }[];
    isAuthor: boolean;
  };
};

function SectionItem({
  section,
  index,
  total,
  nodeId,
  worldSlug,
  nodeSlug,
  canEdit,
  isStaff,
  isSolo,
}: {
  section: NodeSectionItem;
  index: number;
  total: number;
  nodeId: string;
  worldSlug: string;
  nodeSlug: string;
  canEdit: boolean;
  isStaff: boolean;
  isSolo: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [state, formAction, pending] = useActionState(
    updateNodeSection,
    undefined,
  );

  if (isEditing) {
    return (
      <div className="rounded-lg border border-border bg-surface p-3">
        <form
          action={async (formData) => {
            await formAction(formData);
            setIsEditing(false);
          }}
          className="flex flex-col gap-2"
        >
          <input type="hidden" name="sectionId" value={section.id} />
          <input type="hidden" name="worldSlug" value={worldSlug} />
          <input type="hidden" name="nodeSlug" value={nodeSlug} />
          <input
            name="title"
            defaultValue={section.title}
            required
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium"
          />
          <textarea
            name="content"
            defaultValue={section.content}
            rows={6}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
          />
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              name="isSpoiler"
              defaultChecked={section.is_spoiler}
            />
            標記防雷
          </label>
          {state && "error" in state && (
            <p className="text-sm text-danger">{state.error}</p>
          )}
          {state && "fieldErrors" in state && (
            <p className="text-sm text-danger">
              {Object.values(state.fieldErrors).flat()[0]}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className="w-fit rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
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
        </form>
      </div>
    );
  }

  return (
    <details className="rounded-lg border border-border bg-surface p-3">
      <summary className="cursor-pointer font-medium">
        {section.title}
        {section.is_spoiler && (
          <span className="ml-1.5 rounded-full bg-badge-pending-bg px-2 py-0.5 text-xs font-normal text-badge-pending-fg">
            ⚠️ 防雷,點擊展開
          </span>
        )}
        {section.access && (
          <span className="ml-1.5">
            <VisibilityBadge visibility={section.access.visibility} isSolo={isSolo} />
          </span>
        )}
      </summary>
      <p className="mt-2 whitespace-pre-wrap text-sm">{section.content}</p>
      {canEdit && (
        <div className="mt-3 flex flex-wrap gap-3 border-t border-border pt-2 text-xs">
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="underline"
          >
            編輯
          </button>
          <button
            type="button"
            disabled={index === 0}
            onClick={() =>
              void moveNodeSection(section.id, nodeId, worldSlug, nodeSlug, "up")
            }
            className="underline disabled:opacity-30"
          >
            上移
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() =>
              void moveNodeSection(
                section.id,
                nodeId,
                worldSlug,
                nodeSlug,
                "down",
              )
            }
            className="underline disabled:opacity-30"
          >
            下移
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm(`確定要刪除「${section.title}」這個區塊嗎?`)) {
                void deleteNodeSection(section.id, worldSlug, nodeSlug);
              }
            }}
            className="text-danger underline"
          >
            刪除
          </button>
        </div>
      )}
      {section.access && (
        <div className="mt-3 empty:hidden">
          <VisibilityControl
            target={{ kind: "section", id: section.id, nodeId, worldSlug, nodeSlug }}
            visibility={section.access.visibility}
            viewers={section.access.viewers}
            isAuthor={section.access.isAuthor}
            isStaff={isStaff}
            isSolo={isSolo}
          />
        </div>
      )}
    </details>
  );
}

export function NodeSectionsEditor({
  nodeId,
  worldSlug,
  nodeSlug,
  canEdit,
  sections,
  hideHeading,
  isStaff = false,
  isSolo = false,
  createVisibilities = [],
}: {
  nodeId: string;
  worldSlug: string;
  nodeSlug: string;
  canEdit: boolean;
  sections: NodeSectionItem[];
  /** 在分頁裡顯示時,分頁標籤本身已經說明是「補充區塊」,不用重複一次標題/說明。 */
  hideHeading?: boolean;
  isStaff?: boolean;
  isSolo?: boolean;
  /**
   * 新增區塊時可以選的可見範圍。canEdit 是 false 但有值,代表主辦/編輯在
   * 別人的條目上加祕密區塊:只能新增、修改自己寫的區塊。
   */
  createVisibilities?: ContentVisibility[];
}) {
  const [createState, createAction, createPending] = useActionState(
    createNodeSection,
    undefined,
  );
  const createFormRef = useRef<HTMLFormElement>(null);

  const canCreate = canEdit || createVisibilities.length > 0;

  if (sections.length === 0 && !canCreate) return null;

  return (
    <section className={hideHeading ? undefined : "mt-10"}>
      {!hideHeading && (
        <>
          <h2 className="text-lg font-semibold">補充區塊</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            可以獨立收合的補充內容,跟上面的主要內文分開管理。
          </p>
        </>
      )}

      <div className={hideHeading ? "flex flex-col gap-2" : "mt-3 flex flex-col gap-2"}>
        {sections.map((section, i) => (
          <SectionItem
            key={section.id}
            section={section}
            index={i}
            total={sections.length}
            nodeId={nodeId}
            worldSlug={worldSlug}
            nodeSlug={nodeSlug}
            canEdit={canEdit || (canCreate && Boolean(section.access?.isAuthor))}
            isStaff={isStaff}
            isSolo={isSolo}
          />
        ))}
        {sections.length === 0 && (
          <p className="text-sm text-muted-foreground">還沒有任何補充區塊。</p>
        )}
      </div>

      {canCreate && (
        <form
          ref={createFormRef}
          action={async (formData) => {
            await createAction(formData);
            createFormRef.current?.reset();
          }}
          className="mt-4 flex flex-col gap-2 rounded-lg border border-dashed border-border p-3"
        >
          <input type="hidden" name="nodeId" value={nodeId} />
          <input type="hidden" name="worldSlug" value={worldSlug} />
          <input type="hidden" name="nodeSlug" value={nodeSlug} />
          <input
            name="title"
            placeholder="區塊標題,例如「外表」"
            required
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm"
          />
          <textarea
            name="content"
            placeholder="區塊內容"
            rows={4}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm"
          />
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="isSpoiler" />
            標記防雷(看得到,但要點開)
          </label>
          {createVisibilities.length > 0 && (
            <VisibilitySelect options={createVisibilities} isSolo={isSolo} />
          )}
          {!canEdit && (
            <p className="text-xs text-muted-foreground">
              這是別人的條目,你可以加上主辦用的祕密區塊。選「限主辦」的話,條目建立者也看不到。
            </p>
          )}
          {createState && "error" in createState && (
            <p className="text-sm text-danger">{createState.error}</p>
          )}
          {createState && "fieldErrors" in createState && (
            <p className="text-sm text-danger">
              {Object.values(createState.fieldErrors).flat()[0]}
            </p>
          )}
          <button
            type="submit"
            disabled={createPending}
            className="w-fit rounded-lg border border-border bg-surface px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
          >
            {createPending ? "新增中…" : "+ 新增區塊"}
          </button>
        </form>
      )}
    </section>
  );
}
