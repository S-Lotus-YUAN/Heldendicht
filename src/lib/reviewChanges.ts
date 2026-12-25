import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { formatTaipeiDateTime } from "@/lib/taipeiTime";
import { diffText, type DiffPart } from "@/lib/textDiff";
import { pickReviewVersions, type RevisionRow } from "@/lib/reviewVersions";

export type ReviewChanges = {
  /** reviewed:上次審核之後又送審;first:第一次送審 */
  basis: "reviewed" | "first";
  /** 上次審核時間,第一次送審是 null */
  reviewedAt: string | null;
  /** 送審時間,舊資料是 null(改用目前的內容) */
  submittedAt: string | null;
  /** 第一次送審又沒有任何更早的版本,沒有東西可以比 */
  noBaseline: boolean;
  /** 沒有更動是 null */
  title: DiffPart[] | null;
  content: DiffPart[] | null;
  /** 從「前」到「送審」之間修改過的人 */
  editors: string[];
};

/**
 * 審核端看到的對比:「前」是上次審核的內容(第一次送審就是送審前的樣子),
 * 「後」是送出審核當下的內容,待審期間的修改不算。版本的算法見 reviewVersions.ts。
 *
 * node_revisions 存的是每次修改「之前」的樣子,讀取失敗要丟出來,
 * 不能讓審核的人以為沒有更動。
 */
export async function fetchReviewChanges(
  supabase: Awaited<ReturnType<typeof createClient>>,
  node: {
    id: string;
    title: string;
    content: string;
    reviewed_at: string | null;
    submitted_at: string | null;
  },
): Promise<ReviewChanges | null> {
  const cutoff = node.reviewed_at ?? node.submitted_at;
  if (!cutoff) return null;

  const { data, error } = await supabase
    .from("node_revisions")
    .select("title, content, editor_id, created_at")
    .eq("node_id", node.id)
    .gte("created_at", cutoff)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const versions = pickReviewVersions({
    current: { title: node.title, content: node.content },
    reviewedAt: node.reviewed_at,
    submittedAt: node.submitted_at,
    revisions: (data ?? []) as RevisionRow[],
  });

  const { baseline, target, editorIds } = versions;
  const editorRows =
    editorIds.length > 0
      ? await supabase.from("profiles").select("id, display_name, username").in("id", editorIds)
      : { data: [], error: null };
  if (editorRows.error) throw editorRows.error;
  const names = new Map(
    (editorRows.data ?? []).map((p) => [p.id, p.display_name || p.username || "未知使用者"]),
  );

  return {
    basis: node.reviewed_at ? "reviewed" : "first",
    reviewedAt: node.reviewed_at ? formatTaipeiDateTime(node.reviewed_at) : null,
    submittedAt: node.submitted_at ? formatTaipeiDateTime(node.submitted_at) : null,
    noBaseline: baseline === null,
    title: baseline ? diffText(baseline.title, target.title) : null,
    content: baseline ? diffText(baseline.content, target.content) : null,
    editors: editorIds.map((id) => names.get(id) ?? "未知使用者"),
  };
}
