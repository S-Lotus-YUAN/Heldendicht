"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import { generateNodeSlug } from "@/lib/slug";
import { setCategoryFieldValues } from "@/lib/actions/categoryFields";
import { NODE_MEDIA_BUCKET } from "@/lib/nodeMedia";
import { NODE_ATTACHMENTS_BUCKET } from "@/lib/attachments";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { parseVisibility } from "@/lib/contentVisibility";
import { fetchReviewChanges, type ReviewChanges } from "@/lib/reviewChanges";

export type NodeFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | undefined;

const CreateNodeSchema = z.object({
  worldId: z.uuid(),
  worldSlug: z.string().min(1),
  nodeType: z.enum(["location", "item", "faction", "concept", "event", "article"]),
  title: z.string().min(1, { error: "請輸入標題" }),
  content: z.string(),
  editMode: z.enum(["owner_only", "collaborative"]),
  // 選填,世界觀自訂的內容分類——分類是否開放投稿由 guard_node_category
  // trigger 把關,這裡不重複判斷。
  categoryId: z.union([z.uuid(), z.literal("")]).optional(),
});

const MAX_SLUG_ATTEMPTS = 5;

/** 資料庫 trigger 丟出來、可以直接顯示給使用者看的規則說明。 */
const NODE_RULE_MESSAGES = [
  "這個分類目前不開放投稿",
  "必須選擇一個分類",
  "這個世界觀目前不開放一般成員新增物產",
  "Paro 世界觀只開放成員",
  "這個企劃已經結束",
];

function isNodeRuleMessage(message: string): boolean {
  return NODE_RULE_MESSAGES.some((m) => message.includes(m));
}

/**
 * 建立地點/物產節點(角色正史走 characters.ts 的 create_character RPC,不走這裡)。
 * 建立者必須是該世界觀成員,狀態一律從 pending 開始 —— 這兩點都由
 * nodes_insert_member 這條 RLS policy 保證,這裡不重複檢查。
 *
 * slug 不讓使用者自己填(標題常常是中文,硬要想一個英數字網址代號體驗很差),
 * 改成自動產生(見 lib/slug.ts),撞號時重試幾次即可——世界觀內節點量
 * 不大,撞號機率極低。
 */
