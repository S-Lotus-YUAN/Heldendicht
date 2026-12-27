"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { DUTY_NOTE_MAX_LENGTH } from "@/lib/dutyNote";

export type MembershipFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | undefined;

export type InviteCandidate = {
  id: string;
  username: string | null;
  displayName: string | null;
  /** 以下三個是給同名的人分辨用的,都是個人頁面本來就公開的資料 */
  avatarPath: string | null;
  bio: string | null;
  createdAt: string;
  isMember: boolean;
};

export type InviteSearchResult = { candidates: InviteCandidate[] } | { error: string };

const INVITE_RESULT_LIMIT = 20;
const INVITE_QUERY_LIMIT = 50;

/**
 * 用暱稱或網址代號(username)搜尋使用者,給「加成員」表單的自動完成清單用。
 * 網址代號是選填,很多帳號只有暱稱,所以兩個欄位都要比對。已經是成員的人也會
 * 列出來並標記,不然搜尋的人會以為帳號不存在。
 *
 * 刻意不支援 email:「查得到/查不到」等於能試探某個信箱有沒有註冊過帳號。
 */
export async function searchInviteCandidates(
  worldId: string,
  query: string,
): Promise<InviteSearchResult> {
  await requireUser();
  // 畫面上的網址代號都寫成 @name,照著打也要找得到
  const term = query.trim().replace(/^@/, "");
  if (!term) return { candidates: [] };
  const supabase = await createClient();

  // 跳脫 LIKE 萬用字元。分兩次查再合併,不把使用者輸入組進 .or() 字串
  // (理由同 userSearch.ts 的 searchUsers)。
  const pattern = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const [members, byUsername, byDisplayName] = await Promise.all([
    supabase.from("world_memberships").select("user_id").eq("world_id", worldId),
    supabase
      .from("profiles")
      .select("id, username, display_name, avatar_path, bio, created_at")
      .ilike("username", pattern)
      .limit(INVITE_QUERY_LIMIT),
    supabase
      .from("profiles")
      .select("id, username, display_name, avatar_path, bio, created_at")
      .ilike("display_name", pattern)
      .limit(INVITE_QUERY_LIMIT),
  ]);
  if (members.error || byUsername.error || byDisplayName.error) {
    return { error: "搜尋失敗,請稍後再試" };
  }

  const memberIds = new Set(members.data.map((m) => m.user_id));
  const profiles = new Map(
    [...byUsername.data, ...byDisplayName.data].map((p) => [p.id, p] as const),
  );
  const lower = term.toLowerCase();
  const isExact = (c: InviteCandidate) =>
    c.username?.toLowerCase() === lower || c.displayName?.toLowerCase() === lower;

  // 完全符合的排最前面,其次是還能加入的人
  const candidates = [...profiles.values()]
    .map((p) => ({
      id: p.id,
      username: p.username,
      displayName: p.display_name,
      avatarPath: p.avatar_path,
      bio: p.bio,
      createdAt: p.created_at,
      isMember: memberIds.has(p.id),
    }))
    .sort(
      (a, b) =>
        Number(isExact(b)) - Number(isExact(a)) || Number(a.isMember) - Number(b.isMember),
    )
    .slice(0, INVITE_RESULT_LIMIT);

  return { candidates };
}

const AddMemberSchema = z.object({
  worldId: z.uuid(),
  worldSlug: z.string().min(1),
  userId: z.uuid(),
  role: z.enum(["member", "editor", "admin"]),
});

/**
 * 把一個已經有帳號的使用者加進這個世界觀——呼叫端(InviteMemberForm)
 * 已經先用 searchInviteCandidates 讓站務/主辦從清單裡選,這裡只負責
 * 寫入。實際能不能寫入 world_memberships 完全交給 memberships_insert_admin
 * 這條 RLS policy(僅世界觀 admin 或 site_admin)。
 */
export async function addMember(
  _prevState: MembershipFormState,
  formData: FormData,
): Promise<MembershipFormState> {
  await requireUser();

  const parsed = AddMemberSchema.safeParse({
    worldId: formData.get("worldId"),
    worldSlug: formData.get("worldSlug"),
    userId: formData.get("userId"),
    role: formData.get("role"),
  });
  if (!parsed.success) {
    return { error: "請先從搜尋結果選一個使用者" };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("world_memberships").insert({
    world_id: parsed.data.worldId,
    user_id: parsed.data.userId,
    role: parsed.data.role,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "這個人已經是這個世界觀的成員了" };
    }
    // guard_solo_world_single_member trigger 的 raise exception
    if (error.code === "P0001" && error.message.includes("個人寫作")) {
      return {
        error: "「個人創作」的世界觀不能加入其他成員,請先到世界觀設定把類型改成「企劃」或「Paro」",
      };
    }
    return { error: "你沒有權限新增成員,或新增失敗" };
  }

  revalidatePath(`/dashboard/worlds/${parsed.data.worldSlug}/members`);
  return undefined;
}

/**
 * 這個世界觀目前有幾位「主辦」(role='admin')——降級/移除/轉移主辦都要
 * 先確認「這是不是最後一位」,避免世界觀變成沒有任何人能管理。
 */
async function countWorldAdmins(
  supabase: Awaited<ReturnType<typeof createClient>>,
  worldId: string,
): Promise<number> {
  const { count } = await supabase
    .from("world_memberships")
    .select("*", { count: "exact", head: true })
    .eq("world_id", worldId)
    .eq("role", "admin");
  return count ?? 0;
}

