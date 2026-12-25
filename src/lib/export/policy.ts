import { deriveNodeUsage, type UsagePermission } from "../nodeUsage.ts";
import type { ContentVisibility } from "../contentVisibility.ts";

/**
 * 整包匯出的收錄規則。全部是純函式,不碰資料庫。
 *
 * 資料庫的 RLS 只決定「看不看得到」,不管「能不能帶走」,所以讀到資料後還要
 * 再過這一層。輸入來自資料庫,型別不保證執行時一定正確:遇到不認得的值一律
 * 不收,寧可少給也不多給。
 */

export type ExportContext = {
  userId: string;
  /** 匯出者是這個世界觀的主辦/編輯。站務不因職務多拿內容,不算在內。 */
  isStaff: boolean;
  isSolo: boolean;
  /** 目前有效的主辦/編輯。一般成員只讀得到自己的成員資料,所以可能不完整。 */
  staffIds: ReadonlySet<string>;
  /** 作者授權給匯出者使用的條目。 */
  usageGrantedNodeIds: ReadonlySet<string>;
  /** 「限指定玩家」名單上有匯出者的條目、區塊、附件。 */
  viewGranted: {
    nodeIds: ReadonlySet<string>;
    sectionIds: ReadonlySet<string>;
    attachmentIds: ReadonlySet<string>;
  };
};

/**
 * 整理匯出者的身分與名單。不是有效成員就回傳 null,代表不能匯出。
 * 主辦/編輯和作者讀得到別人的授權,所以這裡只留匯出者本人的。
 */
export function createExportContext({
  userId,
  world,
  memberships,
  usageGrants,
  viewGrants,
}: {
  userId: string;
  world: { id: string; is_solo: boolean };
  memberships: { world_id: string; user_id: string; role: string; status: string }[];
  usageGrants: { node_id: string; user_id: string }[];
  viewGrants: {
    node_id: string;
    section_id: string | null;
    attachment_id: string | null;
    user_id: string;
  }[];
}): ExportContext | null {
  const active = memberships.filter((m) => m.world_id === world.id && m.status === "active");
  if (!active.some((m) => m.user_id === userId)) return null;

  const staffIds = new Set(
    active.filter((m) => m.role === "admin" || m.role === "editor").map((m) => m.user_id),
  );

  const nodeIds = new Set<string>();
  const sectionIds = new Set<string>();
  const attachmentIds = new Set<string>();
  for (const grant of viewGrants) {
    if (grant.user_id !== userId) continue;
    // 區塊和附件的名單也帶著 node_id,不能當成整個條目的名單。
    if (grant.section_id) sectionIds.add(grant.section_id);
    else if (grant.attachment_id) attachmentIds.add(grant.attachment_id);
    else nodeIds.add(grant.node_id);
  }

  return {
    userId,
    isStaff: staffIds.has(userId),
    isSolo: world.is_solo,
    staffIds,
    usageGrantedNodeIds: new Set(
      usageGrants.filter((g) => g.user_id === userId).map((g) => g.node_id),
    ),
    viewGranted: { nodeIds, sectionIds, attachmentIds },
  };
}

export type ExportNode = {
  id: string;
  node_type: string;
  status: string;
  is_placeholder: boolean;
  visibility: ContentVisibility;
  is_official: boolean;
  usage_permission: UsagePermission;
  creator_id: string;
  /** characters.owner_id。不是角色,或角色沒有擁有者時是 null。 */
  owner_id: string | null;
};

export type NodeExclusion =
  | "not_approved"
  | "placeholder"
  | "not_visible"
  | "not_granted"
  | "closed";

export type NodeDecision =
  | { included: true; reason: "own" | "official" | "staff_character" | "open" | "granted" }
  | { included: false; reason: NodeExclusion };

/** 條目算誰的:角色看擁有者,沒有擁有者的角色和其他條目看建立者。 */
export function nodeOwnerId(node: Pick<ExportNode, "creator_id" | "owner_id">): string {
  return node.owner_id ?? node.creator_id;
}

function isNodeVisible(node: ExportNode, ctx: ExportContext): boolean {
  if (nodeOwnerId(node) === ctx.userId || ctx.isStaff) return true;
  switch (node.visibility) {
    case "public":
    case "members":
      return true;
    case "selected":
      return ctx.viewGranted.nodeIds.has(node.id);
    default:
      return false;
  }
}

