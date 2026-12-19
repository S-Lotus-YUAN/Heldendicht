import type { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type ReviewWorldSummary = {
  worldSlug: string;
  worldName: string;
  pendingNodesCount: number;
  stubNodesCount: number;
  openReportsCount: number;
};

export type ReviewSummary = {
  worlds: ReviewWorldSummary[];
  pendingNodesTotal: number;
  stubNodesTotal: number;
  openReportsTotal: number;
};

const IN_CHUNK_SIZE = 200;

function chunkIds(ids: string[]): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK_SIZE) {
    chunks.push(ids.slice(i, i + IN_CHUNK_SIZE));
  }
  return chunks;
}

/**
 * 算出目前使用者身為 staff(admin/editor)的每個世界觀,有多少「待審核」
 * 項目——節點審核(排除 WikiLink 自動建立、還沒補完類型/內文的待撰寫
 * 佔位節點,那些算另一類「待撰寫」,不是真的需要 staff 審核的項目)+
 * 未結案檢舉。後台首頁的卡片、頁首通知鈴鐺都呼叫這份共用邏輯,避免兩邊
 * 各自查詢算出不一致的數字。
 *
 * 刻意不把整個世界觀的全部 nodes / relationships 拉回來算:PostgREST
 * 預設單次最多回傳 1,000 列,世界觀條目破千後全表拉取會靜默漏算,而且把
 * 幾百個 UUID 塞進 reports.target_id in (...) 也會撐爆網址長度。改成:
 *   1. 每個管理世界觀直接用 head + count='exact' 算 pending / stub 數量(0 列傳輸)。
 *   2. 先查 status='open' 的未結案檢舉,再只拿那些 target_id 反查所屬的 world_id。
 */
export async function getStaffReviewSummary(
  supabase: SupabaseServerClient,
  userId: string,
): Promise<ReviewSummary> {
  const { data: staffMemberships } = await supabase
    .from("world_memberships")
    .select("world_id, world:worlds(slug, name)")
    .eq("user_id", userId)
    .in("role", ["admin", "editor"]);

  const staffWorlds = (staffMemberships ?? [])
    .map((m) => {
      const world = unwrapRelation(m.world);
      return world ? { id: m.world_id, slug: world.slug, name: world.name } : null;
    })
    .filter((w): w is { id: string; slug: string; name: string } => w !== null);

  if (staffWorlds.length === 0) {
    return { worlds: [], pendingNodesTotal: 0, stubNodesTotal: 0, openReportsTotal: 0 };
  }

  const staffWorldIds = staffWorlds.map((w) => w.id);

  const [perWorldNodeCounts, { data: openReports }] = await Promise.all([
    Promise.all(
      staffWorlds.map(async (w) => {
        const [{ count: pendingCount }, { count: stubCount }] = await Promise.all([
          supabase
            .from("nodes")
            .select("*", { count: "exact", head: true })
            .eq("world_id", w.id)
            .eq("status", "pending")
            .eq("is_placeholder", false),
          supabase
            .from("nodes")
            .select("*", { count: "exact", head: true })
            .eq("world_id", w.id)
            .eq("status", "pending")
            .eq("is_placeholder", true),
        ]);
        return {
          worldId: w.id,
          pendingNodesCount: pendingCount ?? 0,
          stubNodesCount: stubCount ?? 0,
        };
      }),
    ),
    supabase.from("reports").select("target_type, target_id").eq("status", "open"),
  ]);

  const reportedNodeIds = [
    ...new Set(
      (openReports ?? [])
        .filter((r) => r.target_type === "node")
        .map((r) => r.target_id),
    ),
  ];
  const reportedRelIds = [
    ...new Set(
      (openReports ?? [])
        .filter((r) => r.target_type === "relationship")
        .map((r) => r.target_id),
    ),
  ];

  const [nodeTargets, relTargets] = await Promise.all([
    Promise.all(
      chunkIds(reportedNodeIds).map((chunk) =>
        supabase
          .from("nodes")
          .select("id, world_id")
          .in("id", chunk)
          .in("world_id", staffWorldIds),
      ),
    ),
    Promise.all(
      chunkIds(reportedRelIds).map((chunk) =>
        supabase
          .from("relationships")
          .select("id, world_id")
          .in("id", chunk)
          .in("world_id", staffWorldIds),
      ),
    ),
  ]);

  const nodeWorldMap = new Map<string, string>();
  for (const res of nodeTargets) {
    for (const row of res.data ?? []) nodeWorldMap.set(row.id, row.world_id);
  }
  const relWorldMap = new Map<string, string>();
  for (const res of relTargets) {
    for (const row of res.data ?? []) relWorldMap.set(row.id, row.world_id);
  }

  const openReportCountByWorld = new Map<string, number>();
  for (const r of openReports ?? []) {
    const worldId =
      r.target_type === "node"
        ? nodeWorldMap.get(r.target_id)
        : relWorldMap.get(r.target_id);
    if (worldId) {
      openReportCountByWorld.set(worldId, (openReportCountByWorld.get(worldId) ?? 0) + 1);
    }
  }

  const countByWorld = new Map(perWorldNodeCounts.map((c) => [c.worldId, c]));
  const worlds: ReviewWorldSummary[] = [];
  let pendingNodesTotal = 0;
  let stubNodesTotal = 0;
  let openReportsTotal = 0;

  for (const w of staffWorlds) {
    const nodeCounts = countByWorld.get(w.id);
    const pendingNodesCount = nodeCounts?.pendingNodesCount ?? 0;
    const stubNodesCount = nodeCounts?.stubNodesCount ?? 0;
    const openReportsCount = openReportCountByWorld.get(w.id) ?? 0;
    pendingNodesTotal += pendingNodesCount;
    stubNodesTotal += stubNodesCount;
    openReportsTotal += openReportsCount;
    if (pendingNodesCount > 0 || stubNodesCount > 0 || openReportsCount > 0) {
      worlds.push({
        worldSlug: w.slug,
        worldName: w.name,
        pendingNodesCount,
        stubNodesCount,
        openReportsCount,
      });
    }
  }

  return { worlds, pendingNodesTotal, stubNodesTotal, openReportsTotal };
}