export async function createNode(
  _prevState: NodeFormState,
  formData: FormData,
): Promise<NodeFormState> {
  const user = await requireUser();

  const parsed = CreateNodeSchema.safeParse({
    worldId: formData.get("worldId"),
    worldSlug: formData.get("worldSlug"),
    nodeType: formData.get("node_type"),
    title: formData.get("title"),
    content: formData.get("content") ?? "",
    editMode: formData.get("editMode"),
    categoryId: formData.get("categoryId") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();

  // 這個分類要求填的欄位——用當下資料庫的清單重新驗證,不信任表單自己
  // 夾帶的欄位 id/是否必填,避免有人繞過瀏覽器端的 required 屬性送出
  // 空值。在真的建立節點之前就先擋下,不要留下必填欄位沒填的節點。
  let categoryFields: {
    id: string;
    label: string;
    is_required: boolean;
    field_type: "text" | "select" | "range";
    options: string[];
    range_min: number | null;
    range_max: number | null;
  }[] = [];
  if (parsed.data.categoryId) {
    const { data: fields } = await supabase
      .from("world_category_fields")
      .select("id, label, is_required, field_type, options, range_min, range_max")
      .eq("category_id", parsed.data.categoryId)
      .order("order_index", { ascending: true });
    categoryFields = fields ?? [];
  }
  const fieldValues: Record<string, string> = {};
  for (const f of categoryFields) {
    const v = formData.get(`field_${f.id}`);
    const value = typeof v === "string" ? v : "";
    if (f.is_required && value.trim() === "") {
      return { error: `請填寫「${f.label}」` };
    }
    fieldValues[f.id] = value;
  }

  // 公開是預設值,不用帶;非公開要在建立的當下就生效,否則追蹤者會先收到通知。
  const visibility = parseVisibility(formData.get("visibility"));

  let data: { id: string; slug: string } | null = null;
  let error: { code?: string; message: string } | null = null;
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    const result = await supabase
      .from("nodes")
      .insert({
        world_id: parsed.data.worldId,
        node_type: parsed.data.nodeType,
        title: parsed.data.title,
        slug: generateNodeSlug(parsed.data.title),
        content: parsed.data.content,
        edit_mode: parsed.data.editMode,
        creator_id: user.id,
        category_id: parsed.data.categoryId || null,
        ...(visibility !== "public" && { visibility }),
      })
      .select("id, slug")
      .single();
    data = result.data;
    error = result.error;
    if (!error || error.code !== "23505") break;
  }

  if (error) {
    return {
      error:
        isNodeRuleMessage(error.message)
          ? error.message
          : error.code === "23505"
            ? "建立失敗,請稍後再試"
            : "建立失敗,可能是你還不是這個世界觀的成員",
    };
  }
  if (!data) {
    return { error: "建立失敗,請稍後再試" };
  }

  if (categoryFields.length > 0) {
    await setCategoryFieldValues(
      data.id,
      parsed.data.worldSlug,
      categoryFields.map((f) => ({
        id: f.id,
        label: f.label,
        isRequired: f.is_required,
        fieldType: f.field_type,
        options: f.options,
        rangeMin: f.range_min,
        rangeMax: f.range_max,
      })),
      fieldValues,
    );
  }

  redirect(`/dashboard/worlds/${parsed.data.worldSlug}/nodes/${data.slug}`);
}

const UpdateNodeContentSchema = z.object({
  nodeId: z.uuid(),
  worldSlug: z.string().min(1),
  nodeSlug: z.string().min(1),
  title: z.string().min(1, { error: "請輸入標題" }),
  content: z.string(),
  // 只有「補完」WikiLink 自動建立的待撰寫節點時才會帶這個欄位,
  // 一般節點編輯表單沒有這個欄位,formData.get() 會是 null。
  nodeType: z.enum(["location", "item", "faction", "concept", "event", "article"]).optional(),
  // 選填,世界觀自訂的內容分類;空字串表示「移回未分類」。
  categoryId: z.union([z.uuid(), z.literal("")]).optional(),
});

/**
 * 編輯節點內文。是否有權限編輯(owner_only 只有本人、collaborative 開放成員、
 * staff 永遠可以)完全交給 nodes_update policy 判斷;每次修改內容,
 * DB 的 snapshot_node_revision trigger 會自動把「修改前」存進 node_revisions,
 * sync_node_wikilinks trigger 會自動重新解析內文裡的 [[名稱]]。
 *
 * 如果帶了 nodeType(「補完」WikiLink 自動建立的紅字佔位節點時才會有),
 * 一併把 node_type 從 'unspecified' 改成使用者選的分類,並清掉 is_placeholder。
 */
export async function updateNodeContent(
  _prevState: NodeFormState,
  formData: FormData,
): Promise<NodeFormState> {
  await requireUser();

  const parsed = UpdateNodeContentSchema.safeParse({
    nodeId: formData.get("nodeId"),
    worldSlug: formData.get("worldSlug"),
    nodeSlug: formData.get("nodeSlug"),
    title: formData.get("title"),
    content: formData.get("content") ?? "",
    nodeType: formData.get("node_type") || undefined,
    // 表單沒有帶這個欄位就代表「不改分類」;帶了空字串代表「移回未分類」。
    categoryId: formData.has("categoryId") ? formData.get("categoryId") ?? "" : undefined,
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("nodes")
    .update(
      {
        title: parsed.data.title,
        content: parsed.data.content,
        ...(parsed.data.nodeType && {
          node_type: parsed.data.nodeType,
          is_placeholder: false,
        }),
        ...(parsed.data.categoryId !== undefined && {
          category_id: parsed.data.categoryId || null,
        }),
      },
      { count: "exact" },
    )
    .eq("id", parsed.data.nodeId);

  if (error) {
    return {
      error:
        isNodeRuleMessage(error.message)
          ? error.message
          : "更新失敗,請稍後再試",
    };
  }
  if (count === 0) {
    return { error: "你沒有權限編輯這個條目" };
  }

  revalidatePath(
    `/dashboard/worlds/${parsed.data.worldSlug}/nodes/${parsed.data.nodeSlug}`,
  );
  return undefined;
}

/**
 * 審核節點(核准/駁回/打回審核中)。只有世界觀 staff(admin/editor)或
 * site_admin 能改 status/reviewed_by/reviewed_at/review_note —— 這是
 * guard_node_review_fields trigger 強制保證的,不是靠這裡的程式碼把關。
 * "pending" 這個決定是給已經 approved 的節點「打回審核中」用的(例如角色
 * 設定跟世界觀衝突,需要重新審一次),不是原本建立時的預設值。
 * reviewNote 選填,寫給建立者看的審核意見。
 */
export async function reviewNode(
  nodeId: string,
  worldSlug: string,
  nodeSlug: string,
  decision: "approved" | "rejected" | "pending",
  reviewNote?: string,
): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();

  let query = supabase
    .from("nodes")
    .update(
      {
        status: decision,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        review_note: reviewNote?.trim() || null,
      },
      { count: "exact" },
    )
    .eq("id", nodeId);
  // 待撰寫的佔位節點(WikiLink 自動建立、還沒補完類型/內文)不能核准——
  // 前端已經停用按鈕,這裡加一次 DB 層防呆,避免繞過 UI 直接呼叫 action。
  if (decision === "approved") {
    query = query.eq("is_placeholder", false);
  }
  const { error, count } = await query;

  // 這兩個 action 是直接綁在按鈕上的(沒有走 useActionState 顯示錯誤訊息),
  // 頁面已經先用 isStaff/canDelete 擋過一次 UI,這裡失敗就直接丟例外即可。
  if (error || count === 0) {
    throw new Error(
      error?.message ??
        (decision === "approved"
          ? "這是待撰寫的佔位條目,請先補完類型跟內文才能核准"
          : "你沒有權限審核這個條目"),
    );
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/dashboard/worlds/${worldSlug}`);
  revalidatePath(`/dashboard/worlds/${worldSlug}/reviews`);
}

/**
 * 主辦/編輯要求建立者修改或刪除條目。條目改成 rejected,其他人就讀不到;
 * 審核狀態改變時資料庫會自動清掉 change_request,權限也由資料庫把關。
 */
export async function requestNodeChange(
  nodeId: string,
  worldSlug: string,
  nodeSlug: string,
  request: "modify" | "delete",
  reviewNote: string,
): Promise<void> {
  const user = await requireUser();
  const note = reviewNote.trim();
  if (!note) throw new Error("請填寫原因");
  const supabase = await createClient();

  const { error, count } = await supabase
    .from("nodes")
    .update(
      {
        status: "rejected",
        change_request: request,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        review_note: note,
      },
      { count: "exact" },
    )
    .eq("id", nodeId);
  if (error || count === 0) {
    throw new Error(error?.message ?? "你沒有權限審核這個條目");
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/dashboard/worlds/${worldSlug}`);
  revalidatePath(`/dashboard/worlds/${worldSlug}/reviews`);
}

/** 審核佇列展開「跟上次審核比對」時才讀,不用一次載入所有待審條目的舊版本。 */
export async function getReviewChanges(nodeId: string): Promise<ReviewChanges | { error: string }> {
  await requireUser();
  const failed = { error: "讀不到修改紀錄,請稍後再試" };
  if (!z.uuid().safeParse(nodeId).success) return failed;
  const supabase = await createClient();
  const { data: node } = await supabase
    .from("nodes")
    .select("id, world_id, title, content, reviewed_at, submitted_at")
    .eq("id", nodeId)
    .maybeSingle();
  if (!node) return failed;
  const { data: isStaff } = await supabase.rpc("is_world_staff", { p_world_id: node.world_id });
  if (!isStaff) return { error: "只有主辦/編輯可以比對更動" };
  try {
    return (await fetchReviewChanges(supabase, node)) ?? { error: "這個條目還沒審核過" };
  } catch {
    return failed;
  }
}

/** 建立者或負責填寫的人改完被駁回、要求修改的條目後重新送審,等主辦/編輯確認才公開。 */
export async function resubmitNode(
  nodeId: string,
  worldSlug: string,
  nodeSlug: string,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { error, count } = await supabase
    .from("nodes")
    .update({ status: "pending", change_request: null }, { count: "exact" })
    .eq("id", nodeId);
  if (error || count === 0) {
    throw new Error(error?.message ?? "你沒有權限重新送審這個條目");
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/dashboard/worlds/${worldSlug}`);
  revalidatePath(`/dashboard/worlds/${worldSlug}/reviews`);
}

/**
 * 審核佇列頁(/dashboard/worlds/[slug]/reviews)批次核准/駁回用——跟
 * reviewNode 共用同一套權限/防呆邏輯,差別只在一次處理多個節點 id、
 * 不帶審核意見(批次操作沒有逐筆留言的介面)。待撰寫的佔位節點一樣不能
 * 用這個批次核准,理由同 reviewNode。
 */
export async function batchReviewNodes(
  nodeIds: string[],
  worldSlug: string,
  decision: "approved" | "rejected",
): Promise<{ succeeded: number; failed: number }> {
  const user = await requireUser();
  if (nodeIds.length === 0) return { succeeded: 0, failed: 0 };
  const supabase = await createClient();

  let query = supabase
    .from("nodes")
    .update(
      {
        status: decision,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
      },
      { count: "exact" },
    )
    .in("id", nodeIds);
  if (decision === "approved") {
    query = query.eq("is_placeholder", false);
  }
  const { count } = await query;

  revalidatePath(`/dashboard/worlds/${worldSlug}/reviews`);
  revalidatePath(`/dashboard/worlds/${worldSlug}`);
  const succeeded = count ?? 0;
  return { succeeded, failed: nodeIds.length - succeeded };
}

/**
 * 刪除節點。一般人只能刪自己還在 pending 的節點(撤回);staff/editor
 * 只有在「這個節點的建立者自己也是 staff」時才能強制刪除,一般 member
 * 建立的節點 staff 不能直接刪(只能審核駁回)——見 nodes_delete policy。
 * site_admin 任何狀態、任何建立者都能強制刪除。
 */
export async function deleteNode(
  nodeId: string,
  worldSlug: string,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("nodes")
    .select(
      "image_path, characters(avatar_path, illustration_path), character_timeline_events(image_path), node_attachments(storage_path)",
    )
    .eq("id", nodeId)
    .maybeSingle();

  const { error, count } = await supabase
    .from("nodes")
    .delete({ count: "exact" })
    .eq("id", nodeId);

  if (error || count === 0) {
    throw new Error("你沒有權限刪除這個條目");
  }

  if (existing) {
    const character = unwrapRelation(existing.characters);
    const mediaPaths = [
      existing.image_path,
      character?.avatar_path,
      character?.illustration_path,
      ...(existing.character_timeline_events ?? []).map((e) => e.image_path),
    ].filter((p): p is string => Boolean(p));
    const attachmentPaths = (existing.node_attachments ?? [])
      .map((a) => a.storage_path)
      .filter((p): p is string => Boolean(p));

    if (mediaPaths.length > 0 || attachmentPaths.length > 0) {
      const admin = createAdminClient();
      await Promise.all([
        mediaPaths.length > 0
          ? admin.storage.from(NODE_MEDIA_BUCKET).remove(mediaPaths)
          : Promise.resolve(),
        attachmentPaths.length > 0
          ? admin.storage.from(NODE_ATTACHMENTS_BUCKET).remove(attachmentPaths)
          : Promise.resolve(),
      ]);
    }
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}`);
  redirect(`/dashboard/worlds/${worldSlug}`);
}
