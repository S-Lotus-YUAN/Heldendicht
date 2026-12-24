"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { STAGE_TARGETS } from "@/lib/storyStages";

type Result = { error: string } | undefined;

const INVALID = { error: "缺少必要欄位" };

/** 資料庫函式自己丟的中文訊息(P0001)直接顯示,其他只回通用訊息。 */
function failure(error: { code?: string; message: string }): Result {
  return { error: error.code === "P0001" ? error.message : "操作失敗,請稍後再試" };
}

/** 階段會改到條目、區塊、附件的可見範圍,整個世界觀的頁面都要重抓。 */
function revalidateWorld(worldSlug: string) {
  revalidatePath(`/dashboard/worlds/${worldSlug}`, "layout");
  revalidatePath(`/worlds/${worldSlug}`, "layout");
}

const StageSchema = z.object({
  name: z.string().trim().min(1, { error: "請填階段名稱" }).max(100, { error: "名稱最多 100 字" }),
  description: z.string().trim().max(2000, { error: "說明最多 2000 字" }),
});

export async function createStage(
  worldId: string,
  worldSlug: string,
  input: { name: string; description: string },
): Promise<Result> {
  await requireUser();
  const parsed = StageSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!z.uuid().safeParse(worldId).success) return INVALID;

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("story_stages")
    .select("order_index")
    .eq("world_id", worldId)
    .order("order_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("story_stages")
    .insert({ world_id: worldId, ...parsed.data, order_index: (last?.order_index ?? -1) + 1 });
  if (error) return failure(error);
  revalidateWorld(worldSlug);
}

/** 往前或往後移一格,順便把順序重新編號。 */
export async function moveStage(
  worldId: string,
  worldSlug: string,
  stageId: string,
  direction: -1 | 1,
): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { data: stages, error } = await supabase
    .from("story_stages")
    .select("id, order_index")
    .eq("world_id", worldId)
    .order("order_index", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) return failure(error);

  const ids = stages.map((s) => s.id);
  const from = ids.indexOf(stageId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  for (const [index, id] of ids.entries()) {
    const { error: updateError } = await supabase
      .from("story_stages")
      .update({ order_index: index })
      .eq("id", id);
    if (updateError) return failure(updateError);
  }
  revalidateWorld(worldSlug);
}

export async function deleteStage(worldSlug: string, stageId: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("story_stages")
    .delete({ count: "exact" })
    .eq("id", stageId);
  if (error) return failure(error);
  if (count === 0) return { error: "你沒有權限刪除這個階段" };
  revalidateWorld(worldSlug);
}

const AddSchema = z.object({
  stageId: z.uuid({ error: "請選擇階段" }),
  nodeId: z.uuid(),
  kind: z.enum(["node", "section", "attachment"]),
  id: z.uuid(),
  target: z.enum(STAGE_TARGETS),
  note: z.string().trim().max(500, { error: "說明最多 500 字" }),
});

export async function addStageItem(
  worldSlug: string,
  input: z.input<typeof AddSchema>,
): Promise<Result> {
  await requireUser();
  const parsed = AddSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { stageId, nodeId, kind, id, target, note } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("stage_add_item", {
    p_stage_id: stageId,
    p_node_id: nodeId,
    p_section_id: kind === "section" ? id : null,
    p_attachment_id: kind === "attachment" ? id : null,
    p_target: target,
    p_note: note,
  });
  if (error) return failure(error);
  revalidateWorld(worldSlug);
}

export async function respondStageItem(
  worldSlug: string,
  itemId: string,
  approve: boolean,
): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("stage_respond_item", {
    p_item_id: itemId,
    p_approve: approve === true,
  });
  if (error) return failure(error);
  revalidateWorld(worldSlug);
}

export async function removeStageItem(worldSlug: string, itemId: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("stage_remove_item", { p_item_id: itemId });
  if (error) return failure(error);
  revalidateWorld(worldSlug);
}

export async function unlockStage(
  worldSlug: string,
  stageId: string,
  notify: boolean,
): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("stage_unlock", {
    p_stage_id: stageId,
    p_notify: notify === true,
  });
  if (error) return failure(error);
  revalidateWorld(worldSlug);
}
