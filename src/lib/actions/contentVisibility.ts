"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { CONTENT_VISIBILITIES, type ContentVisibility } from "@/lib/contentVisibility";

type Result = { error: string } | undefined;

const TargetSchema = z.object({
  kind: z.enum(["node", "section", "attachment"]),
  /** 條目、區塊或附件自己的 id */
  id: z.uuid(),
  nodeId: z.uuid(),
  worldSlug: z.string().min(1),
  nodeSlug: z.string().min(1),
});
export type VisibilityTarget = z.infer<typeof TargetSchema>;

const TABLE = { node: "nodes", section: "node_sections", attachment: "node_attachments" } as const;

function revalidateTarget({ worldSlug, nodeSlug }: VisibilityTarget) {
  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/worlds/${worldSlug}/nodes/${nodeSlug}`);
}

function grantColumns(target: VisibilityTarget) {
  return {
    node_id: target.nodeId,
    section_id: target.kind === "section" ? target.id : null,
    attachment_id: target.kind === "attachment" ? target.id : null,
  };
}

/** 設定可見範圍。誰能放寬/收窄由資料庫的 guard trigger 把關,規則說明直接顯示。 */
export async function setContentVisibility(
  target: VisibilityTarget,
  visibility: ContentVisibility,
): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !CONTENT_VISIBILITIES.includes(visibility)) return { error: "缺少必要欄位" };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from(TABLE[parsed.data.kind])
    .update({ visibility }, { count: "exact" })
    .eq("id", parsed.data.id);
  if (error) {
    return { error: error.code === "P0001" ? error.message : "更新失敗,請稍後再試" };
  }
  if (count === 0) return { error: "你沒有權限調整可見範圍" };
  revalidateTarget(parsed.data);
}

/** 把成員加進「限指定玩家」名單。只有作者能加,對方必須是有效成員,都由 RLS 把關。 */
export async function addContentViewer(target: VisibilityTarget, userId: string): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !z.uuid().safeParse(userId).success) return { error: "缺少必要欄位" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("content_view_grants")
    .insert({ ...grantColumns(parsed.data), user_id: userId });
  if (error?.code === "42501") return { error: "無法加入:對方必須是這個世界觀的成員" };
  // 23505 = 已經在名單上,結果跟使用者要的一樣,不當成錯誤。
  if (error && error.code !== "23505") return { error: "加入失敗,請稍後再試" };
  revalidateTarget(parsed.data);
}

export async function removeContentViewer(target: VisibilityTarget, userId: string): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !z.uuid().safeParse(userId).success) return { error: "缺少必要欄位" };

  const supabase = await createClient();
  const { node_id, section_id, attachment_id } = grantColumns(parsed.data);
  let query = supabase
    .from("content_view_grants")
    .delete({ count: "exact" })
    .eq("node_id", node_id)
    .eq("user_id", userId);
  query = section_id ? query.eq("section_id", section_id) : query.is("section_id", null);
  query = attachment_id ? query.eq("attachment_id", attachment_id) : query.is("attachment_id", null);
  const { error, count } = await query;
  if (error || count === 0) return { error: "移除失敗,請稍後再試" };
  revalidateTarget(parsed.data);
}
