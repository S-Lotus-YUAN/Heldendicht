import {
  decideNode,
  isOwnSubmission,
  isOwnSupplement,
  shouldIncludeChapter,
  shouldIncludePart,
  shouldIncludeRelationship,
  shouldIncludeSubmission,
  type ExportContext,
  type NodeDecision,
} from "./policy.ts";
import type { ExportIndex, ExportIndexNode } from "./query.ts";

type Reason<Included extends boolean> = Extract<NodeDecision, { included: Included }>["reason"];
type Tally = { included: number; excluded: number };

/** 顯示順序也照這裡。 */
export const INCLUDED_LABEL: Record<Reason<true>, string> = {
  official: "官方條目",
  own: "你自己的條目",
  staff_character: "其他主辦/編輯的角色",
  open: "作者開放所有人使用",
  granted: "作者已授權給你",
};

export const EXCLUDED_LABEL: Record<Exclude<Reason<false>, "not_mine">, string> = {
  closed: "作者沒有開放使用",
  not_granted: "只授權給其他人",
  not_approved: "還沒過審或已駁回",
  placeholder: "還沒撰寫的空白條目",
  not_visible: "你沒有權限看",
};

export type NodeGroup = { label: string; nodes: ExportIndexNode[] };

export type ExportPreview = {
  included: NodeGroup[];
  excluded: NodeGroup[];
  includedCount: number;
  excludedCount: number;
  sections: Tally;
  attachments: Tally & { bytes: number };
  relationships: Tally;
  chapters: Tally;
  submissions: Tally;
  /** 自己寫在別人條目上的內容,只有匯出自己的創作時才會有。 */
  supplements: { sections: number; attachments: number };
};

function tally<T>(items: T[], isIncluded: (item: T) => boolean): Tally {
  const included = items.filter(isIncluded).length;
  return { included, excluded: items.length - included };
}

export function summarizeExport(index: ExportIndex, ctx: ExportContext): ExportPreview {
  const byReason = new Map<string, ExportIndexNode[]>();
  const includedIds = new Set<string>();
  const nodeById = new Map<string, ExportIndexNode>();
  for (const node of index.nodes) {
    const decision = decideNode(node, ctx);
    nodeById.set(node.id, node);
    if (decision.included) includedIds.add(node.id);
    const group = byReason.get(decision.reason);
    if (group) group.push(node);
    else byReason.set(decision.reason, [node]);
  }
  const groups = (labels: Record<string, string>): NodeGroup[] =>
    Object.entries(labels).flatMap(([reason, label]) => {
      const nodes = byReason.get(reason);
      return nodes
        ? [{ label, nodes: nodes.sort((a, b) => a.title.localeCompare(b.title, "zh-Hant", { numeric: true })) }]
        : [];
    });

  const isPartIncluded = (part: ExportIndex["parts"][number]) => {
    const node = nodeById.get(part.node_id);
    return node !== undefined && shouldIncludePart(part, node, ctx);
  };
  // 沒收錄的條目底下的區塊和附件本來就不收,不重複列入「不收錄」的數字。
  const partsOfIncluded = index.parts.filter((p) => includedIds.has(p.node_id));
  const attachments = partsOfIncluded.filter((p) => p.kind === "attachment");

  const supplements = index.parts.filter((p) => {
    const node = nodeById.get(p.node_id);
    return node !== undefined && isOwnSupplement(p, node, ctx);
  });
  const supplementFiles = supplements.filter((p) => p.kind === "attachment");
  const chapterById = new Map(index.chapters.map((c) => [c.id, c]));

  return {
    included: groups(INCLUDED_LABEL),
    excluded: groups(EXCLUDED_LABEL),
    includedCount: includedIds.size,
    excludedCount: index.nodes.length - includedIds.size,
    sections: tally(
      partsOfIncluded.filter((p) => p.kind === "section"),
      isPartIncluded,
    ),
    attachments: {
      ...tally(attachments, isPartIncluded),
      bytes: [...attachments.filter(isPartIncluded), ...supplementFiles].reduce(
        (sum, a) => sum + a.file_size,
        0,
      ),
    },
    relationships: tally(
      index.relationships.filter((r) => r.status === "active"),
      (r) => shouldIncludeRelationship(r, includedIds),
    ),
    chapters: tally(index.chapters, (c) => shouldIncludeChapter(c, includedIds, ctx)),
    submissions: tally(
      // 自己的投稿不論審核狀態都收。
      index.submissions.filter((s) => ctx.mode === "mine" || s.status === "approved"),
      (s) => {
        if (ctx.mode === "mine") return isOwnSubmission(s, ctx);
        const chapter = chapterById.get(s.chapter_id);
        return (
          chapter !== undefined &&
          shouldIncludeChapter(chapter, includedIds, ctx) &&
          shouldIncludeSubmission(s, chapter.participantIds, includedIds, ctx)
        );
      },
    ),
    supplements: {
      sections: supplements.length - supplementFiles.length,
      attachments: supplementFiles.length,
    },
  };
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}
