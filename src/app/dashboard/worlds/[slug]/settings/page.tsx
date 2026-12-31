import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getWorldMediaSignedUrl } from "@/lib/worldMedia";
import { parseWorldSocialLinks } from "@/lib/socialLinks";
import { SettingsForm } from "./SettingsForm";
import { WorldMediaUpload } from "./WorldMediaUpload";
import { WorldDeletionRequestForm } from "./WorldDeletionRequestForm";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/worlds/[slug]/settings">): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};
  return { title: `${world.name} ｜ 世界觀設定` };
}

export default async function WorldSettingsPage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/settings">) {
  const { slug } = await params;
  await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select(
      "id, slug, name, tagline, description, default_pc_quota, is_public, pc_auto_approve, npc_auto_approve, is_solo, member_items_open, banner_path, icon_path, social_links",
    )
    .eq("slug", slug)
    .maybeSingle();

  if (!world) notFound();

  // 這裡只是體驗上的攔截(不顯示表單),真正的權限邊界是
  // worlds_update_admin 這條 RLS policy —— 就算有人繞過這個畫面
  // 直接送出表單,資料庫還是會擋下來。
  const { data: isAdmin } = await supabase.rpc("is_world_admin", {
    p_world_id: world.id,
  });

  if (!isAdmin) {
    return (
      <div>
        <BackLink slug={slug} />
        <h1 className="mt-2 text-2xl font-semibold">世界觀設定</h1>
      </div>
    );
  }

  // 分開查:資料庫還沒加上這個欄位時,只是不顯示開關。
  const { data: publishRow } = await supabase
    .from("worlds")
    .select("unofficial_auto_publish")
    .eq("id", world.id)
    .maybeSingle();

  const { data: endsAtRow } = await supabase
    .from("worlds")
    .select("ends_at")
    .eq("id", world.id)
    .maybeSingle();

  const [bannerUrl, iconUrl, { data: pendingDeletionRequest }] = await Promise.all([
    getWorldMediaSignedUrl(world.banner_path),
    getWorldMediaSignedUrl(world.icon_path),
    supabase
      .from("world_deletion_requests")
      .select("reason")
      .eq("world_id", world.id)
      .eq("status", "pending")
      .maybeSingle(),
  ]);

  return (
    <div>
      <BackLink slug={slug} />
      <h1 className="mt-2 text-2xl font-semibold">世界觀設定</h1>
      <SettingsForm
        world={world}
        unofficialAutoPublish={publishRow?.unofficial_auto_publish ?? null}
        endsAt={endsAtRow?.ends_at}
        socialLinks={parseWorldSocialLinks(world.social_links)}
      />

      <h2 className="mt-10 text-lg font-semibold">世界觀首頁橫幅 / Icon</h2>
      <div className="mt-4 flex flex-wrap gap-6">
        <WorldMediaUpload
          kind="banner"
          label="橫幅"
          worldId={world.id}
          worldSlug={world.slug}
          imageUrl={bannerUrl}
          previewClassName="h-32 w-full max-w-md rounded-lg border border-border object-cover sm:w-80"
        />
        <WorldMediaUpload
          kind="icon"
          label="Icon"
          worldId={world.id}
          worldSlug={world.slug}
          imageUrl={iconUrl}
          previewClassName="h-20 w-20 rounded-full border border-border object-cover"
        />
      </div>

      <h2 className="mt-10 text-lg font-semibold">世界地圖圖層</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        地圖可以分成好幾張圖層(例如不同樓層、大陸圖/城市圖),各自有自己的底圖跟座標系統。
      </p>
      <Link
        href={`/dashboard/worlds/${world.slug}/worldmap/layers`}
        className="mt-2 inline-block w-fit rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover"
      >
        管理地圖圖層
      </Link>

      <h2 className="mt-10 text-lg font-semibold text-danger">危險區域</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        刪除世界觀無法復原,即使是主辦也不能直接刪除,必須提出申請交由站務審核。
      </p>
      <WorldDeletionRequestForm
        worldId={world.id}
        worldSlug={world.slug}
        worldName={world.name}
        pendingRequest={pendingDeletionRequest ?? null}
      />
    </div>
  );
}

function BackLink({ slug }: { slug: string }) {
  return (
    <Link
      href={`/dashboard/worlds/${slug}`}
      className="text-sm text-muted-foreground hover:underline"
    >
      ← 返回世界觀
    </Link>
  );
}
