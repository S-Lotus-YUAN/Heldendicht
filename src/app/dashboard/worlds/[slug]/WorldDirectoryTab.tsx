import Link from "next/link";
import { CollapsibleSection } from "@/components/CollapsibleSection";
import { EmptyState } from "@/components/EmptyState";
import { CopyTemplateRow } from "@/components/CopyTemplateRow";
import { NODE_TYPE_LABEL, NODE_STATUS_LABEL } from "@/lib/nodeTypeLabels";
import { nodeCategory, NODE_CATEGORY_COLOR_VARS } from "@/lib/nodeCategory";
import { buildCharacterTemplateText } from "@/lib/characterTemplate";
import type { Database, NodeType } from "@/lib/supabase/database.types";
import { unwrapRelation } from "@/lib/unwrapRelation";

type ProfileSummary = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "display_name" | "username"
>;

type CharacterSummary = Pick<
  Database["public"]["Tables"]["characters"]["Row"],
  "character_type" | "owner_id"
> & {
  profiles: ProfileSummary | ProfileSummary[] | null;
};

export type DashboardNodeRow = Pick<
  Database["public"]["Tables"]["nodes"]["Row"],
  "id" | "title" | "slug" | "node_type" | "status" | "is_placeholder" | "creator_id" | "category_id"
> & {
  characters: CharacterSummary | CharacterSummary[] | null;
};

type RelationshipNodeSummary = Pick<Database["public"]["Tables"]["nodes"]["Row"], "title">;

export type DashboardRelationshipRow = Pick<
  Database["public"]["Tables"]["relationships"]["Row"],
  "id" | "label" | "status"
> & {
  node_a: RelationshipNodeSummary | RelationshipNodeSummary[] | null;
  node_b: RelationshipNodeSummary | RelationshipNodeSummary[] | null;
};

export type DashboardCategoryGroup = {
  category: {
    id: string;
    name: string;
    description: string | null;
    accepts_submissions: boolean;
    parent_id: string | null;
  };
  nodes: DashboardNodeRow[];
};

export type DashboardTypeGroup = { nodeType: NodeType; nodes: DashboardNodeRow[] };

export type CategoryFieldSummary = { label: string; exampleValue: string };

/**
 * 後台版「條目與節點目錄」分頁——跟公開版(../[nodeSlug 以外]/WorldDirectoryTab.tsx)
 * 結構一樣,但這裡是編輯者視角:節點清單多顯示「你建立的」標籤跟完整的
 * 審核狀態(含 rejected,不是只有 pending),rejected 節點也照樣可以點進去
 * (公開版刻意隱藏連結,因為一般訪客本來就看不到 rejected 節點的內容);
 * 每個區塊標題旁邊也多了「+新增」「管理分類」這些後台操作連結。跟公開版
 * 分開成獨立檔案,不是同一個元件加 canEdit 開關硬湊——這裡的差異不只是
 * 「能不能編輯」,連資料呈現規則(哪些狀態要顯示、連結要不要隱藏)都不同。
 */