const LAST_ADMIN_MESSAGE =
  "這是世界觀最後一位主辦,不能降級或移除——請先把其他成員設為主辦,或使用「轉移主辦」。";

/** 變更成員角色(member/editor/admin)。權限交給 memberships_update_admin policy。 */
export async function updateMemberRole(
  membershipId: string,
  worldSlug: string,
  role: "member" | "editor" | "admin",
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { data: membership } = await supabase
    .from("world_memberships")
    .select("world_id, role")
    .eq("id", membershipId)
    .maybeSingle();
  if (!membership) {
    throw new Error("找不到這個成員資格");
  }

  if (membership.role === "admin" && role !== "admin") {
    const adminCount = await countWorldAdmins(supabase, membership.world_id);
    if (adminCount <= 1) {
      throw new Error(LAST_ADMIN_MESSAGE);
    }
  }

  const { error, count } = await supabase
    .from("world_memberships")
    .update({ role }, { count: "exact" })
    .eq("id", membershipId);

  if (error || count === 0) {
    throw new Error(error?.message ?? "你沒有權限調整這個成員的角色");
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/members`);
}

/** 更新主辦/編輯的分工說明。權限交給 memberships_update_admin policy。 */
export async function updateMemberDutyNote(
  membershipId: string,
  worldSlug: string,
  note: string,
): Promise<{ error: string } | undefined> {
  await requireUser();
  const parsed = z.string().trim().max(DUTY_NOTE_MAX_LENGTH).safeParse(note);
  if (!parsed.success) {
    return { error: `分工最多 ${DUTY_NOTE_MAX_LENGTH} 個字` };
  }

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("world_memberships")
    .update({ duty_note: parsed.data || null }, { count: "exact" })
    .eq("id", membershipId);
  if (error || count === 0) {
    return { error: "你沒有權限修改分工,或儲存失敗" };
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/members`);
  return undefined;
}

/** 移除成員。權限交給 memberships_delete_self_or_admin policy(本人退出,或世界觀 admin 踢人)。 */
export async function removeMember(
  membershipId: string,
  worldSlug: string,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { data: membership } = await supabase
    .from("world_memberships")
    .select("world_id, role")
    .eq("id", membershipId)
    .maybeSingle();
  if (!membership) {
    throw new Error("找不到這個成員資格");
  }

  if (membership.role === "admin") {
    const adminCount = await countWorldAdmins(supabase, membership.world_id);
    if (adminCount <= 1) {
      throw new Error(LAST_ADMIN_MESSAGE);
    }
  }

  const { error, count } = await supabase
    .from("world_memberships")
    .delete({ count: "exact" })
    .eq("id", membershipId);

  if (error || count === 0) {
    throw new Error(error?.message ?? "你沒有權限移除這個成員");
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/members`);
}

/**
 * 轉移主辦——把目標成員升為主辦,同時把自己降為編輯。順序刻意是「先升
 * 對方、再降自己」:如果反過來,當你是目前唯一的主辦時,降級會先被
 * 上面「最後一位主辦不能降級」的防呆擋下,陷入兩邊都動不了的死結。
 */
export async function transferOwnership(
  targetMembershipId: string,
  worldSlug: string,
): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: target } = await supabase
    .from("world_memberships")
    .select("id, world_id, user_id, role")
    .eq("id", targetMembershipId)
    .maybeSingle();
  if (!target) {
    throw new Error("找不到這個成員");
  }

  const { data: selfMembership } = await supabase
    .from("world_memberships")
    .select("id")
    .eq("world_id", target.world_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!selfMembership) {
    throw new Error("你不是這個世界觀的成員");
  }
  if (selfMembership.id === target.id) {
    throw new Error("不能把主辦轉移給自己");
  }

  const targetRole = target.role;
  const { error: promoteError, count: promoteCount } = await supabase
    .from("world_memberships")
    .update({ role: "admin" }, { count: "exact" })
    .eq("id", target.id);
  if (promoteError || promoteCount === 0) {
    throw new Error(promoteError?.message ?? "無法將對方設為主辦");
  }

  // 先更新 worlds.owner_id,再降級自己。worlds 的更新權限只給主辦,降級後就寫不進去,
  // 而且原本忽略錯誤,所以會默默沒有更新。
  const { error: ownerError, count: ownerCount } = await supabase
    .from("worlds")
    .update({ owner_id: target.user_id }, { count: "exact" })
    .eq("id", target.world_id);
  if (ownerError || ownerCount === 0) {
    await supabase.from("world_memberships").update({ role: targetRole }).eq("id", target.id);
    throw new Error(ownerError?.message ?? "無法更新所屬創作者");
  }

  const { error: demoteError } = await supabase
    .from("world_memberships")
    .update({ role: "editor" })
    .eq("id", selfMembership.id);
  if (demoteError) {
    await supabase.from("worlds").update({ owner_id: user.id }).eq("id", target.world_id);
    await supabase.from("world_memberships").update({ role: targetRole }).eq("id", target.id);
    throw new Error(demoteError.message);
  }

  revalidatePath(`/dashboard/worlds/${worldSlug}/members`);
  revalidatePath(`/dashboard/worlds/${worldSlug}`);
}
