import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { FeaturedWorldForm } from "../FeaturedWorldForm";
import { PrivateWorldsForm } from "../PrivateWorldsForm";
import { ProfileHeader } from "../ProfileHeader";

export const metadata: Metadata = { title: "世界觀 ｜ 個人頁面" };

export default async function ProfileWorldsPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: profile }, { data: memberships }, { data: privacy }] = await Promise.all([
    supabase
      .from("profiles")
      .select("username, featured_world_id")
      .eq("id", user.id)
      .single(),
    supabase
      .from("world_memberships")
      .select("role, status, worlds(id, slug, name, is_public)")
      .eq("user_id", user.id),
    // 分開查:資料庫還沒有這個欄位時只有這筆失敗,設定區塊先不顯示,其他照常。
    supabase.from("profiles").select("show_private_worlds").eq("id", user.id).maybeSingle(),
  ]);

  const adminWorlds = (memberships ?? [])
    .filter((m) => m.role === "admin" && m.status === "active")
    .map((m) => unwrapRelation(m.worlds))
    .filter((w): w is { id: string; slug: string; name: string; is_public: boolean } => w != null);

  return (
    <div>
      <ProfileHeader username={profile?.username ?? null} />

      <section className="mt-6">
        <h2 className="text-lg font-semibold">參加的世界觀</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          這份完整清單只有你自己看得到。公開的世界觀會顯示在你的個人頁面上,標示「私人」的要不要顯示,可以在下面設定。
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {memberships?.map((m, i) => {
            const world = unwrapRelation(m.worlds);
            if (!world) return null;
            return (
              <li
                key={i}
                className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-3"
              >
                <Link
                  href={`/dashboard/worlds/${world.slug}`}
                  className="font-medium hover:underline"
                >
                  {world.name}
                </Link>
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  {!world.is_public && (
                    <span className="rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg">
                      私人
                    </span>
                  )}
                  {m.role}
                </span>
              </li>
            );
          })}
          {memberships?.length === 0 && (
            <p className="text-sm text-muted-foreground">你還沒有加入任何世界觀。</p>
          )}
        </ul>
      </section>

      {privacy && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">非公開世界觀</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            開啟後,追蹤你的人會在你的個人頁面看到這些世界觀的名稱、簡介與橫幅,包括別人主辦、你只是參加的。任何人都可以追蹤你。沒追蹤你的人看不到,而且看得到卡片也不代表進得去世界觀。關閉時,只有站務看得到。
          </p>
          <PrivateWorldsForm showPrivateWorlds={privacy.show_private_worlds} />
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-lg font-semibold">精選世界觀</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          在公開個人頁面最上方用完整橫幅展示一個你主辦的世界觀。只能選你以
          admin 身分主辦的世界觀。精選非公開的世界觀時,要開啟上面的設定,追蹤你的人才看得到。
        </p>
        <FeaturedWorldForm
          worlds={adminWorlds}
          currentFeaturedWorldId={profile?.featured_world_id ?? null}
        />
      </section>
    </div>
  );
}
