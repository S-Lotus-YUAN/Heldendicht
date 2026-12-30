"use server";

import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { getNodeMediaSignedUrls } from "@/lib/nodeMedia";
import { pickUsableCharacters } from "@/lib/chatCharacterAccess";
import { unwrapRelation } from "@/lib/unwrapRelation";

export type ChatCharacter = { id: string; name: string; avatarUrl: string | null };
export type ChatCharactersResult =
  | { ok: true; characters: ChatCharacter[]; blocked: number }
  | { ok: false; message: string };

const FAILED = { ok: false, message: "讀取角色失敗,請稍後再試。" } as const;

/**
 * 某個世界觀裡可以帶進對話畫面產生器的角色。看不看得到由 RLS 決定,能不能
 * 取用再過一次 pickUsableCharacters;頭貼網址只替通過的角色簽。
 */
export async function getChatCharacters(worldId: string): Promise<ChatCharactersResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const [world, memberships, nodes, usageGrants, viewGrants] = await Promise.all([
    supabase.from("worlds").select("id, is_solo").eq("id", worldId).maybeSingle(),
    supabase
      .from("world_memberships")
      .select("world_id, user_id, role, status")
      .eq("world_id", worldId)
      .or(`user_id.eq.${user.id},role.in.(admin,editor)`),
    supabase
      .from("nodes")
      .select(
        "id, title, node_type, status, is_placeholder, visibility, is_official, usage_permission, creator_id, characters(owner_id, avatar_path)",
      )
      .eq("world_id", worldId)
      .eq("node_type", "character")
      .order("title"),
    supabase.from("node_usage_grants").select("node_id, user_id").eq("user_id", user.id),
    supabase
      .from("content_view_grants")
      .select("node_id, section_id, attachment_id, user_id")
      .eq("user_id", user.id),
  ]);
  if (world.error || memberships.error || nodes.error) return FAILED;
  if (usageGrants.error || viewGrants.error) return FAILED;
  if (!world.data) return { ok: false, message: "找不到這個世界觀。" };

  const { usable, blocked } = pickUsableCharacters(
    nodes.data.map((n) => {
      const character = unwrapRelation(n.characters);
      return { ...n, owner_id: character?.owner_id ?? null, avatar_path: character?.avatar_path ?? null };
    }),
    {
      userId: user.id,
      world: world.data,
      memberships: memberships.data,
      usageGrants: usageGrants.data,
      viewGrants: viewGrants.data,
    },
  );

  const urls = await getNodeMediaSignedUrls(usable.map((c) => c.avatar_path));
  return {
    ok: true,
    blocked,
    characters: usable.map((c) => ({
      id: c.id,
      name: c.title,
      avatarUrl: c.avatar_path ? (urls.get(c.avatar_path) ?? null) : null,
    })),
  };
}
