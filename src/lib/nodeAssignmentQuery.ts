import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { NodeAssignmentStatus } from "@/lib/supabase/database.types";
import { unwrapRelation } from "@/lib/unwrapRelation";

export type NodeAssignment = {
  id: string;
  userId: string;
  name: string;
  status: NodeAssignmentStatus;
  note: string;
};

export type NodeAssignments = {
  /** 目前使用者自己的那一筆 */
  mine: NodeAssignment | null;
  /** 其他人的指派與申請。RLS 只讓能決定的人與主辦/編輯看到。 */
  others: NodeAssignment[];
  /** 指派生效中(仍是成員,而且看得到這個條目) */
  isAssignee: boolean;
  /** 由主辦/編輯指派,Paro 的類型限制不適用 */
  assignedByStaff: boolean;
  canManage: boolean;
};

/**
 * 條目的指派與申請。資料庫還沒有這個功能時查詢會失敗,回傳 null,畫面就不顯示。
 */
export async function fetchNodeAssignments(
  supabase: Awaited<ReturnType<typeof createClient>>,
  nodeId: string,
  userId: string,
): Promise<NodeAssignments | null> {
  const [rows, assignee, byStaff, manage] = await Promise.all([
    supabase
      .from("node_assignments")
      .select(
        "id, user_id, status, note, profiles!node_assignments_user_id_fkey(display_name, username)",
      )
      .eq("node_id", nodeId)
      .order("created_at", { ascending: true }),
    supabase.rpc("is_node_assignee", { p_node_id: nodeId }),
    supabase.rpc("is_node_assignee", { p_node_id: nodeId, p_by_staff: true }),
    supabase.rpc("can_manage_node_assignments", { p_node_id: nodeId }),
  ]);
  if (rows.error || assignee.error || byStaff.error || manage.error) return null;

  const all: NodeAssignment[] = rows.data.map((r) => {
    const profile = unwrapRelation(r.profiles);
    return {
      id: r.id,
      userId: r.user_id,
      name: profile?.display_name || profile?.username || "未知玩家",
      status: r.status,
      note: r.note,
    };
  });
  return {
    mine: all.find((a) => a.userId === userId) ?? null,
    others: all.filter((a) => a.userId !== userId),
    isAssignee: Boolean(assignee.data),
    assignedByStaff: Boolean(byStaff.data),
    canManage: Boolean(manage.data),
  };
}
