import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContentVisibility } from "../contentVisibility.ts";
import type { UsagePermission } from "../nodeUsage.ts";
import type {
  CharacterType,
  Database,
  FieldInputType,
  Json,
  NodeStatus,
  NodeType,
  RelationshipDirection,
  StoryChapterSubmissionStatus,
} from "../supabase/database.types.ts";
import { unwrapRelation } from "../unwrapRelation.ts";
import { describeFile, type ExportFile } from "./fileRef.ts";
import {
  decideNode,
  isOwnSubmission,
  isOwnSupplement,
  nodeOwnerId,
  shouldIncludeChapter,
  shouldIncludePart,
  shouldIncludeRelationship,
  shouldIncludeSubmission,
  type ExportMode,
} from "./policy.ts";
import { summarizeExport } from "./preview.ts";
import {
  EXPORT_PAGE_SIZE,
  ExportQueryError,
  fetchAllRows,
  FIRST,
  loadExportContext,
  loadExportIndex,
} from "./query.ts";

/** 每頁最多幾個條目,也是 .in() 一次帶的 id 上限。 */
export const NODES_PER_PAGE = 100;
const CHAPTERS_PER_PAGE = 50;
/** Vercel 單次回應上限約 4.5 MB,留一些餘裕就提早換頁。 */
export const MAX_PAGE_BYTES = 3 * 1024 * 1024;

type Client = SupabaseClient<Database>;

/** 只輸出顯示名稱和網址代號,不輸出使用者 id。 */
export type Author = { name: string; username: string | null } | null;

type FieldDefinition = {
  id: string;
  label: string;
  order_index: number;
  field_type: FieldInputType;
  options: string[];
  range_min: number | null;
  range_max: number | null;
  range_step: number | null;
  example_value: string;
};

export type WorldPart = {
  world: {
    slug: string;
    name: string;
    tagline: string | null;
    description: string | null;
    owner: Author;
    is_public: boolean;
    is_solo: boolean;
    pc_auto_approve: boolean;
    npc_auto_approve: boolean;
    member_items_open: boolean;
    unofficial_auto_publish: boolean;
    default_pc_quota: number;
    story_timeline_year_start: number | null;
    story_timeline_year_end: number | null;
    social_links: Json;
    created_at: string;
    banner: ExportFile | null;
    icon: ExportFile | null;
  };
  rules: { label: string; content: string; order_index: number }[];
  categories: {
    id: string;
    name: string;
    description: string | null;
    parent_id: string | null;
    accepts_submissions: boolean;
    order_index: number;
  }[];
  category_fields: (FieldDefinition & { category_id: string; is_required: boolean })[];
  character_fields: (FieldDefinition & { character_type: CharacterType | null })[];
  section_templates: { label: string; example_content: string; order_index: number }[];
  map_layers: { id: string; name: string; order_index: number; image: ExportFile | null }[];
  relationships: {
    node_a_id: string;
    node_b_id: string;
    label: string | null;
    label_reverse: string | null;
    description: string | null;
    direction: RelationshipDirection;
  }[];
  announcements: {
    title: string;
    content: string;
    author: Author;
    created_at: string;
    images: ExportFile[];
  }[];
  events: {
    title: string;
    description: string;
    quota: number;
    signup_opens_at: string;
    signup_closes_at: string;
    submission_deadline: string | null;
    allow_multiple_entries_per_account: boolean;
    eligibility: { field_id: string; required_value: string }[];
  }[];
  /** 未收錄的條目只給原因和數量,不給標題。 */
  excluded: { label: string; count: number }[];
};

export type ExportedAttachment = ExportFile & {
  is_image: boolean;
  is_spoiler: boolean;
  visibility: ContentVisibility;
  author: Author;
};