export function WorldDirectoryTab({
  categoryGroups,
  uncategorizedByType,
  characterNodes,
  relationships,
  defaultPcQuota,
  worldSlug,
  currentUserId,
  fieldsByCategory,
  canCreateNodes,
}: {
  categoryGroups: DashboardCategoryGroup[];
  uncategorizedByType: DashboardTypeGroup[];
  characterNodes: DashboardNodeRow[];
  relationships: DashboardRelationshipRow[] | null | undefined;
  defaultPcQuota: number;
  worldSlug: string;
  currentUserId: string;
  /** 分類 id → 該分類的欄位清單,給分類清單頂端的「複製分類範本」用;
   * 沒有任何欄位的分類不傳或傳空陣列即可,NodeList 會自動不顯示那顆按鈕。 */
  fieldsByCategory?: Record<string, CategoryFieldSummary[]>;
  /** Paro 的一般成員不能新增角色以外的條目,不顯示新增連結。 */
  canCreateNodes: boolean;
}) {
  const hasCategories = categoryGroups.length > 0;
  const isCompletelyEmpty =
    categoryGroups.length === 0 &&
    uncategorizedByType.length === 0 &&
    characterNodes.length === 0 &&
    (relationships?.length ?? 0) === 0;

  // 分類固定兩層:大分類底下的子分類巢狀顯示在同一個收合區塊裡——找不到
  // 對應大分類的(理論上不該發生,防禦性處理)一律當頂層顯示,不會漏掉。
  const groupIds = new Set(categoryGroups.map((g) => g.category.id));
  const topLevelGroups = categoryGroups.filter(
    (g) => g.category.parent_id === null || !groupIds.has(g.category.parent_id),
  );
  const childGroupsByParent = new Map<string, DashboardCategoryGroup[]>();
  for (const g of categoryGroups) {
    if (g.category.parent_id && groupIds.has(g.category.parent_id)) {
      const list = childGroupsByParent.get(g.category.parent_id) ?? [];
      list.push(g);
      childGroupsByParent.set(g.category.parent_id, list);
    }
  }

  if (isCompletelyEmpty) {
    return (
      <EmptyState
        title="這個世界觀還沒有任何條目"
        description="新增第一個地點、角色或條目,開始建立這個世界觀的內容。"
        actionHref={`/dashboard/worlds/${worldSlug}/${canCreateNodes ? "nodes" : "characters"}/new`}
        actionLabel={canCreateNodes ? "+ 新增條目" : "+ 新增角色"}
      />
    );
  }

  // 分類沒設任何欄位的話不組範本(回傳 undefined),NodeList 就不會顯示
  // 「複製分類範本」那顆按鈕——跟 NewNodeForm 的 NodeTemplatePreview 同一個
  // 判斷。
  function categoryTemplateText(categoryId: string): string | undefined {
    const fields = fieldsByCategory?.[categoryId] ?? [];
    if (fields.length === 0) return undefined;
    return buildCharacterTemplateText(fields, []);
  }

  return (
    <div className="flex flex-col gap-8">
      {hasCategories && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">分類導覽</h2>
            <Link href={`/dashboard/worlds/${worldSlug}/categories`} className="text-sm underline">
              管理分類
            </Link>
          </div>
          <div className="mt-3 flex flex-col gap-3">
            {topLevelGroups.map(({ category, nodes: categoryNodes }) => {
              const childGroups = childGroupsByParent.get(category.id) ?? [];
              const totalCount =
                categoryNodes.length + childGroups.reduce((sum, g) => sum + g.nodes.length, 0);
              return (
                <CollapsibleSection
                  key={category.id}
                  title={category.name}
                  count={totalCount}
                  description={category.description ?? undefined}
                  badge={<SubmissionBadge accepts={category.accepts_submissions} />}
                >
                  <NodeList
                    nodes={categoryNodes}
                    worldSlug={worldSlug}
                    currentUserId={currentUserId}
                    copyTemplateText={categoryTemplateText(category.id)}
                    hasSubcategories={childGroups.length > 0}
                  />
                  {childGroups.length > 0 && (
                    <div className="mt-3 flex flex-col gap-3">
                      {childGroups.map(({ category: child, nodes: childNodes }) => (
                        <CollapsibleSection
                          key={child.id}
                          title={child.name}
                          count={childNodes.length}
                          description={child.description ?? undefined}
                          badge={<SubmissionBadge accepts={child.accepts_submissions} />}
                        >
                          <NodeList
                            nodes={childNodes}
                            worldSlug={worldSlug}
                            currentUserId={currentUserId}
                            copyTemplateText={categoryTemplateText(child.id)}
                          />
                        </CollapsibleSection>
                      ))}
                    </div>
                  )}
                </CollapsibleSection>
              );
            })}
          </div>
        </section>
      )}

      {uncategorizedByType.length > 0 && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">{hasCategories ? "未分類內容" : "地點 / 物產"}</h2>
            {canCreateNodes && (
              <Link href={`/dashboard/worlds/${worldSlug}/nodes/new`} className="text-sm underline">
                + 新增條目
              </Link>
            )}
          </div>
          <div className="mt-3 flex flex-col gap-3">
            {uncategorizedByType.map(({ nodeType, nodes: typeNodes }) => (
              <CollapsibleSection key={nodeType} title={NODE_TYPE_LABEL[nodeType]} count={typeNodes.length}>
                <NodeList nodes={typeNodes} worldSlug={worldSlug} currentUserId={currentUserId} />
              </CollapsibleSection>
            ))}
          </div>
        </section>
      )}

      {(!hasCategories || characterNodes.length > 0) && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">
              {hasCategories ? "未分類角色" : `角色(每人 PC 配額:${defaultPcQuota})`}
            </h2>
            <Link href={`/dashboard/worlds/${worldSlug}/characters/new`} className="text-sm underline">
              + 新增角色
            </Link>
          </div>
          <CollapsibleSection title="角色清單" count={characterNodes.length}>
            <NodeList nodes={characterNodes} worldSlug={worldSlug} currentUserId={currentUserId} />
          </CollapsibleSection>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">人際關係線</h2>
          <Link href={`/dashboard/worlds/${worldSlug}/relationships/new`} className="text-sm underline">
            + 新增關係線
          </Link>
        </div>
        <CollapsibleSection title="關係線清單" count={relationships?.length ?? 0}>
          <RelationshipList relationships={relationships} worldSlug={worldSlug} />
        </CollapsibleSection>
      </section>
    </div>
  );
}

