"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { userFacingError } from "@/lib/userFacingError";

type Result = { error: string } | undefined;

const INVALID = { error: "缺少必要欄位" };
const FALLBACK = "操作失敗,請稍後再試";

const TargetSchema = z.object({
  nodeId: z.uuid(),
  worldSlug: z.string().min(1),
  nodeSlug: z.string().min(1),
});
export type AssignmentTarget = z.infer<typeof TargetSchema>;

const NoteSchema = z.string().trim().max(300, { error: "說明最多 300 字" });

function revalidateNode({ worldSlug, nodeSlug }: AssignmentTarget) {
  revalidatePath(`/dashboard/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/worlds/${worldSlug}/nodes/${nodeSlug}`);
  revalidatePath(`/dashboard/worlds/${worldSlug}/reviews`);
}

/**
 * 指派成員填寫條目。誰能指派、對象是不是成員、看不看得到條目,全部由資料庫的
 * assign_node() 把關,它丟出的中文訊息直接顯示。
 */
export async function assignNode(target: AssignmentTarget, userId: string): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !z.uuid().safeParse(userId).success) return INVALID;

  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_node", {
    p_node_id: parsed.data.nodeId,
    p_user_id: userId,
  });
  if (error) return { error: userFacingError(error, FALLBACK) };
  revalidateNode(parsed.data);
}

export async function requestNodeAssignment(
  target: AssignmentTarget,
  note: string,
): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success) return INVALID;
  const parsedNote = NoteSchema.safeParse(note);
  if (!parsedNote.success) return { error: parsedNote.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_node_assignment", {
    p_node_id: parsed.data.nodeId,
    p_note: parsedNote.data,
  });
  if (error) return { error: userFacingError(error, FALLBACK) };
  revalidateNode(parsed.data);
}

export async function respondNodeAssignment(
  target: AssignmentTarget,
  assignmentId: string,
  approve: boolean,
): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !z.uuid().safeParse(assignmentId).success) return INVALID;

  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_node_assignment", {
    p_assignment_id: assignmentId,
    p_approve: approve === true,
  });
  if (error) return { error: userFacingError(error, FALLBACK) };
  revalidateNode(parsed.data);
}

/** 收回指派、自己退出、撤回申請都走這裡。 */
export async function removeNodeAssignment(
  target: AssignmentTarget,
  assignmentId: string,
): Promise<Result> {
  await requireUser();
  const parsed = TargetSchema.safeParse(target);
  if (!parsed.success || !z.uuid().safeParse(assignmentId).success) return INVALID;

  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_node_assignment", {
    p_assignment_id: assignmentId,
  });
  if (error) return { error: userFacingError(error, FALLBACK) };
  revalidateNode(parsed.data);
}