export type ExportedNode = {
  id: string;
  slug: string;
  title: string;
  node_type: NodeType;
  character_type: CharacterType | null;
  category_id: string | null;
  is_official: boolean;
  usage_permission: UsagePermission;
  visibility: ContentVisibility;
  status: NodeStatus;
  author: Author;
  created_at: string;
  updated_at: string;
  content: string;
  image: ExportFile | null;
  avatar: ExportFile | null;
  illustration: ExportFile | null;
  attachments: ExportedAttachment[];
  map: { layer_id: string | null; x: number; y: number } | null;
  fields: { field_id: string; value: string }[];
  sections: {
    title: string;
    content: string;
    visibility: ContentVisibility;
    is_spoiler: boolean;
    author: Author;
    order_index: number;
  }[];
  timeline: {
    label: string;
    description: string;
    content: string;
    is_spoiler: boolean;
    order_index: number;
    world_year: number | null;
    world_year_month: number | null;
    world_year_day: number | null;
    image: ExportFile | null;
  }[];
  links: { text: string; target_id: string }[];
};

export type ExportedChapter = {
  id: string;
  title: string;
  scope: "official" | "character";
  character_id: string | null;
  description: string | null;
  order_index: number;
  year_start: number | null;
  year_start_month: number | null;
  year_start_day: number | null;
  year_end: number | null;
  year_end_month: number | null;
  year_end_day: number | null;
  steps: {
    order_index: number;
    text: string | null;
    node_id: string | null;
    pov_character_id: string | null;
  }[];
  participants: string[];
  submissions: {
    kind: "character" | "group";
    character_id: string | null;
    /** 投稿者就是匯出者,角色沒收錄也保留內容。 */
    is_own: boolean;
    content: string;
    author: Author;
  }[];
};

/** 自己寫在別人條目上的內容。條目只留標題,不留 id 和代稱。 */
export type ExportedSupplement = {
  node_title: string;
  sections: {
    title: string;
    content: string;
    visibility: ContentVisibility;
    is_spoiler: boolean;
    order_index: number;
  }[];
  attachments: ExportedAttachment[];
};

export type ExportedSubmission = {
  chapter_title: string;
  kind: "character" | "group";
  character_id: string | null;
  status: StoryChapterSubmissionStatus;
  content: string;
  updated_at: string;
};

/** next 是下一頁的起點,null 代表讀完了。 */
export type NodePage = { nodes: ExportedNode[]; next: string | null };
export type ChapterPage = { chapters: ExportedChapter[]; next: string | null };
export type SupplementPage = { supplements: ExportedSupplement[]; next: string | null };
export type SubmissionPage = { submissions: ExportedSubmission[]; next: string | null };

async function loadAuthors(
  supabase: Client,
  ids: (string | null)[],
): Promise<(id: string | null) => Author> {
  const unique = [...new Set(ids.filter((id) => id !== null))];
  const authors = new Map<string, Author>();
  for (let i = 0; i < unique.length; i += NODES_PER_PAGE) {
    const chunk = unique.slice(i, i + NODES_PER_PAGE);
    // profiles 的 email 沒有開放讀取,一定要逐欄列出。
    const rows = await fetchAllRows("profiles", "id", (after) =>
      supabase
        .from("profiles")
        .select("id, display_name, username")
        .in("id", chunk)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    );
    for (const p of rows) {
      authors.set(p.id, { name: p.display_name || p.username || "未知玩家", username: p.username });
    }
  }
  return (id) => (id ? (authors.get(id) ?? null) : null);
}

/** 取前面幾筆,總大小不超過上限;第一筆再大也會給,不然永遠讀不完。 */
export function takeWithinBytes<T>(items: T[], maxBytes: number): T[] {
  const encoder = new TextEncoder();
  let bytes = 0;
  const count = items.findIndex((item, i) => {
    bytes += encoder.encode(JSON.stringify(item)).length;
    return i > 0 && bytes > maxBytes;
  });
  return count === -1 ? items : items.slice(0, count);
}

const byOrder = (a: { order_index: number }, b: { order_index: number }) =>
  a.order_index - b.order_index;

function groupBy<T>(rows: T[], keyOf: (row: T) => string): (key: string) => T[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(keyOf(row));
    if (group) group.push(row);
    else groups.set(keyOf(row), [row]);
  }
  return (key) => groups.get(key) ?? [];
}