function SubmissionBadge({ accepts }: { accepts: boolean }) {
  return (
    <span
      className={
        accepts
          ? "rounded-full bg-badge-info-bg px-2 py-0.5 text-xs text-badge-info-fg"
          : "rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg"
      }
    >
      {accepts ? "開放投稿" : "未開放"}
    </span>
  );
}

function characterInfo(node: DashboardNodeRow) {
  if (node.node_type !== "character") return null;
  const char = unwrapRelation(node.characters);
  if (!char) return null;

  const owner = char.owner_id ? unwrapRelation(char.profiles) : null;

  return {
    type: char.character_type,
    ownerLabel: owner?.display_name || owner?.username || "未知玩家",
  };
}

function NodeList({
  nodes,
  worldSlug,
  currentUserId,
  copyTemplateText,
  hasSubcategories,
}: {
  nodes: DashboardNodeRow[] | null | undefined;
  worldSlug: string;
  currentUserId: string;
  copyTemplateText?: string;
  /** 這個分類底下還有子分類——直接收錄的節點是空的不代表整個分類是空的,
   * 內容可能都在子分類裡,訊息要說清楚,不要讓人誤以為分類本身沒內容。 */
  hasSubcategories?: boolean;
}) {
  const hasNodes = Boolean(nodes && nodes.length > 0);
  const emptyMessage = hasSubcategories
    ? "本分類沒有直接收錄的條目,內容在下方子分類。"
    : "目前還沒有條目。";
  if (!hasNodes && !copyTemplateText) {
    return <p className="mt-3 text-sm text-muted-foreground">{emptyMessage}</p>;
  }

  return (
    <ul className="mt-3 divide-y divide-border">
      {copyTemplateText && <CopyTemplateRow templateText={copyTemplateText} />}
      {!hasNodes && <li className="py-3 text-sm text-muted-foreground">{emptyMessage}</li>}
      {(nodes ?? []).map((node) => {
        const character = characterInfo(node);
        const category = nodeCategory({
          nodeType: node.node_type,
          isPlaceholder: node.is_placeholder,
          characterType: character?.type ?? null,
        });
        return (
          <li key={node.id}>
            <Link
              href={`/dashboard/worlds/${worldSlug}/nodes/${node.slug}`}
              className="flex flex-wrap items-center gap-2 py-3 hover:underline"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: NODE_CATEGORY_COLOR_VARS[category] }}
              />
              <span className={node.is_placeholder ? "text-muted-foreground italic" : ""}>
                {node.title}
              </span>
              {character && (
                <span
                  className={
                    character.type === "pc"
                      ? "rounded-full bg-badge-info-bg px-1.5 py-0.5 text-xs text-badge-info-fg"
                      : "rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg"
                  }
                >
                  {character.type === "pc" ? "PC" : "NPC"}
                </span>
              )}
              {character?.type === "pc" && (
                <span className="text-xs text-muted-foreground">擁有者:{character.ownerLabel}</span>
              )}
              {node.status !== "approved" && (
                <span
                  className={
                    node.status === "rejected"
                      ? "rounded-full bg-badge-danger-bg px-1.5 py-0.5 text-xs text-badge-danger-fg"
                      : "rounded-full bg-badge-pending-bg px-2 py-0.5 text-xs text-badge-pending-fg"
                  }
                >
                  {NODE_STATUS_LABEL[node.status]}
                </span>
              )}
              {node.creator_id === currentUserId && (
                <span className="text-xs text-muted-foreground">你建立的</span>
              )}
              <span className="ml-auto text-xs text-muted-foreground">
                {NODE_TYPE_LABEL[node.node_type]}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RelationshipList({
  relationships,
  worldSlug,
}: {
  relationships: DashboardRelationshipRow[] | null | undefined;
  worldSlug: string;
}) {
  if (!relationships || relationships.length === 0) {
    return <p className="mt-3 text-sm text-muted-foreground">目前還沒有關係線。</p>;
  }

  return (
    <ul className="mt-3 divide-y divide-border">
      {relationships.map((rel) => {
        const nodeA = unwrapRelation(rel.node_a);
        const nodeB = unwrapRelation(rel.node_b);
        const isRevoked = rel.status === "revoked";
        return (
          <li key={rel.id}>
            <Link
              href={`/dashboard/worlds/${worldSlug}/relationships/${rel.id}`}
              className={
                "flex flex-wrap items-center gap-2 py-3 hover:underline" +
                (isRevoked ? " text-muted-foreground" : "")
              }
            >
              <span>
                {nodeA?.title} ↔ {nodeB?.title}
              </span>
              {rel.label && <span className="text-xs text-muted-foreground">{rel.label}</span>}
              {isRevoked && (
                <span className="rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg">
                  已撤銷
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
