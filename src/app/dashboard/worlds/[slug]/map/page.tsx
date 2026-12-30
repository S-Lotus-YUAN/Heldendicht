import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { computeGraphLayout } from "@/lib/storymap-layout";
import { WorldMainTabs } from "@/components/WorldMainTabs";
import { CategoryLegend } from "@/components/CategoryLegend";
import StoryMapGraph, {
  type RelEdge,
  type WikiEdge,
} from "./StoryMapGraph";
import { unwrapRelation } from "@/lib/unwrapRelation";

type GraphNodeData = {
  id: string;
  title: string;
  slug: string;
  nodeType: string;
  status: string;
  isPlaceholder: boolean;
  characterType: "pc" | "npc" | null;
};

const WIDTH = 900;

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/worlds/[slug]/map">): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};
  return { title: `${world.name} ｜ 關係圖譜` };
}

export default async function StoryMapPage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/map">) {
  const { slug } = await params;
  await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) notFound();

  const { data: nodes } = await supabase
    .from("nodes")
    .select(
      "id, title, slug, node_type, status, is_placeholder, characters(character_type)",
    )
    .eq("world_id", world.id)
    .order("node_type")
    .order("title");

  const graphNodes: GraphNodeData[] = (nodes ?? []).map((n) => {
    const char = unwrapRelation(n.characters);
    return {
      id: n.id,
      title: n.title,
      slug: n.slug,
      nodeType: n.node_type,
      status: n.status,
      isPlaceholder: n.is_placeholder,
      characterType: char?.character_type ?? null,
    };
  });

  const nodeIds = graphNodes.map((n) => n.id);
  const statusMap = new Map(graphNodes.map((n) => [n.id, n.status]));

  const [{ data: relationships }, { data: wikilinks }, { data: isStaff }] = await Promise.all([
    supabase
      .from("relationships")
      .select("id, node_a_id, node_b_id, label, status")
      .eq("world_id", world.id),
    nodeIds.length > 0
      ? supabase
          .from("wikilinks")
          .select("source_node_id, target_node_id")
          .in("source_node_id", nodeIds)
      : Promise.resolve({ data: [] as { source_node_id: string; target_node_id: string }[] }),
    supabase.rpc("is_world_staff", { p_world_id: world.id }),
  ]);

  // 連線的另一端可能是這位讀者看不到的條目,留著會讓版面計算找不到節點而出錯。
  const visibleRelationships = (relationships ?? []).filter(
    (r) => statusMap.has(r.node_a_id) && statusMap.has(r.node_b_id),
  );
  const relEdges: RelEdge[] = visibleRelationships.map((r) => ({
    kind: "relationship",
    source: r.node_a_id,
    target: r.node_b_id,
    label: r.label,
    dashed:
      r.status === "revoked" ||
      statusMap.get(r.node_a_id) !== "approved" ||
      statusMap.get(r.node_b_id) !== "approved",
  }));

  const seenWikiPairs = new Set<string>();
  const wikiEdges: WikiEdge[] = [];
  for (const w of wikilinks ?? []) {
    if (!statusMap.has(w.target_node_id)) continue;
    const key = [w.source_node_id, w.target_node_id].sort().join("|");
    if (seenWikiPairs.has(key)) continue;
    seenWikiPairs.add(key);
    const alreadyRelated = relEdges.some(
      (r) =>
        (r.source === w.source_node_id && r.target === w.target_node_id) ||
        (r.source === w.target_node_id && r.target === w.source_node_id),
    );
    if (alreadyRelated || w.source_node_id === w.target_node_id) continue;
    wikiEdges.push({
      kind: "wikilink",
      source: w.source_node_id,
      target: w.target_node_id,
    });
  }

  const height = Math.max(480, Math.min(900, 140 + graphNodes.length * 26));
  const positioned = computeGraphLayout(
    graphNodes.map((n) => ({ id: n.id, title: n.title })),
    [...relEdges, ...wikiEdges].map((e) => ({ source: e.source, target: e.target })),
    WIDTH,
    height,
  );
  const posMap = new Map(positioned.map((p) => [p.id, p]));
  const positionedNodes = graphNodes.map((n) => ({
    ...n,
    x: posMap.get(n.id)?.x ?? WIDTH / 2,
    y: posMap.get(n.id)?.y ?? height / 2,
  }));

  return (
    <div>
      <WorldMainTabs
        basePath={`/dashboard/worlds/${world.slug}`}
        showAdminTab={Boolean(isStaff)}
      />
      <Link
        href={`/tools/family-tree?world=${encodeURIComponent(world.slug)}`}
        className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm hover:bg-muted"
      >
        產生家族樹
      </Link>

      {graphNodes.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">這個世界觀還沒有條目。</p>
      ) : (
        <>
          <StoryMapGraph
            nodes={positionedNodes}
            relEdges={relEdges}
            wikiEdges={wikiEdges}
            width={WIDTH}
            height={height}
            basePath={`/dashboard/worlds/${world.slug}/nodes`}
          />

          <div className="mt-4 flex flex-col gap-2">
            <CategoryLegend />
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
              <span>── 實線:生效關係線</span>
              <span>┄┄ 虛線:已撤銷 / 未過審</span>
              <span>···· 細點線:WikiLink 提及</span>
              <span>◌ 虛線圈:條目未過審</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
