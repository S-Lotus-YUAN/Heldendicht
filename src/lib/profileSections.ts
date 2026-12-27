import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** 個人頁面可以自選要不要顯示的區塊,key 跟資料庫的 check 約束一致。 */
export const PROFILE_SECTIONS = [
  { key: "posts", label: "動態", hint: "追蹤你的人仍會在自己的動態牆看到你的新動態。" },
  { key: "follows", label: "追蹤者與追蹤中", hint: "名單和人數一起隱藏。" },
  { key: "worlds", label: "參加的企劃", hint: "精選世界觀分開設定,不受影響。" },
  { key: "characters", label: "PC 角色", hint: "角色在世界觀裡的頁面仍然看得到。" },
] as const;

export type ProfileSectionKey = (typeof PROFILE_SECTIONS)[number]["key"];

/**
 * 這個人隱藏的區塊。跟個人頁面的主要查詢分開:資料庫還沒有這個欄位時
 * 只有這筆失敗,當成全部顯示。available 給設定頁判斷要不要出現設定。
 */
export async function getHiddenProfileSections(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ hidden: Set<ProfileSectionKey>; available: boolean }> {
  const { data } = await supabase
    .from("profiles")
    .select("hidden_profile_sections")
    .eq("id", userId)
    .maybeSingle();
  const stored = data?.hidden_profile_sections ?? [];
  return {
    hidden: new Set(PROFILE_SECTIONS.map((s) => s.key).filter((key) => stored.includes(key))),
    available: data != null,
  };
}

/** 個人頁面不要列出的角色條目(所在的公開世界觀被本人隱藏)。 */
export async function getHiddenCharacterNodeIds(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Set<string>> {
  const { data } = await supabase.rpc("profile_hidden_character_nodes", { p_user_id: userId });
  return new Set(data ?? []);
}