/** 世界觀層級的內容,加上只收兩端都收錄的關係線。不是成員時回傳 null。 */
export async function loadWorldPart(
  supabase: Client,
  world: { id: string; is_solo: boolean },
  userId: string,
  mode: ExportMode = "world",
): Promise<WorldPart | null> {
  const loaded = await loadExportIndex(supabase, world, userId, mode);
  if (!loaded) return null;
  const { ctx, index } = loaded;

  const fieldColumns =
    "id, label, order_index, field_type, options, range_min, range_max, range_step, example_value" as const;
  const [
    settings,
    rules,
    categories,
    categoryFields,
    characterFields,
    templates,
    layers,
    relationships,
    announcements,
    announcementImages,
    events,
  ] = await Promise.all([
    supabase
      .from("worlds")
      .select(
        "slug, name, tagline, description, owner_id, is_public, is_solo, pc_auto_approve, npc_auto_approve, member_items_open, unofficial_auto_publish, default_pc_quota, story_timeline_year_start, story_timeline_year_end, social_links, created_at, banner_path, icon_path",
      )
      .eq("id", world.id)
      .single(),
    fetchAllRows("world_rule_fields", "id", (after) =>
      supabase
        .from("world_rule_fields")
        .select("id, label, content, order_index")
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("world_content_categories", "id", (after) =>
      supabase
        .from("world_content_categories")
        .select("id, name, description, parent_id, accepts_submissions, order_index")
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("world_category_fields", "id", (after) =>
      supabase
        .from("world_category_fields")
        .select(`${fieldColumns}, category_id, is_required`)
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("world_character_fields", "id", (after) =>
      supabase
        .from("world_character_fields")
        .select(`${fieldColumns}, character_type`)
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("world_section_templates", "id", (after) =>
      supabase
        .from("world_section_templates")
        .select("id, label, example_content, order_index")
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("world_map_layers", "id", (after) =>
      supabase
        .from("world_map_layers")
        .select("id, name, order_index, image_path")
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("relationships", "id", (after) =>
      supabase
        .from("relationships")
        .select("id, node_a_id, node_b_id, label, label_reverse, description, direction, status")
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("world_announcements", "id", (after) =>
      supabase
        .from("world_announcements")
        .select("id, title, content, author_id, created_at")
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("announcement_attachments", "id", (after) =>
      supabase
        .from("announcement_attachments")
        .select("id, announcement_id, storage_path, file_name, file_size")
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("world_events", "id", (after) =>
      supabase
        .from("world_events")
        .select(
          "id, title, description, quota, signup_opens_at, signup_closes_at, submission_deadline, allow_multiple_entries_per_account, eligibility:world_event_eligibility_rules(field_id, required_value)",
        )
        .eq("world_id", world.id)
        .gt("id", after ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
  ]);
  if (settings.error) throw new ExportQueryError("worlds", settings.error);

  const { owner_id, banner_path, icon_path, ...worldRow } = settings.data;
  const authorOf = await loadAuthors(supabase, [
    owner_id,
    ...announcements.map((a) => a.author_id),
  ]);
  const includedIds = new Set(
    index.nodes.filter((n) => decideNode(n, ctx).included).map((n) => n.id),
  );
  const imagesOf = groupBy(announcementImages, (a) => a.announcement_id);
  const byTime = (a: { created_at: string }, b: { created_at: string }) =>
    a.created_at < b.created_at ? -1 : 1;

  const part: WorldPart = {
    world: {
      ...worldRow,
      owner: authorOf(owner_id),
      banner: describeFile({ kind: "world_banner", id: world.id }, banner_path),
      icon: describeFile({ kind: "world_icon", id: world.id }, icon_path),
    },
    rules: rules
      .sort(byOrder)
      .map(({ label, content, order_index }) => ({ label, content, order_index })),
    categories: categories.sort(byOrder),
    category_fields: categoryFields.sort(byOrder),
    character_fields: characterFields.sort(byOrder),
    section_templates: templates
      .sort(byOrder)
      .map(({ label, example_content, order_index }) => ({ label, example_content, order_index })),
    map_layers: layers.sort(byOrder).map(({ image_path, ...layer }) => ({
      ...layer,
      image: describeFile({ kind: "map_layer", id: layer.id }, image_path),
    })),
    relationships: relationships
      .filter((r) => shouldIncludeRelationship(r, includedIds))
      .map(({ node_a_id, node_b_id, label, label_reverse, description, direction }) => ({
        node_a_id,
        node_b_id,
        label,
        label_reverse,
        description,
        direction,
      })),
    announcements: announcements
      .sort(byTime)
      .map(({ id, title, content, author_id, created_at }) => ({
        title,
        content,
        author: authorOf(author_id),
        created_at,
        images: imagesOf(id).flatMap(
          (a) =>
            describeFile(
              { kind: "announcement_image", id: a.id },
              a.storage_path,
              a.file_name,
              a.file_size,
            ) ?? [],
        ),
      })),
    events: events
      .sort((a, b) => (a.signup_opens_at < b.signup_opens_at ? -1 : 1))
      .map((e) => ({
        title: e.title,
        description: e.description,
        quota: e.quota,
        signup_opens_at: e.signup_opens_at,
        signup_closes_at: e.signup_closes_at,
        submission_deadline: e.submission_deadline,
        allow_multiple_entries_per_account: e.allow_multiple_entries_per_account,
        eligibility: e.eligibility,
      })),
    excluded: summarizeExport(index, ctx).excluded.map((g) => ({
      label: g.label,
      count: g.nodes.length,
    })),
  };
  return mode === "world" ? part : withoutWorldContent(part);
}

/** 匯出自己的創作時,只留下看懂自己條目需要的分類、欄位和圖層名稱。 */
function withoutWorldContent(part: WorldPart): WorldPart {
  return {
    ...part,
    world: { ...part.world, tagline: null, description: null, banner: null, icon: null },
    rules: [],
    categories: part.categories.map((c) => ({ ...c, description: null })),
    category_fields: part.category_fields.map((f) => ({ ...f, example_value: "" })),
    character_fields: part.character_fields.map((f) => ({ ...f, example_value: "" })),
    section_templates: [],
    map_layers: part.map_layers.map((l) => ({ ...l, image: null })),
    announcements: [],
    events: [],
  };
}

function toAttachment(
  a: Pick<
    Database["public"]["Tables"]["node_attachments"]["Row"],
    | "id"
    | "uploader_id"
    | "storage_path"
    | "file_name"
    | "file_size"
    | "kind"
    | "is_spoiler"
    | "visibility"
  >,
  authorOf: (id: string | null) => Author,
): ExportedAttachment[] {
  const file = describeFile(
    { kind: "node_attachment", id: a.id },
    a.storage_path,
    a.file_name,
    a.file_size,
  );
  if (!file) return [];
  return [
    {
      ...file,
      is_image: a.kind === "image",
      is_spoiler: a.is_spoiler,
      visibility: a.visibility,
      author: authorOf(a.uploader_id),
    },
  ];
}

/** 一頁條目,連同底下的區塊、欄位值、個人時間軸和 WikiLink。不是成員時回傳 null。 */
export async function loadNodePage(
  supabase: Client,
  world: { id: string; is_solo: boolean },
  userId: string,
  after: string | null,
  mode: ExportMode = "world",
  maxBytes = MAX_PAGE_BYTES,
): Promise<NodePage | null> {
  // 每一頁都重查身分和授權,匯出途中被收回的就不會再給。
  const ctx = await loadExportContext(supabase, world, userId, mode);
  if (!ctx) return null;

  const { data: rows, error } = await supabase
    .from("nodes")
    .select(
      "id, slug, title, node_type, category_id, is_official, usage_permission, visibility, status, is_placeholder, creator_id, created_at, updated_at, content, map_layer_id, map_x, map_y, image_path, characters(character_type, owner_id, avatar_path, illustration_path), category_field_values(field_id, value), character_field_values(field_id, value)",
    )
    .eq("world_id", world.id)
    .gt("id", after ?? FIRST)
    .order("id")
    .limit(NODES_PER_PAGE);
  if (error) throw new ExportQueryError("nodes", error);
  if (rows.length === 0) return { nodes: [], next: null };
  const lastId = rows[rows.length - 1].id;

  const included = rows
    .map((row) => {
      const character = unwrapRelation(row.characters);
      return { ...row, character, owner_id: character?.owner_id ?? null };
    })
    .filter((row) => decideNode(row, ctx).included);
  if (included.length === 0) return { nodes: [], next: lastId };
  const ids = included.map((n) => n.id);

  const [sections, timeline, links, attachments] = await Promise.all([
    fetchAllRows("node_sections", "id", (cursor) =>
      supabase
        .from("node_sections")
        .select("id, node_id, title, content, visibility, is_spoiler, created_by, order_index")
        .in("node_id", ids)
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("character_timeline_events", "id", (cursor) =>
      supabase
        .from("character_timeline_events")
        .select(
          "id, node_id, label, description, content, is_spoiler, order_index, world_year, world_year_month, world_year_day, image_path",
        )
        .in("node_id", ids)
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("wikilinks", "id", (cursor) =>
      supabase
        .from("wikilinks")
        .select("id, source_node_id, target_node_id, raw_text")
        .in("source_node_id", ids)
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("node_attachments", "id", (cursor) =>
      supabase
        .from("node_attachments")
        .select(
          "id, node_id, visibility, uploader_id, storage_path, file_name, file_size, kind, is_spoiler, created_at",
        )
        .in("node_id", ids)
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
  ]);
  const authorOf = await loadAuthors(supabase, [
    ...included.map(nodeOwnerId),
    ...sections.map((s) => s.created_by),
    ...attachments.map((a) => a.uploader_id),
  ]);
  const sectionsOf = groupBy(sections, (s) => s.node_id);
  const timelineOf = groupBy(timeline, (t) => t.node_id);
  const attachmentsOf = groupBy(attachments, (a) => a.node_id);
  const linksOf = groupBy(links, (l) => l.source_node_id);

  const nodes = included.map(
    (n): ExportedNode => ({
      id: n.id,
      slug: n.slug,
      title: n.title,
      node_type: n.node_type,
      character_type: n.character?.character_type ?? null,
      category_id: n.category_id,
      is_official: n.is_official,
      usage_permission: n.usage_permission,
      visibility: n.visibility,
      status: n.status,
      author: authorOf(nodeOwnerId(n)),
      created_at: n.created_at,
      updated_at: n.updated_at,
      content: n.content,
      image: describeFile({ kind: "node_image", id: n.id }, n.image_path),
      avatar: describeFile({ kind: "node_avatar", id: n.id }, n.character?.avatar_path ?? null),
      illustration: describeFile(
        { kind: "node_illustration", id: n.id },
        n.character?.illustration_path ?? null,
      ),
      attachments: attachmentsOf(n.id)
        .filter((a) =>
          shouldIncludePart({ ...a, kind: "attachment", author_id: a.uploader_id }, n, ctx),
        )
        .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
        .flatMap((a) => toAttachment(a, authorOf)),
      map:
        n.map_x !== null && n.map_y !== null
          ? { layer_id: n.map_layer_id, x: n.map_x, y: n.map_y }
          : null,
      fields: [...n.category_field_values, ...n.character_field_values].filter(
        (f) => f.value !== "",
      ),
      sections: sectionsOf(n.id)
        .filter((s) => shouldIncludePart({ ...s, kind: "section", author_id: s.created_by }, n, ctx))
        .sort(byOrder)
        .map((s) => ({
          title: s.title,
          content: s.content,
          visibility: s.visibility,
          is_spoiler: s.is_spoiler,
          author: authorOf(s.created_by ?? nodeOwnerId(n)),
          order_index: s.order_index,
        })),
      timeline: timelineOf(n.id)
        .sort(byOrder)
        .map((t) => ({
          label: t.label,
          description: t.description,
          content: t.content,
          is_spoiler: t.is_spoiler,
          order_index: t.order_index,
          world_year: t.world_year,
          world_year_month: t.world_year_month,
          world_year_day: t.world_year_day,
          image: describeFile({ kind: "timeline_image", id: t.id }, t.image_path),
        })),
      links: linksOf(n.id).map((l) => ({ text: l.raw_text, target_id: l.target_node_id })),
    }),
  );

  const page = takeWithinBytes(nodes, maxBytes);
  return { nodes: page, next: page.length < nodes.length ? page[page.length - 1].id : lastId };
}

/** 一頁章節,連同段落、參與角色和已核准的投稿。不是成員時回傳 null。 */
export async function loadChapterPage(
  supabase: Client,
  world: { id: string; is_solo: boolean },
  userId: string,
  after: string | null,
  mode: ExportMode = "world",
  maxBytes = MAX_PAGE_BYTES,
): Promise<ChapterPage | null> {
  const loaded = await loadExportIndex(supabase, world, userId, mode);
  if (!loaded) return null;
  const { ctx, index } = loaded;
  const includedIds = new Set(
    index.nodes.filter((n) => decideNode(n, ctx).included).map((n) => n.id),
  );
  const indexed = new Map(index.chapters.map((c) => [c.id, c]));
  const ifIncluded = (id: string | null) => (id !== null && includedIds.has(id) ? id : null);

  const { data: rows, error } = await supabase
    .from("story_chapters")
    .select(
      "id, title, scope, character_id, description, order_index, year_start, year_start_month, year_start_day, year_end, year_end_month, year_end_day",
    )
    .eq("world_id", world.id)
    .gt("id", after ?? FIRST)
    .order("id")
    .limit(CHAPTERS_PER_PAGE);
  if (error) throw new ExportQueryError("story_chapters", error);
  if (rows.length === 0) return { chapters: [], next: null };
  const lastId = rows[rows.length - 1].id;

  // 剛好在讀完索引之後才新增的章節沒有參與名單可以核對,這次不收。
  const included = rows.filter((c) => {
    const chapter = indexed.get(c.id);
    return chapter !== undefined && shouldIncludeChapter(chapter, includedIds, ctx);
  });
  if (included.length === 0) return { chapters: [], next: lastId };
  const ids = included.map((c) => c.id);

  const [steps, submissions] = await Promise.all([
    fetchAllRows("story_steps", "id", (cursor) =>
      supabase
        .from("story_steps")
        .select("id, chapter_id, order_index, custom_text, node_id, pov_character_id")
        .in("chapter_id", ids)
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("story_chapter_submissions", "id", (cursor) =>
      supabase
        .from("story_chapter_submissions")
        .select("id, chapter_id, status, content, character_node_id, submitted_by")
        .in("chapter_id", ids)
        .eq("status", "approved")
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
  ]);
  const authorOf = await loadAuthors(
    supabase,
    submissions.map((s) => s.submitted_by),
  );
  const stepsOf = groupBy(steps, (s) => s.chapter_id);
  const submissionsOf = groupBy(submissions, (s) => s.chapter_id);

  const chapters = included.map((c): ExportedChapter => {
    const participantIds = indexed.get(c.id)?.participantIds ?? [];
    return {
      ...c,
      steps: stepsOf(c.id)
        .sort(byOrder)
        .map((s) => ({
          order_index: s.order_index,
          text: s.custom_text,
          node_id: ifIncluded(s.node_id),
          pov_character_id: ifIncluded(s.pov_character_id),
        })),
      participants: participantIds.filter((id) => includedIds.has(id)),
      submissions: submissionsOf(c.id)
        .filter((s) => 
            // 自己的投稿另外讀,見 loadSubmissionPage。
            mode === "world" && shouldIncludeSubmission(s, participantIds, includedIds, ctx),
        )
        .map((s) => ({
          // 要看欄位是不是空的,不能看角色有沒有收錄,否則個人投稿會變成共同投稿。
          kind: s.character_node_id === null ? "group" : "character",
          character_id: ifIncluded(s.character_node_id),
          is_own: s.submitted_by === userId,
          content: s.content,
          author: authorOf(s.submitted_by),
        })),
    };
  });

  const page = takeWithinBytes(chapters, maxBytes);
  return { chapters: page, next: page.length < chapters.length ? page[page.length - 1].id : lastId };
}

/** 一頁自己寫在別人條目上的區塊和附件,一個條目一筆。不是成員時回傳 null。 */
export async function loadSupplementPage(
  supabase: Client,
  world: { id: string; is_solo: boolean },
  userId: string,
  after: string | null,
  maxBytes = MAX_PAGE_BYTES,
): Promise<SupplementPage | null> {
  const loaded = await loadExportIndex(supabase, world, userId, "mine");
  if (!loaded) return null;
  const { ctx, index } = loaded;

  const nodeById = new Map(index.nodes.map((n) => [n.id, n]));
  const mine = index.parts.filter((p) => {
    const node = nodeById.get(p.node_id);
    return node !== undefined && isOwnSupplement(p, node, ctx);
  });
  const ids = [...new Set(mine.map((p) => p.node_id))]
    .sort()
    .filter((id) => id > (after ?? FIRST))
    .slice(0, NODES_PER_PAGE);
  if (ids.length === 0) return { supplements: [], next: null };

  const [sections, attachments] = await Promise.all([
    fetchAllRows("node_sections", "id", (cursor) =>
      supabase
        .from("node_sections")
        .select("id, node_id, title, content, visibility, is_spoiler, order_index")
        .in("node_id", ids)
        .eq("created_by", userId)
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
    fetchAllRows("node_attachments", "id", (cursor) =>
      supabase
        .from("node_attachments")
        .select(
          "id, node_id, visibility, uploader_id, storage_path, file_name, file_size, kind, is_spoiler",
        )
        .in("node_id", ids)
        .eq("uploader_id", userId)
        .gt("id", cursor ?? FIRST)
        .order("id")
        .limit(EXPORT_PAGE_SIZE),
    ),
  ]);
  const authorOf = await loadAuthors(supabase, [userId]);
  const sectionsOf = groupBy(sections, (s) => s.node_id);
  const attachmentsOf = groupBy(attachments, (a) => a.node_id);

  const supplements = ids.map(
    (id): ExportedSupplement => ({
      node_title: nodeById.get(id)?.title ?? "",
      sections: sectionsOf(id)
        .sort(byOrder)
        .map(({ title, content, visibility, is_spoiler, order_index }) => ({
          title,
          content,
          visibility,
          is_spoiler,
          order_index,
        })),
      attachments: attachmentsOf(id).flatMap((a) => toAttachment(a, authorOf)),
    }),
  );
  const page = takeWithinBytes(supplements, maxBytes);
  // 一次最多 NODES_PER_PAGE 個條目,最後一頁之後會再讀到一次空的頁。
  return { supplements: page, next: ids[page.length - 1] };
}

/** 一頁自己的副本投稿,不論審核狀態。不是成員時回傳 null。 */
export async function loadSubmissionPage(
  supabase: Client,
  world: { id: string; is_solo: boolean },
  userId: string,
  after: string | null,
  maxBytes = MAX_PAGE_BYTES,
): Promise<SubmissionPage | null> {
  const ctx = await loadExportContext(supabase, world, userId, "mine");
  if (!ctx) return null;

  const { data: rows, error } = await supabase
    .from("story_chapter_submissions")
    .select(
      "id, status, content, character_node_id, submitted_by, updated_by, updated_at, chapter:story_chapters!inner(world_id, title)",
    )
    .eq("chapter.world_id", world.id)
    .or(`submitted_by.eq.${userId},updated_by.eq.${userId}`)
    .gt("id", after ?? FIRST)
    .order("id")
    .limit(NODES_PER_PAGE);
  if (error) throw new ExportQueryError("story_chapter_submissions", error);
  if (rows.length === 0) return { submissions: [], next: null };

  const page = takeWithinBytes(rows, maxBytes);
  return {
    submissions: page
      .filter((s) => isOwnSubmission(s, ctx))
      .map((s) => ({
        chapter_title: unwrapRelation(s.chapter)?.title ?? "",
        kind: s.character_node_id === null ? "group" : "character",
        character_id: s.character_node_id,
        status: s.status,
        content: s.content,
        updated_at: s.updated_at,
      })),
    next: page[page.length - 1].id,
  };
}
