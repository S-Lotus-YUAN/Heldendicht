"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/dal";
import { unwrapRelation } from "@/lib/unwrapRelation";

export type TourWorld = {
  slug: string;
  name: string;
  ownerUsername: string | null;
};

/**
 * 新手導覽「探索與社交」篇要帶使用者逛的真實公開世界觀——沒有種子/
 * 範例資料可以指,改成即時挑一個現有的公開世界觀。優先挑不是目前使用者
 * 自己建立的(「追蹤創作者」那步沒辦法追蹤自己),挑不到(例如整個站上
 * 唯一的公開世界觀正好是自己建立的)才退而求其次挑自己的——至少還能
 * 示範百科目錄長什麼樣子,只是導覽引擎之後會跳過「追蹤創作者」那一步。
 * 整個網站還沒有任何公開世界觀時回傳 null,導覽引擎會跳過所有需要
 * 進到一個世界觀才能示範的步驟。
 */
export async function getTourWorld(): Promise<TourWorld | null> {
  const user = await getCurrentUser();
  const supabase = await createClient();

  async function queryOne(excludeOwnerId?: string) {
    let query = supabase
      .from("worlds")
      .select("slug, name, owner_id, profiles!worlds_owner_id_fkey(username)")
      .eq("is_public", true);
    if (excludeOwnerId) query = query.neq("owner_id", excludeOwnerId);
    const { data } = await query.order("updated_at", { ascending: false }).limit(1);
    return data?.[0] ?? null;
  }

  const row = (user ? await queryOne(user.id) : null) ?? (await queryOne());
  if (!row) return null;

  const owner = unwrapRelation(row.profiles);
  return { slug: row.slug, name: row.name, ownerUsername: owner?.username ?? null };
}
