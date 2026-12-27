"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/dal";
import { unwrapRelation } from "@/lib/unwrapRelation";

export type TourWorld = {
  slug: string;
  name: string;
  ownerUsername: string | null;
};

/** 目前使用者自己建立的世界觀(公開或私人都算)。 */
export type OwnTourWorld = {
  slug: string;
  name: string;
  isSolo: boolean;
};

export type TourWorlds = {
  /** 使用者自己建立的世界觀;沒登入或還沒建立過就是 null。 */
  ownWorld: OwnTourWorld | null;
  /** 別人的公開世界觀(挑不到才是自己的);整站都沒有公開世界觀就是 null。 */
  publicWorld: TourWorld | null;
};

/**
 * 新手導覽要帶使用者逛的真實世界觀——沒有種子/範例資料可以指,改成即時
 * 挑現有的:
 *
 * - ownWorld:使用者自己建立的,有好幾個就挑最近更新的。介紹「世界觀怎麼
 *   用」的步驟優先用這個,使用者看到的才是自己接下來真的會操作的地方。
 * - publicWorld:「追蹤創作者」那步要用,沒辦法追蹤自己,所以優先挑別人
 *   建立的公開世界觀;挑不到(例如整個站上唯一的公開世界觀正好是自己
 *   建立的)才退而求其次挑自己的,導覽引擎之後會跳過「追蹤創作者」。
 *   還沒有自己世界觀的人,百科目錄那一步也是逛這個。
 */
export async function getTourWorlds(): Promise<TourWorlds> {
  const user = await getCurrentUser();
  const supabase = await createClient();

  async function queryOwn(userId: string): Promise<OwnTourWorld | null> {
    const { data } = await supabase
      .from("worlds")
      .select("slug, name, is_solo")
      .eq("owner_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1);
    const row = data?.[0];
    return row ? { slug: row.slug, name: row.name, isSolo: row.is_solo } : null;
  }

  async function queryPublic(excludeOwnerId?: string) {
    let query = supabase
      .from("worlds")
      .select("slug, name, owner_id, profiles!worlds_owner_id_fkey(username)")
      .eq("is_public", true);
    if (excludeOwnerId) query = query.neq("owner_id", excludeOwnerId);
    const { data } = await query.order("updated_at", { ascending: false }).limit(1);
    return data?.[0] ?? null;
  }

  const [ownWorld, othersRow] = await Promise.all([
    user ? queryOwn(user.id) : null,
    user ? queryPublic(user.id) : null,
  ]);
  const row = othersRow ?? (await queryPublic());

  return {
    ownWorld,
    publicWorld: row
      ? { slug: row.slug, name: row.name, ownerUsername: unwrapRelation(row.profiles)?.username ?? null }
      : null,
  };
}
