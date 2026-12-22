"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { USAGE_PERMISSIONS, type UsagePermission } from "@/lib/nodeUsage";

type Result = { error: string } | undefined;

const TargetSchema = z.object({
  nodeId: z.uuid(),
  worldSlug: z.string().min(1),
  nodeSlug: z.string().min(1),
});
type Target = z.infer<typeof TargetSchema>;

function revalidateNode({ worldSlug, nodeSlug }: Target) {
  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/worlds/${worldSlug}/nodes/${nodeSlug}`);
}

/**
 * 設定官方/非官方。只有主辦/編輯能改,而且成員建立的條目不能直接設為
 * 官方——由 guard_node_usage trigger 把關,錯誤訊息直接顯示。
 */
export async function setNodeOfficial(target: Target, isOfficial: boolean): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || typeof isOfficial !== "boolean") return { error: "缺少必要欄位" };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("nodes")
    .update({ is_official: isOfficial }, { count: "exact" })
    .eq("id", parsed.data.nodeId);
  if (error) {
    return { error: error.code === "P0001" ? error.message : "更新失敗,請稍後再試" };
  }
  if (count === 0) return { error: "你沒有權限調整這個條目" };
  revalidateNode(parsed.data);
}

/** 設定非官方條目的授權範圍。只有建立者能改,由 guard_node_usage trigger 把關。 */
export async function setUsagePermission(
  target: Target,
  permission: UsagePermission,
): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !USAGE_PERMISSIONS.includes(permission)) return { error: "缺少必要欄位" };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("nodes")
    .update({ usage_permission: permission }, { count: "exact" })
    .eq("id", parsed.data.nodeId);
  if (error) {
    return { error: error.code === "P0001" ? error.message : "更新失敗,請稍後再試" };
  }
  if (count === 0) return { error: "你沒有權限調整這個條目" };
  revalidateNode(parsed.data);
}

/** 授權給指定的人。只有條目建立者能新增,由 node_usage_grants_insert policy 把關。 */
export async function grantNodeUsage(target: Target, userId: string): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !z.uuid().safeParse(userId).success) return { error: "缺少必要欄位" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("node_usage_grants")
    .insert({ node_id: parsed.data.nodeId, user_id: userId });
  // 23505 = 已經授權過,結果跟使用者要的一樣,不當成錯誤。
  if (error && error.code !== "23505") return { error: "授權失敗,請稍後再試" };
  revalidateNode(parsed.data);
}

export async function revokeNodeUsage(target: Target, userId: string): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !z.uuid().safeParse(userId).success) return { error: "缺少必要欄位" };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("node_usage_grants")
    .delete({ count: "exact" })
    .eq("node_id", parsed.data.nodeId)
    .eq("user_id", userId);
  if (error || count === 0) return { error: "收回授權失敗,請稍後再試" };
  revalidateNode(parsed.data);
}
