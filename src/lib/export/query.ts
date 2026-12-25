import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types.ts";
import { unwrapRelation } from "../unwrapRelation.ts";
import {
  createExportContext,
  type ExportContext,
  type ExportMode,
  type ExportNode,
  type ExportPart,
} from "./policy.ts";

/** 匯出時任何查詢失敗都要整個中止。缺漏的備份比沒有備份更糟。 */
export class ExportQueryError extends Error {
  constructor(table: string, cause: unknown) {
    super(`匯出時讀取 ${table} 失敗`, { cause });
    this.name = "ExportQueryError";
  }
}

export const EXPORT_PAGE_SIZE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * 讀完一張表的所有資料。Supabase 單次查詢有筆數上限,超過會默默截斷,而且
 * 上限可能比 EXPORT_PAGE_SIZE 小,所以不能用「這頁沒滿」判斷讀完,要讀到空的
 * 一頁為止。用上一頁最後的 key 接著讀,讀到一半有人新增或刪除也不會跳過資料。
 */
export async function fetchAllRows<K extends string, T extends Record<K, string>>(
  table: string,
  key: K,
  fetchPage: (after: string | null) => Page<T>,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const { data, error } = await fetchPage(after);
    if (error || !data) throw new ExportQueryError(table, error);
    if (data.length === 0) return rows;
    rows.push(...data);
    const last: string = data[data.length - 1][key];
    // key 沒有往前就會一直讀同一頁,寧可中止。
    if (after !== null && last <= after) throw new ExportQueryError(table, "分頁沒有前進");
    after = last;
  }
}

/** uuid 的最小值,第一頁用它當起點,每一頁就能用同一句查詢。 */
export const FIRST = "00000000-0000-0000-0000-000000000000";

export type ExportIndexNode = ExportNode & { title: string; slug: string };

/** 決定收錄範圍需要的資料,不含內文。 */
export type ExportIndex = {
  nodes: ExportIndexNode[];
  parts: (ExportPart & { file_size: number })[];
  relationships: { node_a_id: string; node_b_id: string; status: string }[];
  chapters: {
    id: string;
    scope: string;
    character_id: string | null;
    creator_id: string;
    participantIds: string[];
  }[];
  submissions: {
    chapter_id: string;
    status: string;
    character_node_id: string | null;
    submitted_by: string | null;
    updated_by: string | null;
  }[];
};

type World = { id: string; is_solo: boolean };

/** 匯出者的身分與授權名單。不是有效成員時回傳 null。 */
export async function loadExportContext(
  supabase: SupabaseClient<Database>,
  world: World,
  userId: string,
  mode: ExportMode = "world",
): Promise<ExportContext | null> {
  const memberships = await fetchAllRows("world_memberships", "id", (after) =>
    supabase
      .from("world_memberships")
      .select("id, world_id, user_id, role, status")
      .eq("world_id", world.id)
      .gt("id", after ?? FIRST)
      .order("id")
      .limit(EXPORT_PAGE_SIZE),
  );
  // 先確認身分,不是成員就不用讀其他資料。
  if (!createExportContext({ userId, world, memberships, usageGrants: [], viewGrants: [] })) {
    return null;
  }

  const [usageGrants, viewGrants] = await Promise.all([
    fetchAllRows("node_usage_grants", "node_id", (after) =>
      supabase
        .from("node_usage_grants")
        .select("node_id, user_id")
        .eq("user_id", userId)
        .gt("node_id", after ?? FIRST)
        .order("node_id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("content_view_grants", "id", (after) =>
      supabase
        .from("content_view_grants")
        .select("id, node_id, section_id, attachment_id, user_id")
        .eq("user_id", userId)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
  ]);

  return createExportContext({ userId, world, memberships, usageGrants, viewGrants, mode });
}

/**
 * 用登入者自己的 client 讀取,看不到的內容不會回傳。
 * 不是有效成員時回傳 null。
 */
export async function loadExportIndex(
  supabase: SupabaseClient<Database>,
  world: World,
  userId: string,
  mode: ExportMode = "world",
): Promise<{ ctx: ExportContext; index: ExportIndex } | null> {
  const ctx = await loadExportContext(supabase, world, userId, mode);
  if (!ctx) return null;

  const [nodes, sections, attachments, relationships, chapters, submissions] =
    await Promise.all([
      fetchAllRows("nodes", "id", (after) =>
        supabase
          .from("nodes")
          .select(
            "id, title, slug, node_type, status, is_placeholder, visibility, is_official, usage_permission, creator_id, characters(owner_id)",
          )
          .eq("world_id", world.id)
          .gt("id", after ?? FIRST)
          .order("id")
          .limit(EXPORT_PAGE_SIZE),
      ),
      fetchAllRows("node_sections", "id", (after) =>
        supabase
          .from("node_sections")
          .select("id, node_id, visibility, created_by, node:nodes!inner(world_id)")
          .eq("node.world_id", world.id)
          .gt("id", after ?? FIRST)
          .order("id")
          .limit(EXPORT_PAGE_SIZE),
      ),
      fetchAllRows("node_attachments", "id", (after) =>
        supabase
          .from("node_attachments")
          .select("id, node_id, visibility, uploader_id, file_size")
          .eq("world_id", world.id)
          .gt("id", after ?? FIRST)
          .order("id")
          .limit(EXPORT_PAGE_SIZE),
      ),
      fetchAllRows("relationships", "id", (after) =>
        supabase
          .from("relationships")
          .select("id, node_a_id, node_b_id, status")
          .eq("world_id", world.id)
          .gt("id", after ?? FIRST)
          .order("id")
          .limit(EXPORT_PAGE_SIZE),
      ),
      fetchAllRows("story_chapters", "id", (after) =>
        supabase
          .from("story_chapters")
          .select("id, scope, character_id, creator_id, participants:story_chapter_participants(character_node_id)")
          .eq("world_id", world.id)
          .gt("id", after ?? FIRST)
          .order("id")
          .limit(EXPORT_PAGE_SIZE),
      ),
      fetchAllRows("story_chapter_submissions", "id", (after) =>
        supabase
          .from("story_chapter_submissions")
          .select("id, chapter_id, status, character_node_id, submitted_by, updated_by, chapter:story_chapters!inner(world_id)")
          .eq("chapter.world_id", world.id)
          .gt("id", after ?? FIRST)
          .order("id")
          .limit(EXPORT_PAGE_SIZE),
      ),
    ]);

  return {
    ctx,
    index: {
      nodes: nodes.map(({ characters, ...node }) => ({
        ...node,
        owner_id: unwrapRelation(characters)?.owner_id ?? null,
      })),
      parts: [
        ...sections.map((s) => ({
          kind: "section" as const,
          id: s.id,
          node_id: s.node_id,
          visibility: s.visibility,
          author_id: s.created_by,
          file_size: 0,
        })),
        ...attachments.map((a) => ({
          kind: "attachment" as const,
          id: a.id,
          node_id: a.node_id,
          visibility: a.visibility,
          author_id: a.uploader_id,
          file_size: a.file_size,
        })),
      ],
      relationships,
      chapters: chapters.map((c) => ({
        id: c.id,
        scope: c.scope,
        character_id: c.character_id,
        creator_id: c.creator_id,
        participantIds: c.participants.map((p) => p.character_node_id),
      })),
      submissions,
    },
  };
}