export function decideNode(node: ExportNode, ctx: ExportContext): NodeDecision {
  // 佔位條目多半也是待審,先判斷佔位,原因才說得清楚。
  if (node.is_placeholder) return { included: false, reason: "placeholder" };
  // 主辦/編輯讀得到待審和駁回的條目,所以要自己擋。
  if (node.status !== "approved") return { included: false, reason: "not_approved" };
  if (!isNodeVisible(node, ctx)) return { included: false, reason: "not_visible" };

  const ownerId = nodeOwnerId(node);
  if (ownerId === ctx.userId) return { included: true, reason: "own" };

  const usage = deriveNodeUsage(node, { is_solo: ctx.isSolo });
  if (usage.kind === "official") return { included: true, reason: "official" };

  // 主辦/編輯的備份要包含彼此寫的角色,不看授權設定。
  if (ctx.isStaff && node.node_type === "character" && ctx.staffIds.has(ownerId)) {
    return { included: true, reason: "staff_character" };
  }

  // 授權只有建立者能設定。擁有者另有其人時,那不是擁有者的意思,不採用。
  if (ownerId !== node.creator_id) return { included: false, reason: "closed" };

  switch (usage.permission) {
    case "open":
      return { included: true, reason: "open" };
    case "granted":
      return ctx.usageGrantedNodeIds.has(node.id)
        ? { included: true, reason: "granted" }
        : { included: false, reason: "not_granted" };
    default:
      return { included: false, reason: "closed" };
  }
}

export type ExportPart = {
  kind: "section" | "attachment";
  id: string;
  node_id: string;
  visibility: ContentVisibility;
  /** 區塊的 created_by 或附件的 uploader_id。沒有記錄作者的舊區塊是 null。 */
  author_id: string | null;
};

/**
 * 區塊與附件。條目本身要先收錄;授權只記在條目上,區塊和附件卻可能是別人
 * 寫的,所以受限的部分另外看作者。
 */
export function shouldIncludePart(
  part: ExportPart,
  node: ExportNode,
  ctx: ExportContext,
): boolean {
  if (part.node_id !== node.id || !decideNode(node, ctx).included) return false;

  // 沒有記錄作者的舊區塊視為條目擁有者寫的,跟條目頁一致。
  const authorId = part.author_id ?? nodeOwnerId(node);
  const isAuthor = authorId === ctx.userId;
  const bothStaff = ctx.isStaff && ctx.staffIds.has(authorId);

  switch (part.visibility) {
    case "public":
    case "members":
      return true;
    case "selected": {
      const granted =
        part.kind === "section" ? ctx.viewGranted.sectionIds : ctx.viewGranted.attachmentIds;
      return isAuthor || bothStaff || granted.has(part.id);
    }
    case "staff":
      return isAuthor || bothStaff;
    default:
      return false;
  }
}

/** 關係線:生效中,而且兩端都收錄。 */
export function shouldIncludeRelationship(
  relationship: { node_a_id: string; node_b_id: string; status: string },
  includedNodeIds: ReadonlySet<string>,
): boolean {
  return (
    relationship.status === "active" &&
    includedNodeIds.has(relationship.node_a_id) &&
    includedNodeIds.has(relationship.node_b_id)
  );
}

/** 章節:主線都收;舊的角色專屬章節跟著角色走。 */
export function shouldIncludeChapter(
  chapter: { scope: string; character_id: string | null },
  includedNodeIds: ReadonlySet<string>,
): boolean {
  if (chapter.scope === "official") return true;
  return (
    chapter.scope === "character" &&
    chapter.character_id !== null &&
    includedNodeIds.has(chapter.character_id)
  );
}

/**
 * 副本投稿:只收已核准的。個人投稿看角色有沒有收錄,或投稿者就是匯出者;
 * 共同投稿(character_node_id 是 null)要所有參與角色都收錄。
 * 章節本身有沒有收錄由呼叫端另外判斷。
 */
export function shouldIncludeSubmission(
  submission: { status: string; character_node_id: string | null; submitted_by: string | null },
  participantNodeIds: readonly string[],
  includedNodeIds: ReadonlySet<string>,
  ctx: ExportContext,
): boolean {
  if (submission.status !== "approved") return false;
  if (submission.character_node_id !== null) {
    return (
      includedNodeIds.has(submission.character_node_id) || submission.submitted_by === ctx.userId
    );
  }
  // 沒有參與角色時無從確認是誰的內容,不收。
  return (
    participantNodeIds.length > 0 && participantNodeIds.every((id) => includedNodeIds.has(id))
  );
}
