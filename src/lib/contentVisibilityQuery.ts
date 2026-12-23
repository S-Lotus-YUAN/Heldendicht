import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import type { ContentVisibility } from "@/lib/contentVisibility";

export type VisibilityViewer = { id: string; name: string };
export type PartVisibility = {
  visibility: ContentVisibility;
  authorId: string | null;
  viewers: VisibilityViewer[];
};
export type NodeVisibility = {
  node: { visibility: ContentVisibility; viewers: VisibilityViewer[] };
  /** key 是區塊或附件的 id */
  parts: Map<string, PartVisibility>;
};

/**
 * 條目與底下區塊、附件的可見範圍。跟主要查詢分開:資料庫還沒加上這些欄位
 * 時回傳 null,只是沒有這個功能,頁面照常顯示。
 */
export async function fetchNodeVisibility(
  supabase: Awaited<ReturnType<typeof createClient>>,
  nodeId: string,
  /** 訪客讀不到名單,公開頁面不用查。 */
  withViewers: boolean,
): Promise<NodeVisibility | null> {
  const [node, sections, attachments, grants] = await Promise.all([
    supabase.from("nodes").select("visibility").eq("id", nodeId).maybeSingle(),
    supabase.from("node_sections").select("id, visibility, created_by").eq("node_id", nodeId),
    supabase.from("node_attachments").select("id, visibility, uploader_id").eq("node_id", nodeId),
    withViewers
      ? supabase
          .from("content_view_grants")
          .select("section_id, attachment_id, user_id, profiles(display_name, username)")
          .eq("node_id", nodeId)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (node.error || !node.data || sections.error || attachments.error || grants.error) return null;

  const parts = new Map<string, PartVisibility>();
  for (const s of sections.data) {
    parts.set(s.id, { visibility: s.visibility, authorId: s.created_by, viewers: [] });
  }
  for (const a of attachments.data) {
    parts.set(a.id, { visibility: a.visibility, authorId: a.uploader_id, viewers: [] });
  }
  const nodeViewers: VisibilityViewer[] = [];
  for (const g of grants.data) {
    const profile = unwrapRelation(g.profiles);
    const viewer = { id: g.user_id, name: profile?.display_name || profile?.username || "未知玩家" };
    const partId = g.section_id ?? g.attachment_id;
    if (partId) parts.get(partId)?.viewers.push(viewer);
    else nodeViewers.push(viewer);
  }
  return { node: { visibility: node.data.visibility, viewers: nodeViewers }, parts };
}
