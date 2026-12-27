import type { Metadata } from "next";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { FeaturedWorldForm } from "../FeaturedWorldForm";
import { ProfileHeader } from "../ProfileHeader";
import { ShownWorldsForm, type ProfileWorldRow } from "../ShownWorldsForm";

export const metadata: Metadata = { title: "世界觀 ｜ 個人頁面" };

export default async function ProfileWorldsPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: profile }, { data: memberships }, { data: shownWorlds }, { data: hiddenWorlds }] = await Promise.all([
    supabase
      .from("profiles")
      .select("username, featured_world_id")
      .eq("id", user.id)
      .single(),
    supabase
      .from("world_memberships")
      .select("role, status, worlds(id, slug, name, is_public)")
      .eq("user_id", user.id),
    // 分開查:資料庫還沒有這兩張表時只有那筆失敗,對應的世界觀先不能設定,其他照常。
    supabase.from("profile_shown_worlds").select("world_id").eq("user_id", user.id),
    supabase.from("profile_hidden_worlds").select("world_id").eq("user_id", user.id),
  ]);

  const adminWorlds = (memberships ?? [])
    .filter((m) => m.role === "admin" && m.status === "active")
    .map((m) => unwrapRelation(m.worlds))
    .filter((w): w is { id: string; slug: string; name: string; is_public: boolean } => w != null);

  const shownIds = shownWorlds && new Set(shownWorlds.map((r) => r.world_id));
  const hiddenIds = hiddenWorlds && new Set(hiddenWorlds.map((r) => r.world_id));
  const worldRows = (memberships ?? []).flatMap((m): ProfileWorldRow[] => {
    const world = unwrapRelation(m.worlds);
    if (!world) return [];
    let shown: boolean | null = null;
    if (m.status === "active") {
      if (world.is_public) shown = hiddenIds && !hiddenIds.has(world.id);
      else shown = shownIds && shownIds.has(world.id);
    }
    return [
      {
        id: world.id,
        slug: world.slug,
        name: world.name,
        role: m.role,
        isPublic: world.is_public,
        shown,
      },
    ];
  });

  return (
    <div>
      <ProfileHeader username={profile?.username ?? null} />

      <section className="mt-6">
        <h2 className="text-lg font-semibold">參加的世界觀</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          這份完整清單只有你自己看得到。勾選的會顯示在你的個人頁面上。
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
          <li>公開的預設顯示,所有人都看得到。取消勾選後,個人頁面也不會列出你在那裡的角色,但別人在世界觀裡仍然看得到你。</li>
          <li>標示「私人」的預設不顯示。勾選後只有追蹤你的人看得到名稱、簡介與橫幅,但不代表進得去。任何人都可以追蹤你,勾選別人主辦的世界觀前,建議先問過主辦。</li>
          <li>世界觀在公開與私人之間切換時,會改用另一種的設定。</li>
        </ul>
        {worldRows.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">你還沒有加入任何世界觀。</p>
        ) : (
          <ShownWorldsForm worlds={worldRows} />
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">精選世界觀</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          在公開個人頁面最上方用完整橫幅展示一個你主辦的世界觀。只能選你以
          admin 身分主辦的世界觀。要在上面勾選顯示,精選才會出現;非公開的只有追蹤你的人看得到。
        </p>
        <FeaturedWorldForm
          worlds={adminWorlds}
          currentFeaturedWorldId={profile?.featured_world_id ?? null}
        />
      </section>
    </div>
  );
}
