import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { FeaturedWorldForm } from "../FeaturedWorldForm";
import { ProfileHeader } from "../ProfileHeader";

export const metadata: Metadata = { title: "世界觀 ｜ 個人頁面" };

export default async function ProfileWorldsPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase
      .from("profiles")
      .select("username, featured_world_id")
      .eq("id", user.id)
      .single(),
    supabase
      .from("world_memberships")
      .select("role, status, worlds(id, slug, name, is_public)")
      .eq("user_id", user.id),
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
          只有公開的世界觀會顯示在你的公開頁面上;私人世界觀只有你自己看得到這份清單。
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

      <section className="mt-10">
        <h2 className="text-lg font-semibold">精選世界觀</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          在公開個人頁面最上方用完整橫幅展示一個你主辦的世界觀。只能選你以
          admin 身分主辦的世界觀,訪客看不看得到則跟其他世界觀連結一樣,交給該世界觀本身的可見度設定。
        </p>
        <FeaturedWorldForm
          worlds={adminWorlds}
          currentFeaturedWorldId={profile?.featured_world_id ?? null}
        />
      </section>
    </div>
  );
}
