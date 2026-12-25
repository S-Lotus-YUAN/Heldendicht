import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { formatTaipeiDateTime } from "@/lib/taipeiTime";
import { diffText, type DiffPart } from "@/lib/textDiff";

export type ReviewChanges = {
  reviewedAt: string;
  /** 沒有更動是 null */
  title: DiffPart[] | null;
  content: DiffPart[] | null;
  /** 上次審核後改過標題或內文的人 */
  editors: string[];
};

/**
 * 條目從上次審核到現在,標題和內文改了什麼。還沒審核過回傳 null。
 *
 * node_revisions 存的是每次修改「之前」的樣子,所以上次審核之後的第一筆,
 * 就是審核當下的內容。讀取失敗要丟出來,不能讓審核的人以為沒有更動。
 */
export async function fetchReviewChanges(
  supabase: Awaited<ReturnType<typeof createClient>>,
  node: { id: string; title: string; content: string; reviewed_at: string | null },
): Promise<ReviewChanges | null> {
  if (!node.reviewed_at) return null;

  const [first, edits] = await Promise.all([
    supabase
      .from("node_revisions")
      .select("title, content")
      .eq("node_id", node.id)
      .gt("created_at", node.reviewed_at)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("node_revisions")
      .select("editor_id")
      .eq("node_id", node.id)
      .gt("created_at", node.reviewed_at),
  ]);
  if (first.error) throw first.error;
  if (edits.error) throw edits.error;

  const editorIds = [...new Set(edits.data.map((r) => r.editor_id))];
  const { data: editors } =
    editorIds.length > 0
      ? await supabase.from("profiles").select("display_name, username").in("id", editorIds)
      : { data: [] };

  return {
    reviewedAt: formatTaipeiDateTime(node.reviewed_at),
    title: first.data ? diffText(first.data.title, node.title) : null,
    content: first.data ? diffText(first.data.content, node.content) : null,
    editors: (editors ?? []).map((p) => p.display_name || p.username || "未知使用者"),
  };
}
